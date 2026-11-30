import asyncio
import json
import logging
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any
from uuid import uuid4

from fastapi import WebSocket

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

    async def connect(self, user_id: int, websocket: WebSocket) -> None:
        await websocket.accept()
        self._connections[user_id].append(websocket)
        await websocket.send_json(
            {
                **_envelope(user_id, "connection_ready", {}),
                "payload": {
                    "connected": True,
                    "active_connections": len(self._connections[user_id]),
                },
            }
        )
        logger.info("WebSocket подключён: user_id=%s", user_id)

    def disconnect(self, user_id: int, websocket: WebSocket) -> None:
        sockets = self._connections.get(user_id)
        if not sockets:
            return
        if websocket in sockets:
            sockets.remove(websocket)
        if not sockets:
            self._connections.pop(user_id, None)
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

    async def _ensure_redis(self):
        if self._redis is not None:
            return self._redis
        async with self._lock:
            if self._redis is not None:
                return self._redis
            from redis.asyncio import Redis
            from redis.exceptions import RedisError

            from app.core.config import get_settings

            redis = Redis.from_url(get_settings().REDIS_URL, decode_responses=True)
            try:
                await redis.ping()
            except RedisError as exc:
                logger.warning("Redis недоступен (%s), события идут только в рамках процесса", exc)
                await redis.aclose()
                return None
            self._redis = redis
            self._pubsub_task = asyncio.create_task(self._listen(redis))
            logger.info("Redis подключён, события доставляются между репликами")
        return self._redis

    async def _listen(self, redis) -> None:
        pubsub = redis.pubsub()
        await pubsub.psubscribe("events:user:*")
        try:
            async for message in pubsub.listen():
                if message["type"] not in ("pmessage", "message"):
                    continue
                try:
                    user_id = int(str(message["channel"]).rsplit(":", 1)[-1])
                except ValueError:
                    continue
                await self._deliver(user_id, message["data"])
        except asyncio.CancelledError:
            pass
        except Exception as exc:
            logger.warning("Redis pub/sub слушатель остановлен: %s", exc)
        finally:
            try:
                await pubsub.aclose()
            except Exception:
                pass

    async def send_event(self, user_id: int, event: str, payload: dict[str, Any]) -> None:
        raw_message = json.dumps(_envelope(user_id, event, payload))
        redis = await self._ensure_redis()
        if redis is not None:
            try:
                await redis.publish(_channel(user_id), raw_message)
                return
            except Exception as exc:
                logger.warning("Публикация в Redis не удалась (%s), доставка локально", exc)
        await self._deliver(user_id, raw_message)

    async def close(self) -> None:
        if self._pubsub_task is not None:
            self._pubsub_task.cancel()
            try:
                await self._pubsub_task
            except asyncio.CancelledError:
                pass
        if self._redis is not None:
            await self._redis.aclose()
            self._redis = None


def _build_manager() -> BaseConnectionManager:
    from app.core.config import get_settings

    if get_settings().REDIS_URL:
        return RedisConnectionManager()
    return LocalConnectionManager()


ws_manager = _build_manager()
