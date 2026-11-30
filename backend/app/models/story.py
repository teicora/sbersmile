from datetime import datetime, timezone
from decimal import Decimal
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

class Story(Base):

    __tablename__ = "stories"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    fund_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("charity_funds.id", ondelete="SET NULL"), nullable=True
    )
    city_code: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("city_stats.code", ondelete="SET NULL"), nullable=True
    )
    title: Mapped[str] = mapped_column(String(140), nullable=False)
    subtitle: Mapped[str] = mapped_column(String(220), nullable=False)
    badge_text: Mapped[str] = mapped_column(String(48), nullable=False)
    body_text: Mapped[str] = mapped_column(Text, nullable=False)
    impact_metric: Mapped[str] = mapped_column(String(80), nullable=False)
    total_raised_rub: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    total_smiles: Mapped[int] = mapped_column(Integer, nullable=False)
    base_personal_rub: Mapped[Decimal] = mapped_column(
        Numeric(10, 2), default=Decimal("0.00"), nullable=False
    )
    gradient_theme: Mapped[str] = mapped_column(String(32), default="emerald", nullable=False)
    cover_emoji: Mapped[str] = mapped_column(String(16), nullable=False)
    is_closed_campaign: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    published_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )
