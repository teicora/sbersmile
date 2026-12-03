import asyncio
import json
import logging
from datetime import datetime, timezone

from aiokafka import AIOKafkaProducer
from sqlalchemy import select, text, update

from app.core.config import get_settings
from app.models.event_outbox import EventOutbox
from app.worker.db import SessionLocal
from app.worker.metrics import OUTBOX_KAFKA_BACKLOG
from app.worker.relay import wait_or_shutdown

logger = logging.getLogger("sbersmile.worker.relay_kafka")

KAFKA_TOPIC_BY_EVENT_SOURCE = {
    "payment_processed": "payments.processed.v1",
}

PUBLISH_BATCH_SIZE = 200


async def _claim_batch(session) -> list[EventOutbox]:
    stmt = (
        select(EventOutbox)
        .where(EventOutbox.published_kafka_at.is_(None))
        .order_by(EventOutbox.id)
        .limit(PUBLISH_BATCH_SIZE)
    )
    if session.get_bind().dialect.name == "postgresql":
        stmt = stmt.with_for_update(skip_locked=True)
    return list(await session.scalars(stmt))


async def publish_batch_kafka(session, producer: AIOKafkaProducer | None) -> int:
    if producer is None:
        return 0
    events = await _claim_batch(session)
    if not events:
        return 0

    published_ids: list[int] = []
    pending: list[tuple[int, asyncio.Future]] = []

    for event in events:
        topic = KAFKA_TOPIC_BY_EVENT_SOURCE.get(event.topic)
        if topic is None:
            published_ids.append(event.id)
            continue
        message = {
            "event_id": f"{event.topic}:{event.id}",
            "topic": event.topic,
            "aggregate_id": event.aggregate_id,
            "payload": json.loads(event.payload_json),
            "occurred_at": event.created_at.isoformat(),
        }
        try:
            future = await producer.send(
                topic,
                value=json.dumps(message, ensure_ascii=False).encode(),
                key=str(event.aggregate_id).encode(),
            )
            pending.append((event.id, future))
        except Exception as exc:
            logger.warning("Kafka: не удалось поставить в очередь outbox id=%s: %s", event.id, exc)
            break

    if pending:
        results = await asyncio.gather(*(fut for _, fut in pending), return_exceptions=True)
        for (event_id, _), result in zip(pending, results):
            if isinstance(result, Exception):
                logger.warning("Kafka: не удалось подтвердить outbox id=%s: %s", event_id, result)
            else:
                published_ids.append(event_id)

    if published_ids:
        await session.execute(
            update(EventOutbox)
            .where(EventOutbox.id.in_(published_ids), EventOutbox.published_kafka_at.is_(None))
            .values(published_kafka_at=datetime.now(timezone.utc))
        )
        await session.commit()
    return len(published_ids)


async def update_backlog_gauge(session) -> None:
    total = await session.scalar(
        select(text("COUNT(*)"))
        .select_from(EventOutbox)
        .where(EventOutbox.published_kafka_at.is_(None))
    )
    OUTBOX_KAFKA_BACKLOG.set(int(total or 0))


async def kafka_relay_loop(shutdown_event: asyncio.Event) -> None:
    settings = get_settings()
    producer: AIOKafkaProducer | None = None
    while producer is None and not shutdown_event.is_set():
        try:
            producer = AIOKafkaProducer(
                bootstrap_servers=settings.KAFKA_BOOTSTRAP_SERVERS,
                acks="all",
                linger_ms=10,
            )
            await producer.start()
            logger.info("Relay Kafka запущен: outbox -> %s", settings.KAFKA_BOOTSTRAP_SERVERS)
        except Exception as exc:
            logger.warning("Kafka недоступна (%s), повтор через 5 с", exc)
            producer = None
            await wait_or_shutdown(shutdown_event, 5.0)

    ticks = 0
    try:
        while not shutdown_event.is_set():
            try:
                async with SessionLocal() as session:
                    published = await publish_batch_kafka(session, producer)
                    ticks += 1
                    if ticks % 30 == 0:
                        await update_backlog_gauge(session)
                if published == 0:
                    await wait_or_shutdown(shutdown_event, 2.0)
            except Exception as exc:
                logger.warning("Ошибка kafka-relay-цикла: %s", exc)
                await wait_or_shutdown(shutdown_event, 2.0)
    finally:
        if producer is not None:
            try:
                await producer.stop()
            except Exception:
                pass
