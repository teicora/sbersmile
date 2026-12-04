import asyncio
import json
import logging
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any
from uuid import uuid4

from fastapi import WebSocket

from app.services.metrics import WS_CONNECTIONS, WS_REDIS_MODE

logger = logging.getLogger("sbersmile.ws")


def _channel(user_id: int) -> str:
    return f"events:user:{user_id}"


def _envelope(user_id: int, event: str, payload: dict[str, Any]) -> dict[str, Any]:
    return {
        "event": event,
        "event_id": str(uuid4()),
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "user_id": user_id,
        "payload": payload,
    }


class BaseConnectionManager:

    def __init__(self) -> None:
        self._connections: dict[int, list[WebSocket]] = defaultdict(list)

    async def start(self) -> None:
        return None

    async def connect(self, user_id: int, websocket: WebSocket) -> None:
        await websocket.accept()
        self._connections[user_id].append(websocket)
        WS_CONNECTIONS.set(sum(len(v) for v in self._connections.values()))
        try:
            await websocket.send_json(
                {
                    **_envelope(user_id, "connection_ready", {}),
                    "payload": {
                        "connected": True,
                        "active_connections": len(self._connections[user_id]),
                    },
                }
            )
        except Exception:
            self.disconnect(user_id, websocket)
            raise
        logger.info("WebSocket подключён: user_id=%s", user_id)

    def disconnect(self, user_id: int, websocket: WebSocket) -> None:
        sockets = self._connections.get(user_id)
        if not sockets:
            return
        if websocket in sockets:
            sockets.remove(websocket)
        if not sockets:
            self._connections.pop(user_id, None)
        WS_CONNECTIONS.set(sum(len(v) for v in self._connections.values()))
        logger.info("WebSocket отключён: user_id=%s", user_id)

    async def _deliver(self, user_id: int, raw_message: str) -> None:
        dead: list[WebSocket] = []
        for ws in list(self._connections.get(user_id, [])):
            try:
                await ws.send_text(raw_message)
            except Exception as exc:
                logger.warning("Не удалось отправить WS-событие user_id=%s: %s", user_id, exc)
                dead.append(ws)
        for ws in dead:
            self.disconnect(user_id, ws)


class LocalConnectionManager(BaseConnectionManager):

    async def send_event(self, user_id: int, event: str, payload: dict[str, Any]) -> None:
        await self._deliver(user_id, json.dumps(_envelope(user_id, event, payload)))


class RedisConnectionManager(BaseConnectionManager):
    def __init__(self) -> None:
        super().__init__()
        self._redis = None
        self._pubsub_task: asyncio.Task[None] | None = None
        self._lock = asyncio.Lock()
        self._closing = False
        self._subscribed = False

    async def start(self) -> None:
        self._closing = False
        await self._ensure_redis()

    async def _ensure_redis(self):
        if self._closing:
            return None
        if self._redis is not None and (
            self._pubsub_task is None or not self._pubsub_task.done()
        ):
            return self._redis
        async with self._lock:
            if self._closing:
                return None
            if self._redis is not None and (
                self._pubsub_task is None or not self._pubsub_task.done()
            ):
                return self._redis
            from redis.asyncio import Redis
            from redis.exceptions import RedisError

            from app.core.config import get_settings

            if self._redis is None:
                redis = Redis.from_url(get_settings().REDIS_URL, decode_responses=True)
                try:
                    await redis.ping()
                except RedisError as exc:
                    logger.warning("Redis недоступен (%s), события идут только в рамках процесса", exc)
                    await redis.aclose()
                    WS_REDIS_MODE.set(0)
                    return None
                self._redis = redis
            if self._pubsub_task is None or self._pubsub_task.done():
                self._pubsub_task = asyncio.create_task(self._listen_forever())
            WS_REDIS_MODE.set(1)
            logger.info("Redis подключён, события доставляются между репликами")
        return self._redis

    async def _listen_forever(self) -> None:
        from redis.asyncio import Redis
        from app.core.config import get_settings

        backoff = 1.0
        while not self._closing:
            pubsub = None
            try:
                async with self._lock:
                    if self._redis is None:
                        redis = Redis.from_url(get_settings().REDIS_URL, decode_responses=True)
                        await redis.ping()
                        self._redis = redis
                    current_redis = self._redis
                pubsub = current_redis.pubsub()
                await pubsub.psubscribe("events:user:*")
                self._subscribed = True
                WS_REDIS_MODE.set(1)
                backoff = 1.0
                async for message in pubsub.listen():
                    if self._closing:
                        break
                    if message["type"] not in ("pmessage", "message"):
                        continue
                    try:
                        user_id = int(str(message["channel"]).rsplit(":", 1)[-1])
                    except ValueError:
                        continue
                    await self._deliver(user_id, message["data"])
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                self._subscribed = False
                WS_REDIS_MODE.set(0)
                logger.warning("Redis pub/sub слушатель оборвался (%s), повтор через %.1f с", exc, backoff)
                async with self._lock:
                    old_redis = self._redis
                    self._redis = None
                if old_redis is not None:
                    try:
                        await old_redis.aclose()
                    except Exception:
                        pass
                await asyncio.sleep(backoff)
                backoff = min(backoff * 2, 15.0)
            finally:
                self._subscribed = False
                if pubsub is not None:
                    try:
                        await pubsub.aclose()
                    except Exception:
                        pass

    async def send_event(self, user_id: int, event: str, payload: dict[str, Any]) -> None:
        raw_message = json.dumps(_envelope(user_id, event, payload))
        redis = await self._ensure_redis()
        if redis is not None and self._subscribed:
            try:
                await redis.publish(_channel(user_id), raw_message)
                return
            except Exception as exc:
                logger.warning("Публикация в Redis не удалась (%s), доставка локально", exc)
        await self._deliver(user_id, raw_message)

    async def close(self) -> None:
        self._closing = True
        if self._pubsub_task is not None:
            self._pubsub_task.cancel()
            try:
                await self._pubsub_task
            except asyncio.CancelledError:
                pass
            self._pubsub_task = None
        if self._redis is not None:
            await self._redis.aclose()
            self._redis = None
        WS_REDIS_MODE.set(0)


def _build_manager() -> BaseConnectionManager:
    from app.core.config import get_settings

    if get_settings().REDIS_URL:
        return RedisConnectionManager()
    return LocalConnectionManager()


ws_manager = _build_manager()
