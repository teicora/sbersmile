from datetime import datetime, timezone
from decimal import Decimal
from sqlalchemy import DateTime, Integer, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

class CityStat(Base):

    __tablename__ = "city_stats"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    region_badge: Mapped[str] = mapped_column(String(64), nullable=False)
    total_smiles: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    smiles_per_1000: Mapped[Decimal] = mapped_column(
        Numeric(8, 2), default=Decimal("0.00"), nullable=False
    )
    total_charity_rub: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )
    active_users_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    goal_title: Mapped[str] = mapped_column(String(160), nullable=False)
    goal_progress_pct: Mapped[Decimal] = mapped_column(
        Numeric(5, 2), default=Decimal("0.00"), nullable=False
    )
    goal_smiles: Mapped[int] = mapped_column(Integer, default=50000, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
