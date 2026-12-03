import asyncio
import logging
from datetime import datetime, timedelta, timezone

from redis.asyncio import Redis
from sqlalchemy import delete, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings as get_app_settings
from app.models.event_outbox import EventOutbox
from app.worker.config import get_worker_settings
from app.worker.db import SessionLocal
from app.worker.metrics import OUTBOX_BACKLOG, RELAY_PUBLISHED

logger = logging.getLogger("sbersmile.worker.relay")

OPERATIONAL_TOPICS = {"city_smile", "charity_donation"}


async def _claim_batch(session: AsyncSession) -> list[EventOutbox]:
    settings = get_worker_settings()
    stmt = (
        select(EventOutbox)
        .where(EventOutbox.published_at.is_(None))
        .order_by(EventOutbox.id)
        .limit(settings.OUTBOX_BATCH_SIZE)
    )
    if session.get_bind().dialect.name == "postgresql":
        stmt = stmt.with_for_update(skip_locked=True)
    return list(await session.scalars(stmt))


async def relay_batch(redis: Redis, session: AsyncSession) -> int:
    settings = get_worker_settings()
    events = await _claim_batch(session)
    if not events:
        return 0

    pipe = redis.pipeline(transaction=False)
    sent_count = 0
    for event in events:
        if event.topic == "achievements_evaluate":
            target_stream = settings.WORKER_ACHIEVEMENTS_STREAM
        elif event.topic in OPERATIONAL_TOPICS:
            target_stream = settings.WORKER_STREAM
        else:
            continue
        pipe.xadd(
            target_stream,
            {
                "outbox_id": str(event.id),
                "topic": event.topic,
                "aggregate_id": str(event.aggregate_id),
                "payload": event.payload_json,
                "attempt": "0",
            },
            maxlen=settings.WORKER_STREAM_MAXLEN,
            approximate=True,
        )
        sent_count += 1
    if sent_count:
        await pipe.execute()

    await session.execute(
        update(EventOutbox)
        .where(EventOutbox.id.in_([e.id for e in events]))
        .values(published_at=datetime.now(timezone.utc))
    )
    await session.commit()

    if sent_count:
        RELAY_PUBLISHED.inc(sent_count)
    return len(events)


async def cleanup_published(session: AsyncSession) -> int:
    settings = get_worker_settings()
    cutoff = datetime.now(timezone.utc) - timedelta(hours=settings.OUTBOX_RETENTION_HOURS)
    stmt = delete(EventOutbox).where(EventOutbox.published_at < cutoff)
    if get_app_settings().KAFKA_BOOTSTRAP_SERVERS:
        stmt = stmt.where(EventOutbox.published_kafka_at.is_not(None))
    result = await session.execute(stmt)
    await session.commit()
    return result.rowcount or 0


async def update_backlog_gauge(session: AsyncSession) -> None:
    total = await session.scalar(
        select(text("COUNT(*)")).select_from(EventOutbox).where(EventOutbox.published_at.is_(None))
    )
    OUTBOX_BACKLOG.set(int(total or 0))


async def wait_or_shutdown(shutdown_event: asyncio.Event, delay: float) -> None:
    try:
        await asyncio.wait_for(shutdown_event.wait(), timeout=delay)
    except TimeoutError:
        pass


async def relay_loop(redis: Redis, shutdown_event: asyncio.Event) -> None:
    settings = get_worker_settings()
    cleanup_ticks = 0
    logger.info(
        "Relay запущен: outbox -> %s (батч до %s)",
        settings.WORKER_STREAM,
        settings.OUTBOX_BATCH_SIZE,
    )
    while not shutdown_event.is_set():
        try:
            async with SessionLocal() as session:
                published = await relay_batch(redis, session)
                cleanup_ticks += 1
                if cleanup_ticks % 60 == 0:
                    removed = await cleanup_published(session)
                    if removed:
                        logger.info("Outbox: удалено опубликованных записей: %s", removed)
                await update_backlog_gauge(session)
            if published == 0:
                await wait_or_shutdown(shutdown_event, settings.OUTBOX_POLL_INTERVAL_SECONDS)
        except Exception as exc:
            logger.warning("Ошибка relay-цикла: %s", exc)
            await wait_or_shutdown(shutdown_event, settings.OUTBOX_POLL_INTERVAL_SECONDS)
