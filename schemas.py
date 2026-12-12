from typing import Literal, Optional

from pydantic import BaseModel, Field

RoleType = Literal["cashier", "barista", "shift", "manager", "acc", "owner"]
SizeCode = Literal["s", "m", "l"]
MilkCode = Literal["full", "almond", "none"]
TopCode = Literal["car", "cho", "cre"]
PayMethod = Literal["cash", "insta", "card"]
OrderStatus = Literal["new", "done", "returned", "waste"]


class LoginRequest(BaseModel):
    role: RoleType


class OrderItemIn(BaseModel):
    pid: str
    size: SizeCode = "m"
    milk: MilkCode = "full"
    sug: int = Field(default=2, ge=0, le=3)
    tops: list[TopCode] = Field(default_factory=list)
    qty: int = Field(default=1, ge=1)


class OrderCreate(BaseModel):
    items: list[OrderItemIn] = Field(..., min_length=1)
    order_type: str = "تيك أواي"
    pay_method: PayMethod = "cash"
    code: Optional[str] = ""


class RestockRequest(BaseModel):
    buy_units: float = Field(..., gt=0)


class MinStockUpdate(BaseModel):
    min_stock: float = Field(..., ge=0)


class PriceUpdate(BaseModel):
    price: float = Field(..., ge=0)


class SettingsUpdate(BaseModel):
    mode: Optional[Literal["day", "shift"]] = None
    start_no: Optional[int] = Field(default=None, ge=1)
