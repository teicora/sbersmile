import asyncio
import base64
import json
import logging
from datetime import datetime, timezone
from functools import lru_cache

from pywebpush import WebPushException, webpush
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.push import PushSubscription
from app.models.user import User
from app.schemas.push import is_safe_push_endpoint

logger = logging.getLogger("sbersmile.push")

PUSH_CONCURRENCY = 10


def vapid_public_key() -> str:
    return get_settings().VAPID_PUBLIC_KEY


def push_enabled() -> bool:
    settings = get_settings()
    return bool(settings.VAPID_PUBLIC_KEY and settings.VAPID_PRIVATE_KEY)


def decode_key(value: str) -> bytes:
    padding = "=" * (-len(value) % 4)
    return base64.urlsafe_b64decode(value + padding)


@lru_cache(maxsize=1)
def _vapid_private_key() -> str:
    return get_settings().VAPID_PRIVATE_KEY


def _encrypted_payload(payload: dict) -> str:
    return json.dumps(payload, ensure_ascii=False, separators=(",", ":"))


def _push_one_sync(endpoint: str, p256dh: str, auth: str, payload: dict) -> tuple[bool, int | None]:
    if not is_safe_push_endpoint(endpoint, require_dns=True):
        logger.warning("Web Push заблокирован проверкой безопасности адреса: %s…", endpoint[:40])
        return False, None
    settings = get_settings()
    try:
        webpush(
            subscription_info={"endpoint": endpoint, "keys": {"p256dh": p256dh, "auth": auth}},
            data=_encrypted_payload(payload),
            vapid_private_key=_vapid_private_key(),
            vapid_claims={"sub": settings.VAPID_SUBJECT},
            timeout=10,
        )
        return True, None
    except WebPushException as exc:
        status_code = getattr(getattr(exc, "response", None), "status_code", None)
        logger.warning("Web Push не доставлен (endpoint=%s…): %s", endpoint[:40], exc)
        return False, status_code
    except Exception as exc:
        logger.warning("Web Push ошибка: %s", exc)
        return False, None


async def _push_one(
    sem: asyncio.Semaphore,
    sub_id: int,
    endpoint: str,
    p256dh: str,
    auth: str,
    payload: dict,
) -> tuple[int, str, bool, int | None]:
    async with sem:
        ok, status_code = await asyncio.to_thread(_push_one_sync, endpoint, p256dh, auth, payload)
        return sub_id, endpoint, ok, status_code


async def save_subscription(
    db: AsyncSession,
    user_id: int,
    endpoint: str,
    p256dh: str,
    auth: str,
    user_agent: str | None,
) -> PushSubscription:
    existing = await db.scalar(
        select(PushSubscription).where(PushSubscription.endpoint == endpoint)
    )
    if existing is None:
        existing = PushSubscription(
            user_id=user_id,
            endpoint=endpoint,
            p256dh=p256dh,
            auth=auth,
            user_agent=(user_agent or "")[:300] or None,
        )
        db.add(existing)
    else:
        existing.user_id = user_id
        existing.p256dh = p256dh
        existing.auth = auth
        existing.is_active = True
        existing.user_agent = (user_agent or existing.user_agent or "")[:300] or None
    await db.commit()
    await db.refresh(existing)
    return existing


async def remove_subscription(db: AsyncSession, user_id: int, endpoint: str) -> bool:
    row = await db.scalar(
        select(PushSubscription).where(
            PushSubscription.endpoint == endpoint,
            PushSubscription.user_id == user_id,
        )
    )
    if row is None:
        return False
    await db.delete(row)
    await db.commit()
    return True


async def send_to_user(
    db: AsyncSession, user_id: int, title: str, body: str, url: str | None = None
) -> dict:
    rows = list(
        await db.scalars(
            select(PushSubscription).where(
                PushSubscription.user_id == user_id,
                PushSubscription.is_active.is_(True),
            )
        )
    )
    return await _dispatch(db, rows, title, body, url)


async def send_to_all(db: AsyncSession, title: str, body: str, url: str | None = None) -> dict:
    rows = list(
        await db.scalars(
            select(PushSubscription).where(PushSubscription.is_active.is_(True))
        )
    )
    return await _dispatch(db, rows, title, body, url)


async def _dispatch(
    db: AsyncSession,
    rows: list[PushSubscription],
    title: str,
    body: str,
    url: str | None,
) -> dict:
    if not rows:
        return {"sent": 0, "failed": 0, "subscriptions": 0}

    targets = [(row.id, row.endpoint, row.p256dh, row.auth) for row in rows]
    await db.rollback()

    payload = {
        "title": title,
        "body": body,
        "url": url or "/",
        "icon": "/icons/icon-192.png",
        "badge": "/icons/icon-192.png",
        "sent_at": datetime.now(timezone.utc).isoformat(),
    }
    sem = asyncio.Semaphore(PUSH_CONCURRENCY)
    results = await asyncio.gather(
        *(_push_one(sem, sub_id, ep, p256dh, auth, payload) for sub_id, ep, p256dh, auth in targets)
    )

    succeeded_ids: list[int] = []
    dead_endpoints: list[str] = []
    failed = 0
    for sub_id, endpoint, ok, status_code in results:
        if ok:
            succeeded_ids.append(sub_id)
        else:
            failed += 1
            if status_code in (404, 410):
                dead_endpoints.append(endpoint)

    now = datetime.now(timezone.utc)
    if succeeded_ids:
        await db.execute(
            update(PushSubscription)
            .where(PushSubscription.id.in_(succeeded_ids))
            .values(last_success_at=now)
        )
    if dead_endpoints:
        await db.execute(
            update(PushSubscription)
            .where(PushSubscription.endpoint.in_(dead_endpoints))
            .values(is_active=False)
        )
    if succeeded_ids or dead_endpoints:
        await db.commit()

    sent = len(succeeded_ids)
    logger.info("Push отправлен: успешно=%s, ошибок=%s, подписок=%s", sent, failed, len(targets))
    return {"sent": sent, "failed": failed, "subscriptions": len(targets)}


async def subscription_stats(db: AsyncSession) -> list[dict]:
    rows = (
        await db.execute(
            select(
                PushSubscription.user_id,
                User.full_name,
                User.phone,
                PushSubscription.id,
                PushSubscription.is_active,
                PushSubscription.last_success_at,
            )
            .join(User, User.id == PushSubscription.user_id)
            .order_by(PushSubscription.user_id)
        )
    ).all()
    grouped: dict[int, dict] = {}
    for user_id, full_name, phone, _sub_id, is_active, last_success in rows:
        item = grouped.setdefault(
            int(user_id),
            {
                "user_id": int(user_id),
                "full_name": full_name,
                "phone": phone,
                "active": 0,
                "total": 0,
                "last_success_at": None,
            },
        )
        item["total"] += 1
        if is_active:
            item["active"] += 1
        if last_success and (
            item["last_success_at"] is None or last_success > item["last_success_at"]
        ):
            item["last_success_at"] = last_success
    return list(grouped.values())
