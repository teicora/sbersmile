from datetime import datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.user import User

STATUS_NONE = "none"
STATUS_PENDING = "pending_ebs"
STATUS_ACTIVE = "active"
STATUS_PAUSED = "paused"


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _seconds_left(user: User) -> int:
    if user.biometrics_requested_at is None:
        return 0
    elapsed = (_now() - user.biometrics_requested_at).total_seconds()
    return max(0, int(round(get_settings().EBS_VERIFICATION_SECONDS - elapsed)))


async def request_biometrics(db: AsyncSession, user: User) -> dict:
    user.biometrics_status = STATUS_PENDING
    user.biometrics_requested_at = _now()
    user.has_biometry = False
    await db.commit()
    await db.refresh(user)
    return state(user)


async def confirm_biometrics(db: AsyncSession, user: User) -> dict:
    user.has_biometry = True
    user.biometrics_status = STATUS_ACTIVE
    user.biometrics_requested_at = user.biometrics_requested_at or _now()
    user.step_gosuslugi_biometry = True
    user.step_sbol_linked = True
    await db.commit()
    await db.refresh(user)
    return state(user)


async def revoke_biometrics(db: AsyncSession, user: User) -> dict:
    user.has_biometry = False
    user.biometrics_status = STATUS_NONE
    user.biometrics_requested_at = None
    user.step_gosuslugi_biometry = False
    user.step_sbol_linked = False
    await db.commit()
    await db.refresh(user)
    return state(user)


async def refresh_state(db: AsyncSession, user: User) -> dict:
    if user.biometrics_status == STATUS_PENDING and _seconds_left(user) == 0:
        return await confirm_biometrics(db, user)
    return state(user)


def state(user: User) -> dict:
    status = user.biometrics_status
    return {
        "user_id": user.id,
        "status": status,
        "has_biometry": user.has_biometry,
        "requested_at": user.biometrics_requested_at,
        "seconds_left": _seconds_left(user) if status == STATUS_PENDING else 0,
        "verification_delay_seconds": get_settings().EBS_VERIFICATION_SECONDS,
        "step_gosuslugi_biometry": user.step_gosuslugi_biometry,
        "step_sbol_linked": user.step_sbol_linked,
        "pinless_limit_rub": int(user.pinless_limit_rub),
        "charity_cashback_percent": int(user.charity_cashback_percent),
    }
