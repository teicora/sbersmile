from sqlalchemy import Boolean, Float, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

class Terminal(Base):

    __tablename__ = "terminals"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    category: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    address: Mapped[str] = mapped_column(String(220), nullable=False)
    city_code: Mapped[str] = mapped_column(String(32), default="yakutsk", nullable=False, index=True)
    lat: Mapped[float] = mapped_column(Float, nullable=False)
    lng: Mapped[float] = mapped_column(Float, nullable=False)
    bonus_luchiki: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    promo_text: Mapped[str] = mapped_column(String(220), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
