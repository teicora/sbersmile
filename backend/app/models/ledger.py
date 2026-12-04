from datetime import datetime, timezone
from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class LuchikiLedger(Base):

    __tablename__ = "luchiki_ledger"
    __table_args__ = (
        Index("uq_luchiki_ledger_reason_ref", "reason", "ref_id", unique=True),
        Index(
            "uq_luchiki_ledger_onboarding_user",
            "user_id",
            unique=True,
            sqlite_where=text("reason = 'onboarding'"),
            postgresql_where=text("reason = 'onboarding'"),
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    delta: Mapped[int] = mapped_column(Integer, nullable=False)
    reason: Mapped[str] = mapped_column(String(40), nullable=False)
    ref_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )
