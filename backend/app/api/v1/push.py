import asyncio

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.rate_limit import check_rate_limit_factory
from app.core.security import get_current_user, require_staff
from app.db.session import get_db
from app.models.push import PushSubscription
from app.models.user import User
from app.schemas.push import (
    PushStatRow,
    PushSubscribeRequest,
    PushSubscribeResponse,
    PushSendRequest,
    PushSendResponse,
    VapidKeyResponse,
    is_safe_push_endpoint,
)
from app.services.push import (
    push_enabled,
    record_and_broadcast_push,
    remove_subscription,
    save_subscription,
    send_to_all,
    send_to_user,
    subscription_stats,
    vapid_public_key,
)

router = APIRouter(tags=["push-notifications"])


@router.get("/push/public-key", response_model=VapidKeyResponse, summary="Публичный VAPID-ключ")
async def get_vapid_key() -> VapidKeyResponse:
    return VapidKeyResponse(public_key=vapid_public_key(), enabled=push_enabled())


@router.post(
    "/push/subscribe",
    response_model=PushSubscribeResponse,
    summary="Подписаться на push",
    dependencies=[Depends(check_rate_limit_factory("push_subscribe"))],
)
async def subscribe(
    payload: PushSubscribeRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PushSubscribeResponse:
    if not push_enabled():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Push-уведомления не настроены: не заданы VAPID-ключи",
        )
    safe = await asyncio.to_thread(is_safe_push_endpoint, payload.endpoint, require_dns=False)
    if not safe:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Недопустимый адрес push-подписки: требуется публичный HTTPS URL",
        )
    await save_subscription(
        db,
        user.id,
        payload.endpoint,
        payload.keys.p256dh,
        payload.keys.auth,
        request.headers.get("User-Agent"),
    )
    total = await db.scalar(
        select(func.count(PushSubscription.id)).where(
            PushSubscription.user_id == user.id,
            PushSubscription.is_active.is_(True),
        )
    )
    return PushSubscribeResponse(subscribed=True, user_id=user.id, subscriptions=int(total or 0))


@router.delete("/push/subscribe", summary="Отписаться от push")
async def unsubscribe(
    endpoint: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    removed = await remove_subscription(db, user.id, endpoint)
    return {"unsubscribed": removed, "user_id": user.id}


@router.get("/push/subscriptions", response_model=list[PushStatRow], summary="Подписки по пользователям")
async def list_subscriptions(
    _admin: None = Depends(require_staff), db: AsyncSession = Depends(get_db)
) -> list[PushStatRow]:
    rows = await subscription_stats(db)
    return [PushStatRow(**row) for row in rows]


@router.post("/push/send", response_model=PushSendResponse, summary="Отправить push-уведомление")
async def send_push(
    payload: PushSendRequest,
    _admin: None = Depends(require_staff),
    db: AsyncSession = Depends(get_db),
) -> PushSendResponse:
    if not push_enabled():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Push-уведомления не настроены: не заданы VAPID-ключи",
        )
    if payload.user_id is None:
        result = await send_to_all(db, payload.title, payload.body, payload.url)
    else:
        result = await send_to_user(db, payload.user_id, payload.title, payload.body, payload.url)
    await record_and_broadcast_push(db, payload.user_id, payload.title, payload.body, payload.url)
    return PushSendResponse(**result)
