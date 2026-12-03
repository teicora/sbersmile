import asyncio
import json
import logging

logger = logging.getLogger("sbersmile.cache")

DEFAULT_TTL_SECONDS = 60

_redis = None
_redis_url: str = ""
_lock = asyncio.Lock()


async def _get_redis():
    global _redis, _redis_url
    from app.core.config import get_settings

    url = get_settings().REDIS_URL
    if not url:
        return None
    if _redis is not None and _redis_url == url:
        return _redis
    async with _lock:
        if _redis is not None and _redis_url == url:
            return _redis
        if _redis is not None:
            try:
                await _redis.aclose()
            except Exception:
                pass
            _redis = None
        from redis.asyncio import Redis

        _redis = Redis.from_url(url, decode_responses=True)
        _redis_url = url
    return _redis


async def close_cache_redis() -> None:
    global _redis, _redis_url
    async with _lock:
        if _redis is not None:
            try:
                await _redis.aclose()
            except Exception:
                pass
            _redis = None
            _redis_url = ""


async def get_cached_json(key: str) -> str | None:
    redis = await _get_redis()
    if redis is None:
        return None
    try:
        from redis.exceptions import RedisError

        try:
            return await redis.get(f"cache:{key}")
        except RedisError as exc:
            logger.warning("Чтение кэша %s не удалось: %s", key, exc)
            return None
    except Exception as exc:
        logger.warning("Чтение кэша %s не удалось: %s", key, exc)
        return None


async def set_cached_json(key: str, value: str, ttl_seconds: int = DEFAULT_TTL_SECONDS) -> None:
    redis = await _get_redis()
    if redis is None:
        return
    try:
        from redis.exceptions import RedisError

        try:
            await redis.set(f"cache:{key}", value, ex=ttl_seconds)
        except RedisError as exc:
            logger.warning("Запись в кэш %s не удалась: %s", key, exc)
    except Exception as exc:
        logger.warning("Запись в кэш %s не удалась: %s", key, exc)


async def cached_json_or(key: str, producer, ttl_seconds: int = DEFAULT_TTL_SECONDS):
    cached = await get_cached_json(key)
    if cached is not None:
        try:
            return json.loads(cached)
        except json.JSONDecodeError:
            logger.warning("Повреждённый кэш %s, пересчитываю", key)
    fresh = await producer()
    await set_cached_json(key, json.dumps(fresh, ensure_ascii=False), ttl_seconds)
    return fresh
