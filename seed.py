from sqlalchemy.orm import Session

from models import InventoryItem, Order, Product, SystemConfig

INITIAL_INVENTORY = [
    ("milk", "لبن", "مل", 24000, 4000, "كرتونة", 12000),
    ("cup", "أكواب", "قطعة", 500, 100, "علبة", 50),
    ("cof", "بن قهوة", "جم", 4000, 800, "كيس", 1000),
    ("cocoa", "كاكاو خام", "جم", 3000, 600, "كيس", 1000),
    ("man", "مانجو", "جم", 8000, 2000, "كرتونة", 5000),
    ("str", "فراولة", "جم", 6000, 2000, "كرتونة", 5000),
    ("icr", "آيس كريم", "جم", 12000, 3000, "علبة", 5000),
    ("car", "صوص كراميل", "مل", 3000, 500, "إزازة", 1000),
    ("cho", "صوص شوكولاتة", "مل", 3000, 500, "إزازة", 1000),
    ("cre", "كريمة", "جم", 2500, 500, "علبة", 500),
    ("oreo", "أوريو", "جم", 2000, 400, "كرتونة", 1000),
    ("cookies", "كوكيز", "جم", 2000, 400, "كرتونة", 1000),
    ("marshmallow", "مارشميلو", "جم", 1500, 300, "كيس", 500),
    ("brownies", "براونيز", "جم", 2000, 400, "علبة", 1000),
    ("hazelnut", "بندق", "جم", 2000, 400, "كيس", 1000),
]

INITIAL_PRODUCTS = [
    # Cold Drinks (Existing)
    ("c1", "آيس لاتيه", "coffee", 45, {"cof": 18, "milk": 150, "cup": 1}),
    ("c2", "آيس موكا", "coffee", 55, {"cof": 18, "milk": 120, "cho": 20, "cup": 1}),
    ("s1", "سموذي مانجو", "smooth", 50, {"man": 200, "milk": 80, "cup": 1}),
    ("s2", "سموذي فراولة", "smooth", 50, {"str": 200, "milk": 80, "cup": 1}),
    ("m1", "ميلك شيك فانيليا", "shake", 55, {"icr": 150, "milk": 200, "cup": 1}),
    ("m2", "ميلك شيك شوكولاتة", "shake", 60, {"icr": 150, "milk": 200, "cho": 30, "cup": 1}),
    ("i1", "كوب آيس كريم", "ice", 35, {"icr": 180, "cup": 1}),
    # Hot Coffee (M prices from menu)
    ("hc1", "إسبريسو", "coffee", 50, {"cof": 18, "cup": 1}),
    ("hc2", "أمريكانو", "coffee", 70, {"cof": 18, "cup": 1}),
    ("hc3", "كابتشينو", "coffee", 80, {"cof": 18, "milk": 140, "cup": 1}),
    ("hc4", "لاتيه", "coffee", 80, {"cof": 18, "milk": 180, "cup": 1}),
    ("hc5", "سبانيش لاتيه", "coffee", 100, {"cof": 18, "milk": 180, "cup": 1}),
    ("hc6", "سولتد كراميل", "coffee", 100, {"cof": 18, "milk": 160, "car": 20, "cup": 1}),
    ("hc7", "ماتشا", "coffee", 120, {"milk": 180, "cup": 1}),
    # Hot Chocolate (L prices from menu)
    ("hch1", "هوت شوكليت كلاسيك", "shake", 100, {"cocoa": 25, "cho": 20, "milk": 220, "cup": 1}),
    ("hch2", "هوت شوكليت أوريو", "shake", 110, {"cocoa": 25, "oreo": 30, "milk": 220, "cup": 1}),
    ("hch3", "هوت شوكليت كوكيز", "shake", 120, {"cocoa": 25, "cookies": 30, "milk": 220, "cup": 1}),
    ("hch4", "هوت شوكليت مارشميلو", "shake", 120, {"cocoa": 25, "marshmallow": 25, "milk": 220, "cup": 1}),
    ("hch5", "هوت شوكليت براونيز", "shake", 120, {"cocoa": 25, "brownies": 35, "milk": 220, "cup": 1}),
    ("hch6", "هوت شوكليت بندق", "shake", 130, {"cocoa": 25, "hazelnut": 25, "milk": 220, "cup": 1}),
]


def seed_db(db: Session, reset: bool = False) -> None:
    if reset:
        db.query(Order).delete()
        db.query(Product).delete()
        db.query(InventoryItem).delete()
        db.query(SystemConfig).delete()
        db.commit()

    if db.query(InventoryItem).count() == 0:
        for item_id, name, unit, stock, min_stock, buy_unit, buy_qty in INITIAL_INVENTORY:
            db.add(
                InventoryItem(
                    id=item_id,
                    name=name,
                    unit=unit,
                    stock=stock,
                    min_stock=min_stock,
                    buy_unit=buy_unit,
                    buy_qty=buy_qty,
                )
            )

    if db.query(Product).count() == 0:
        for prod_id, name, cat, price, recipe in INITIAL_PRODUCTS:
            db.add(Product(id=prod_id, name=name, cat=cat, price=price, recipe=recipe))

    if db.query(SystemConfig).count() == 0:
        db.add(
            SystemConfig(
                id=1,
                mode="day",
                start_no=1,
                counter=0,
                counter_key="",
                discount_codes={"ICE10": 10, "STUDENT5": 5},
            )
        )

    db.commit()
