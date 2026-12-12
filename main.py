from dataclasses import dataclass
from datetime import datetime
import time

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from database import Base, engine, get_db
from models import InventoryItem, Order, Product, SystemConfig
from schemas import (
    LoginRequest,
    MinStockUpdate,
    OrderCreate,
    PriceUpdate,
    RestockRequest,
    SettingsUpdate,
)
from seed import seed_db

Base.metadata.create_all(bind=engine)

with next(get_db()) as _db:
    seed_db(_db)

app = FastAPI(title="Iced Drinks POS & Inventory API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

SIZE_MAP: dict[str, dict[str, float | str]] = {
    "s": {"name": "صغير", "mult": 0.75, "price": -8.0},
    "m": {"name": "وسط", "mult": 1.0, "price": 0.0},
    "l": {"name": "كبير", "mult": 1.3, "price": 10.0},
}
MILK_MAP: dict[str, dict[str, float | str]] = {
    "full": {"name": "لبن عادي", "price": 0.0, "mult": 1.0},
    "almond": {"name": "لبن لوز", "price": 10.0, "mult": 1.0},
    "none": {"name": "بدون لبن", "price": 0.0, "mult": 0.0},
}
SUGAR_LABELS = ["بدون سكر", "سكر خفيف", "سكر وسط", "سكر زيادة"]
TOP_MAP: dict[str, dict[str, float | str]] = {
    "car": {"name": "كراميل", "price": 8.0},
    "cho": {"name": "شوكولاتة", "price": 8.0},
    "cre": {"name": "كريمة", "price": 6.0},
}
ROLE_PERMISSIONS = {
    "cashier": {"label": "كاشير", "views": ["pos", "orders"]},
    "barista": {"label": "باريستا", "views": ["kitchen"]},
    "shift": {"label": "مدير شيفت", "views": ["pos", "orders", "kitchen", "inv"]},
    "manager": {"label": "مدير / مساعد مدير", "views": ["pos", "orders", "kitchen", "inv", "reports"]},
    "acc": {"label": "محاسب", "views": ["reports", "inv", "prices"]},
    "owner": {"label": "المالك", "views": ["reports"]},
}


@dataclass
class ItemUsageSpec:
    size: str
    milk: str
    tops: list[str]
    qty: int


def compute_item_usage(product: Product, item_in: ItemUsageSpec) -> dict[str, float]:
    usage: dict[str, float] = {}
    sz_mult = float(SIZE_MAP[item_in.size]["mult"])
    milk_mult = float(MILK_MAP[item_in.milk]["mult"])
    for ing_id, base_qty in (product.recipe or {}).items():
        factor = 1.0 if ing_id == "cup" else sz_mult
        if ing_id == "milk":
            factor *= milk_mult
        usage[ing_id] = usage.get(ing_id, 0.0) + float(base_qty) * factor * item_in.qty

    for top in item_in.tops:
        usage[top] = usage.get(top, 0.0) + 15.0 * item_in.qty
    return usage


def compute_unit_price(product: Product, item_in: ItemUsageSpec) -> float:
    tops_price = sum(float(TOP_MAP[t]["price"]) for t in item_in.tops)
    return (
        float(product.price)
        + float(SIZE_MAP[item_in.size]["price"])
        + float(MILK_MAP[item_in.milk]["price"])
        + tops_price
    )


def next_order_number(cfg: SystemConfig | None) -> int:
    if cfg is None:
        return 1
    now = datetime.now()
    shift = 1 if now.hour < 15 else 2
    period_key = f"{now.date().isoformat()}-S{shift}" if cfg.mode == "shift" else now.date().isoformat()
    if cfg.counter_key != period_key:
        cfg.counter_key = period_key
        cfg.counter = max(0, cfg.start_no - 1)
    cfg.counter += 1
    return cfg.counter


def serialize_order(o: Order) -> dict:
    return {
        "id": o.id,
        "no": o.no,
        "items": o.items,
        "type": o.order_type,
        "pay": o.pay_method,
        "subtotal": o.subtotal,
        "discount": o.discount,
        "total": o.total,
        "status": o.status,
        "time": o.created_at,
    }


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "iced-drinks-pos"}


@app.post("/api/auth/login")
def login(payload: LoginRequest):
    info = ROLE_PERMISSIONS[payload.role]
    return {"role": payload.role, "label": info["label"], "views": info["views"]}


@app.get("/api/state")
def get_state(db: Session = Depends(get_db)):
    inv_rows = db.query(InventoryItem).all()
    prod_rows = db.query(Product).all()
    order_rows = db.query(Order).order_by(Order.created_at.asc()).all()
    cfg = db.query(SystemConfig).filter(SystemConfig.id == 1).first()

    return {
        "inv": [
            {
                "id": i.id,
                "n": i.name,
                "u": i.unit,
                "stock": i.stock,
                "min": i.min_stock,
                "bu": i.buy_unit,
                "bq": i.buy_qty,
            }
            for i in inv_rows
        ],
        "prods": [
            {
                "id": p.id,
                "name": p.name,
                "cat": p.cat,
                "price": p.price,
                "recipe": p.recipe,
            }
            for p in prod_rows
        ],
        "orders": [serialize_order(o) for o in order_rows],
        "counter": cfg.counter if cfg else 0,
        "ckey": cfg.counter_key if cfg else "",
        "set": {"mode": cfg.mode if cfg else "day", "start": cfg.start_no if cfg else 1},
        "codes": cfg.discount_codes if cfg else {},
    }


@app.post("/api/orders", status_code=201)
def create_order(payload: OrderCreate, db: Session = Depends(get_db)):
    cfg = db.query(SystemConfig).filter(SystemConfig.id == 1).first()
    inv_map = {i.id: i for i in db.query(InventoryItem).all()}
    prod_map = {p.id: p for p in db.query(Product).all()}

    total_need: dict[str, float] = {}
    subtotal = 0.0
    serialized_items = []

    for item_in in payload.items:
        product = prod_map.get(item_in.pid)
        if not product:
            raise HTTPException(status_code=404, detail=f"Product '{item_in.pid}' not found")

        spec = ItemUsageSpec(
            size=item_in.size,
            milk=item_in.milk,
            tops=list(item_in.tops),
            qty=item_in.qty,
        )
        unit_price = compute_unit_price(product, spec)
        subtotal += unit_price * item_in.qty

        item_usage = compute_item_usage(product, spec)
        for ing_id, qty_used in item_usage.items():
            total_need[ing_id] = total_need.get(ing_id, 0.0) + qty_used

        serialized_items.append(
            {
                "pid": product.id,
                "name": product.name,
                "size": item_in.size,
                "milk": item_in.milk,
                "sug": item_in.sug,
                "tops": list(item_in.tops),
                "qty": item_in.qty,
                "unit_price": unit_price,
            }
        )

    for ing_id, needed in total_need.items():
        ing = inv_map.get(ing_id)
        if not ing or ing.stock < needed:
            ing_name = ing.name if ing else ing_id
            raise HTTPException(status_code=409, detail=f"المخزون غير كافي: {ing_name}")

    code_key = (payload.code or "").strip().upper()
    pct = float((cfg.discount_codes or {}).get(code_key, 0)) if cfg else 0.0
    discount = round(subtotal * pct / 100.0, 2)
    total = round(subtotal - discount, 2)

    for ing_id, needed in total_need.items():
        inv_map[ing_id].stock = round(inv_map[ing_id].stock - needed, 3)

    order_no = next_order_number(cfg)
    now_ms = int(time.time() * 1000)
    order = Order(
        id=now_ms,
        no=order_no,
        items=serialized_items,
        order_type=payload.order_type,
        pay_method=payload.pay_method,
        subtotal=subtotal,
        discount=discount,
        total=total,
        status="new",
        created_at=now_ms,
    )
    db.add(order)
    db.commit()
    db.refresh(order)

    low_alerts = [
        {"id": i.id, "name": i.name, "stock": i.stock, "min": i.min_stock}
        for i in inv_map.values()
        if i.id in total_need and i.stock <= i.min_stock
    ]

    return {"order": serialize_order(order), "low_stock_alerts": low_alerts}


@app.get("/api/kitchen")
def kitchen_queue(db: Session = Depends(get_db)):
    now_ms = int(time.time() * 1000)
    orders = db.query(Order).filter(Order.status == "new").order_by(Order.created_at.asc()).all()
    return [
        {
            **serialize_order(o),
            "late": (now_ms - o.created_at) > 5 * 60 * 1000,
        }
        for o in orders
    ]


@app.post("/api/orders/{order_id}/done")
def mark_order_done(order_id: int, db: Session = Depends(get_db)):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    order.status = "done"
    db.commit()
    return serialize_order(order)


@app.post("/api/orders/{order_id}/return")
def return_order(order_id: int, db: Session = Depends(get_db)):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.status not in ("new", "done"):
        raise HTTPException(status_code=400, detail="Order cannot be returned")

    inv_map = {i.id: i for i in db.query(InventoryItem).all()}
    prod_map = {p.id: p for p in db.query(Product).all()}

    for raw in order.items:
        pid = raw.get("pid")
        product = prod_map.get(str(pid)) if pid is not None else None
        if product:
            spec = ItemUsageSpec(
                size=str(raw.get("size", "m")),
                milk=str(raw.get("milk", "full")),
                tops=list(raw.get("tops", [])),
                qty=int(raw.get("qty", 1)),
            )
            usage = compute_item_usage(product, spec)
            for ing_id, qty_used in usage.items():
                if ing_id in inv_map:
                    inv_map[ing_id].stock = round(inv_map[ing_id].stock + qty_used, 3)

    order.status = "returned"
    db.commit()
    return serialize_order(order)


