from sqlalchemy import Float, Integer, JSON, String
from sqlalchemy.orm import Mapped, mapped_column

from database import Base


class InventoryItem(Base):
    __tablename__ = "inventory_items"

    id: Mapped[str] = mapped_column(String, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String, nullable=False)
    unit: Mapped[str] = mapped_column(String, nullable=False)
    stock: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    min_stock: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    buy_unit: Mapped[str] = mapped_column(String, nullable=False)
    buy_qty: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)


class Product(Base):
    __tablename__ = "products"

    id: Mapped[str] = mapped_column(String, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String, nullable=False)
    cat: Mapped[str] = mapped_column(String, nullable=False, index=True)
    price: Mapped[float] = mapped_column(Float, nullable=False)
    recipe: Mapped[dict[str, float]] = mapped_column(JSON, nullable=False, default=dict)


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    no: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    items: Mapped[list[dict]] = mapped_column(JSON, nullable=False)
    order_type: Mapped[str] = mapped_column(String, nullable=False, default="تيك أواي")
    pay_method: Mapped[str] = mapped_column(String, nullable=False, default="cash")
    subtotal: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    discount: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    total: Mapped[float] = mapped_column(Float, nullable=False)
    status: Mapped[str] = mapped_column(String, nullable=False, default="new", index=True)
    created_at: Mapped[int] = mapped_column(Integer, nullable=False, index=True)


class SystemConfig(Base):
    __tablename__ = "system_config"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    mode: Mapped[str] = mapped_column(String, nullable=False, default="day")
    start_no: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    counter: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    counter_key: Mapped[str] = mapped_column(String, nullable=False, default="")
    discount_codes: Mapped[dict[str, float]] = mapped_column(JSON, nullable=False, default=dict)
