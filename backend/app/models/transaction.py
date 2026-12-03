from datetime import datetime, timezone
from decimal import Decimal
from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

class Transaction(Base):

    __tablename__ = "transactions"
    __table_args__ = (
        Index("ix_transactions_user_created", "user_id", "created_at", "id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    terminal_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("terminals.id", ondelete="SET NULL"), nullable=True
    )
    fund_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("charity_funds.id", ondelete="SET NULL"), nullable=True
    )
    merchant_name: Mapped[str] = mapped_column(String(160), nullable=False)
    merchant_category: Mapped[str] = mapped_column(String(64), default="retail", nullable=False)
    city_code: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    method: Mapped[str] = mapped_column(String(16), nullable=False)
    has_smile_terminal: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    luchiki_earned: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    bonus_luchiki: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    missed_luchiki: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    streak_before: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    streak_after: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    multiplier_applied: Mapped[Decimal] = mapped_column(
        Numeric(3, 1), default=Decimal("1.0"), nullable=False
    )
    charity_rounding_rub: Mapped[Decimal] = mapped_column(
        Numeric(10, 2), default=Decimal("0.00"), nullable=False
    )
    missed_charity_rub: Mapped[Decimal] = mapped_column(
        Numeric(10, 2), default=Decimal("0.00"), nullable=False
    )
    streak_status: Mapped[str] = mapped_column(String(24), default="unchanged", nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False, index=True
    )
