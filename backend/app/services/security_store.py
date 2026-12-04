import asyncio
import time
from uuid import uuid4

_INCR_WINDOW_LUA = """
local current = redis.call('INCR', KEYS[1])
if current == 1 or redis.call('TTL', KEYS[1]) == -1 then
    redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
end
return current
"""


class LocalSecurityStore:

    def __init__(self) -> None:
        self._tickets: dict[str, tuple[int, float]] = {}
        self._counters: dict[str, tuple[int, float]] = {}
        self._lock = asyncio.Lock()

    async def put_ticket(self, user_id: int, ttl_seconds: int) -> str:
        ticket = uuid4().hex
        async with self._lock:
            now = time.monotonic()
            self._tickets = {k: v for k, v in self._tickets.items() if v[1] > now}
            self._tickets[ticket] = (user_id, now + ttl_seconds)
        return ticket

    async def pop_ticket(self, ticket: str) -> int | None:
        async with self._lock:
            entry = self._tickets.pop(ticket, None)
        if entry is None or entry[1] <= time.monotonic():
            return None
        return entry[0]

    MAX_COUNTERS = 4096

    async def incr_window(self, key: str, window_seconds: int) -> int:
        async with self._lock:
            now = time.monotonic()
            if len(self._counters) >= self.MAX_COUNTERS:
                expired = [k for k, v in self._counters.items() if v[1] <= now]
                for k in expired:
                    del self._counters[k]
                overflow = len(self._counters) - (self.MAX_COUNTERS - 1)
                if overflow > 0:
                    for k in list(self._counters.keys())[:overflow]:
                        del self._counters[k]
            current, deadline = self._counters.get(key, (0, 0.0))
            if deadline <= now:
                current, deadline = 0, now + window_seconds
            current += 1
            self._counters[key] = (current, deadline)
            return current

    async def close(self) -> None:
        return None


class RedisSecurityStore:

    def __init__(self, redis_url: str) -> None:
        self._redis_url = redis_url
        self._redis = None
        self._lock = asyncio.Lock()

    async def _get_redis(self):
        if self._redis is not None:
            return self._redis
        async with self._lock:
            if self._redis is not None:
                return self._redis
            from redis.asyncio import Redis

            self._redis = Redis.from_url(self._redis_url, decode_responses=True)
        return self._redis

    async def put_ticket(self, user_id: int, ttl_seconds: int) -> str:
        ticket = uuid4().hex
        redis = await self._get_redis()
        await redis.set(f"ws:ticket:{ticket}", user_id, ex=ttl_seconds)
        return ticket

    async def pop_ticket(self, ticket: str) -> int | None:
        redis = await self._get_redis()
        value = await redis.getdel(f"ws:ticket:{ticket}")
        if value is None:
            return None
        try:
            return int(value)
        except (TypeError, ValueError):
            return None

    async def incr_window(self, key: str, window_seconds: int) -> int:
        redis = await self._get_redis()
        redis_key = f"ratelimit:{key}"
        result = await redis.eval(_INCR_WINDOW_LUA, 1, redis_key, str(window_seconds))
        return int(result)

    async def close(self) -> None:
        async with self._lock:
            if self._redis is not None:
                try:
                    await self._redis.aclose()
                except Exception:
                    pass
                self._redis = None


_store = None
_store_lock = asyncio.Lock()


async def get_security_store():
    global _store
    if _store is not None:
        return _store
    async with _store_lock:
        if _store is None:
            from app.core.config import get_settings

            redis_url = get_settings().REDIS_URL
            _store = RedisSecurityStore(redis_url) if redis_url else LocalSecurityStore()
    return _store


async def close_security_store() -> None:
    global _store
    async with _store_lock:
        if _store is not None:
            await _store.close()
            _store = None
