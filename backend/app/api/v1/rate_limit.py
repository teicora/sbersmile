import logging

from fastapi import HTTPException, Request, status

from app.core.security import get_request_claims, token_identity
from app.services.security_store import get_security_store

logger = logging.getLogger("sbersmile.rate_limit")

RATE_LIMITS: dict[str, tuple[int, int]] = {
    "simulate": (30, 60),
    "redeem": (20, 60),
    "rescue": (10, 60),
    "register": (10, 60),
    "analytics": (120, 60),
}


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
    if forwarded:
        return forwarded[:64]
    if request.client and request.client.host:
        return request.client.host[:64]
    return "unknown"


async def enforce_rate_limit(request: Request, bucket: str, identity: int | str) -> None:
    limit, window = RATE_LIMITS[bucket]
    store = await get_security_store()
    try:
        count = await store.incr_window(f"{bucket}:{identity}", window)
    except Exception as exc:
        logger.warning("Rate limit недоступен (%s), запрос пропущен без лимита", exc)
        return
    if count > limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Слишком много запросов. Повторите через {window} секунд.",
        )


def check_rate_limit_factory(bucket: str):
    async def dependency(request: Request) -> None:
        claims = await get_request_claims(request)
        if claims is None:
            return
        identity = token_identity(claims)
        if identity is None:
            return
        await enforce_rate_limit(request, bucket, identity)

    return dependency


def check_ip_or_user_rate_limit_factory(bucket: str):
    async def dependency(request: Request) -> None:
        claims = await get_request_claims(request)
        identity = token_identity(claims) if claims is not None else None
        key = f"u:{identity}" if identity is not None else f"ip:{client_ip(request)}"
        await enforce_rate_limit(request, bucket, key)

    return dependency
