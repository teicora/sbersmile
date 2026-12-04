from datetime import date, datetime, timezone
from decimal import Decimal
from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.constants import MOSCOW_TZ
from app.db.base import Base

class User(Base):

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    phone: Mapped[str] = mapped_column(String(20), unique=True, nullable=False, index=True)
    keycloak_sub: Mapped[str | None] = mapped_column(
        String(64), unique=True, nullable=True, index=True
    )
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    avatar_initials: Mapped[str] = mapped_column(String(4), nullable=False)
    city_code: Mapped[str] = mapped_column(
        String(32), ForeignKey("city_stats.code"), nullable=False, index=True
    )

    has_biometry: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    biometrics_status: Mapped[str] = mapped_column(String(32), default="none", nullable=False)
    biometrics_requested_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    onboarding_branch: Mapped[str | None] = mapped_column(String(32), nullable=True)
    onboarding_completed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    onboarding_bonus_awarded: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    step_gosuslugi_biometry: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    step_sbol_linked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    step_first_payment: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    streak_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    max_streak: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    streak_freezes: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    streak_at_risk: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    luchiki_balance: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_luchiki_earned: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    xp: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    level: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    raffle_tickets: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_smiles_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_transactions_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    coffee_smiles_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    charity_rounding_enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    charity_cashback_percent: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    charity_monthly_spent: Mapped[Decimal] = mapped_column(
        Numeric(10, 2), default=Decimal("0.00"), nullable=False
    )
    charity_monthly_limit: Mapped[Decimal] = mapped_column(
        Numeric(10, 2), default=Decimal("100.00"), nullable=False
    )
    charity_monthly_period: Mapped[str] = mapped_column(
        String(7), default=lambda: datetime.now(MOSCOW_TZ).strftime("%Y-%m"), nullable=False
    )
    total_charity_contributed: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), default=Decimal("0.00"), nullable=False
    )
    selected_fund_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("charity_funds.id", ondelete="SET NULL"), nullable=True
    )

    pinless_limit_rub: Mapped[int] = mapped_column(Integer, default=1000, nullable=False)
    a11y_large_font: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    shield_notifications_enabled: Mapped[bool] = mapped_column(
        Boolean, default=True, nullable=False
    )
    shield_anti_spoofing_enabled: Mapped[bool] = mapped_column(
        Boolean, default=True, nullable=False
    )
    streak_reminder_sunday: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    selected_card_mask: Mapped[str] = mapped_column(
        String(64), default="СберКарта МИР •• 4812", nullable=False
    )

    last_smile_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_smile_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
