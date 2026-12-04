import asyncio
import logging
import time

from app.core.config import get_settings

logger = logging.getLogger("sbersmile.kafka")

_producer = None
_lock = asyncio.Lock()
_retry_after = 0.0
RETRY_COOLDOWN_SECONDS = 30.0


async def get_kafka_producer():
    global _producer, _retry_after
    if not get_settings().KAFKA_BOOTSTRAP_SERVERS.strip():
        raise ConnectionError("KAFKA_BOOTSTRAP_SERVERS не задан")
    if _producer is not None:
        return _producer
    if time.monotonic() < _retry_after:
        raise ConnectionError("Kafka в cooldown после недавней ошибки подключения")
    async with _lock:
        if _producer is not None:
            return _producer
        if time.monotonic() < _retry_after:
            raise ConnectionError("Kafka в cooldown после недавней ошибки подключения")
        try:
            from aiokafka import AIOKafkaProducer

            producer = AIOKafkaProducer(
                bootstrap_servers=get_settings().KAFKA_BOOTSTRAP_SERVERS,
                acks="all",
                linger_ms=10,
            )
            await producer.start()
            _producer = producer
            logger.info("Kafka producer подключён: %s", get_settings().KAFKA_BOOTSTRAP_SERVERS)
        except Exception as exc:
            _retry_after = time.monotonic() + RETRY_COOLDOWN_SECONDS
            logger.warning("Kafka producer не подключён (%s), повтор через %s с", exc, RETRY_COOLDOWN_SECONDS)
            raise
    return _producer


async def close_kafka_producer() -> None:
    global _producer
    if _producer is not None:
        try:
            await _producer.stop()
        except Exception:
            pass
        _producer = None


async def send_analytics_event(topic: str, key: str, value: bytes) -> bool:
    try:
        producer = await get_kafka_producer()
    except Exception:
        return False
    try:
        await producer.send_and_wait(topic, value=value, key=key.encode())
        return True
    except Exception as exc:
        logger.warning("Не удалось опубликовать событие в %s: %s", topic, exc)
        return False