@app.post("/api/orders/{order_id}/waste")
def mark_order_waste(order_id: int, db: Session = Depends(get_db)):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.status not in ("new", "done"):
        raise HTTPException(status_code=400, detail="Order cannot be marked as waste")

    order.status = "waste"
    db.commit()
    return serialize_order(order)


@app.get("/api/inventory")
def list_inventory(db: Session = Depends(get_db)):
    items = db.query(InventoryItem).all()
    return {
        "low_stock": [
            {"id": i.id, "name": i.name, "stock": i.stock, "min": i.min_stock}
            for i in items
            if i.stock <= i.min_stock
        ],
        "items": [
            {
                "id": i.id,
                "name": i.name,
                "unit": i.unit,
                "stock": i.stock,
                "min_stock": i.min_stock,
                "buy_unit": i.buy_unit,
                "buy_qty": i.buy_qty,
            }
            for i in items
        ],
    }


@app.post("/api/inventory/{item_id}/restock")
def restock_inventory(item_id: str, payload: RestockRequest, db: Session = Depends(get_db)):
    item = db.query(InventoryItem).filter(InventoryItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Inventory item not found")
    added = payload.buy_units * item.buy_qty
    item.stock = round(item.stock + added, 3)
    db.commit()
    return {"id": item.id, "name": item.name, "added": added, "stock": item.stock}


@app.patch("/api/inventory/{item_id}/min")
def update_min_stock(item_id: str, payload: MinStockUpdate, db: Session = Depends(get_db)):
    item = db.query(InventoryItem).filter(InventoryItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Inventory item not found")
    item.min_stock = payload.min_stock
    db.commit()
    return {"id": item.id, "min_stock": item.min_stock}


@app.patch("/api/products/{product_id}/price")
def update_product_price(product_id: str, payload: PriceUpdate, db: Session = Depends(get_db)):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    product.price = payload.price
    db.commit()
    return {"id": product.id, "name": product.name, "price": product.price}


@app.patch("/api/settings")
def update_settings(payload: SettingsUpdate, db: Session = Depends(get_db)):
    cfg = db.query(SystemConfig).filter(SystemConfig.id == 1).first()
    if cfg is None:
        raise HTTPException(status_code=404, detail="System configuration not found")
    if payload.mode is not None:
        cfg.mode = payload.mode
    if payload.start_no is not None:
        cfg.start_no = payload.start_no
    db.commit()
    return {"mode": cfg.mode, "start_no": cfg.start_no}


@app.post("/api/reset")
def reset_system(db: Session = Depends(get_db)):
    seed_db(db, reset=True)
    return {"status": "reset_complete"}


@app.get("/api/reports")
def get_reports(days: int = Query(default=1, ge=1, le=365), db: Session = Depends(get_db)):
    cutoff_ms = int(time.time() * 1000) - days * 86_400_000
    orders = db.query(Order).filter(Order.created_at >= cutoff_ms).all()

    valid_orders = [o for o in orders if o.status in ("new", "done")]
    returned_orders = [o for o in orders if o.status == "returned"]
    waste_orders = [o for o in orders if o.status == "waste"]

    total_sales = sum(o.total for o in valid_orders)
    order_count = len(valid_orders)
    avg_order = (total_sales / order_count) if order_count else 0.0
    waste_value = sum(o.total for o in waste_orders)

    best_map: dict[str, float] = {}
    hours_map: dict[str, int] = {}
    pay_map: dict[str, float] = {}

    for o in valid_orders:
        for item in o.items or []:
            name = item.get("name", "صنف")
            best_map[name] = best_map.get(name, 0.0) + float(item.get("qty", 1))
        hr_label = f"{datetime.fromtimestamp(o.created_at / 1000).hour}:00"
        hours_map[hr_label] = hours_map.get(hr_label, 0) + 1
        pay_map[o.pay_method] = pay_map.get(o.pay_method, 0.0) + float(o.total)

    best_sellers = sorted(best_map.items(), key=lambda x: x[1], reverse=True)[:5]
    peak_hours = sorted(hours_map.items(), key=lambda x: int(x[0].split(":")[0]))
    payments = sorted(pay_map.items(), key=lambda x: x[1], reverse=True)

    return {
        "days": days,
        "total_sales": total_sales,
        "order_count": order_count,
        "avg_order": round(avg_order, 2),
        "returned_count": len(returned_orders),
        "waste_count": len(waste_orders),
        "waste_value": waste_value,
        "best_sellers": best_sellers,
        "peak_hours": peak_hours,
        "payments": payments,
    }
