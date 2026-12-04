from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Path
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import require_staff
from app.db.session import get_db
from app.models.city import CityStat
from app.models.push import PushSubscription
from app.models.transaction import Transaction
from app.models.user import User
from app.schemas.push import AdminUserRow, BiometricStateResponse
from app.services.biometrics import (
    confirm_biometrics,
    refresh_state,
    request_biometrics,
    revoke_biometrics,
)
from app.services.gamification import get_user_or_404

router = APIRouter(tags=["admin-panel"])

MAX_PG_INT32 = 2_147_483_647


@router.get("/admin/users", response_model=list[AdminUserRow], summary="Клиенты для админки")
async def list_users(
    _admin: None = Depends(require_staff), db: AsyncSession = Depends(get_db)
) -> list[AdminUserRow]:
    push_counts = dict(
        (
            await db.execute(
                select(PushSubscription.user_id, func.count(PushSubscription.id))
                .where(PushSubscription.is_active.is_(True))
                .group_by(PushSubscription.user_id)
            )
        ).all()
    )
    rows = (
        await db.execute(
            select(
                User.id,
                User.phone,
                User.full_name,
                CityStat.name,
                User.luchiki_balance,
                User.streak_count,
                User.biometrics_status,
                User.has_biometry,
                User.pinless_limit_rub,
                User.charity_cashback_percent,
            )
            .join(CityStat, CityStat.code == User.city_code, isouter=True)
            .order_by(User.id)
        )
    ).all()
    return [
        AdminUserRow(
            id=int(user_id),
            phone=phone,
            full_name=full_name,
            city_name=city_name or "—",
            luchiki_balance=int(luchiki or 0),
            streak_count=int(streak or 0),
            biometrics_status=biometry_status,
            has_biometry=bool(has_biometry),
            push_subscriptions=int(push_counts.get(user_id, 0)),
            pinless_limit_rub=int(pinless_limit_rub or 1000),
            charity_cashback_percent=int(charity_cashback_percent or 0),
        )
        for (
            user_id,
            phone,
            full_name,
            city_name,
            luchiki,
            streak,
            biometry_status,
            has_biometry,
            pinless_limit_rub,
            charity_cashback_percent,
        ) in rows
    ]


@router.get("/admin/overview", summary="Сводка стенда")
async def overview(
    _admin: None = Depends(require_staff), db: AsyncSession = Depends(get_db)
) -> dict:
    since = datetime.now(timezone.utc) - timedelta(days=1)
    users_total = await db.scalar(select(func.count(User.id)))
    biometry_active = await db.scalar(
        select(func.count(User.id)).where(User.has_biometry.is_(True))
    )
    payments_24h = await db.scalar(
        select(func.count(Transaction.id)).where(Transaction.created_at >= since)
    )
    push_active = await db.scalar(
        select(func.count(PushSubscription.id)).where(PushSubscription.is_active.is_(True))
    )
    return {
        "users": int(users_total or 0),
        "biometry_active": int(biometry_active or 0),
        "payments_24h": int(payments_24h or 0),
        "push_subscriptions": int(push_active or 0),
    }


@router.get(
    "/admin/biometrics/{user_id}",
    response_model=BiometricStateResponse,
    summary="Статус биометрии клиента",
)
async def biometrics_state(
    user_id: int = Path(..., ge=1, le=MAX_PG_INT32),
    _admin: None = Depends(require_staff),
    db: AsyncSession = Depends(get_db),
) -> BiometricStateResponse:
    user = await get_user_or_404(db, user_id)
    return BiometricStateResponse(**await refresh_state(db, user))


@router.post(
    "/admin/biometrics/{user_id}/request",
    response_model=BiometricStateResponse,
    summary="Подать заявку в ЕБС (эмуляция Госуслуг)",
)
async def biometrics_request(
    user_id: int = Path(..., ge=1, le=MAX_PG_INT32),
    _admin: None = Depends(require_staff),
    db: AsyncSession = Depends(get_db),
) -> BiometricStateResponse:
    user = await get_user_or_404(db, user_id)
    return BiometricStateResponse(**await request_biometrics(db, user))


@router.post(
    "/admin/biometrics/{user_id}/confirm",
    response_model=BiometricStateResponse,
    summary="Подтвердить биометрию в ЕБС",
)
async def biometrics_confirm(
    user_id: int = Path(..., ge=1, le=MAX_PG_INT32),
    _admin: None = Depends(require_staff),
    db: AsyncSession = Depends(get_db),
) -> BiometricStateResponse:
    user = await get_user_or_404(db, user_id)
    return BiometricStateResponse(**await confirm_biometrics(db, user))


@router.post(
    "/admin/biometrics/{user_id}/revoke",
    response_model=BiometricStateResponse,
    summary="Отозвать биометрию",
)
async def biometrics_revoke(
    user_id: int = Path(..., ge=1, le=MAX_PG_INT32),
    _admin: None = Depends(require_staff),
    db: AsyncSession = Depends(get_db),
) -> BiometricStateResponse:
    user = await get_user_or_404(db, user_id)
    return BiometricStateResponse(**await revoke_biometrics(db, user))
