import asyncio
import json
import logging
import os
import socket
from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from uuid import uuid4

from redis.asyncio import Redis
from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.charity import CharityFund
from app.models.city import CityStat
from app.models.processed_outbox import ProcessedOutboxEvent
from app.models.user import User
from app.services.gamification import evaluate_achievements
from app.services.raffle import run_weekly_draw_if_due
from app.services.reconciliation import cleanup_expired_idempotency, run_reconciliation
from app.worker import relay
from app.worker.config import get_worker_settings
from app.worker.db import SessionLocal
from app.worker.metrics import CONSUMER_DLQ, CONSUMER_PROCESSED, CONSUMER_RETRIES, STREAM_PENDING

logger = logging.getLogger("sbersmile.worker.consumer")

AGGREGATED_TOPICS = {"city_smile", "charity_donation"}
AGG_DEDUP_PREFIX = "sbersmile:agg:done:"
AGG_DEDUP_TTL_SECONDS = 7 * 24 * 3600


def consumer_name() -> str:
    return f"{socket.gethostname()}:{os.getpid()}"


async def ensure_group(redis: Redis, stream: str | None = None, group: str | None = None) -> None:
    settings = get_worker_settings()
    target_stream = stream or settings.WORKER_STREAM
    target_group = group or settings.WORKER_GROUP
    try:
        await redis.xgroup_create(target_stream, target_group, id="0", mkstream=True)
    except Exception as exc:
        if "BUSYGROUP" not in str(exc):
            raise


def empty_deltas() -> dict:
    return {
        "city_smiles": defaultdict(int),
        "fund_charity": defaultdict(lambda: Decimal("0.00")),
        "city_charity": defaultdict(lambda: Decimal("0.00")),
    }


def accumulate(deltas: dict, topic: str, aggregate_id: int, payload: dict) -> None:
    if topic == "city_smile":
        deltas["city_smiles"][aggregate_id] += 1
    elif topic == "charity_donation":
        amount = Decimal(payload["amount"])
        if payload.get("fund_id") is not None:
            deltas["fund_charity"][payload["fund_id"]] += amount
        if payload.get("city_id") is not None:
            deltas["city_charity"][payload["city_id"]] += amount


async def apply_deltas(session: AsyncSession, deltas: dict, *, commit: bool = True) -> None:
    for city_id, smiles in deltas["city_smiles"].items():
        await session.execute(
            update(CityStat)
            .where(CityStat.id == city_id)
            .values(
                total_smiles=CityStat.total_smiles + smiles,
                smiles_per_1000=CityStat.smiles_per_1000 + Decimal("0.10") * smiles,
            )
        )

    for fund_id, amount in deltas["fund_charity"].items():
        await session.execute(
            update(CharityFund)
            .where(CharityFund.id == fund_id)
            .values(total_collected_rub=CharityFund.total_collected_rub + amount)
        )

    for city_id, amount in deltas["city_charity"].items():
        await session.execute(
            update(CityStat)
            .where(CityStat.id == city_id)
            .values(total_charity_rub=CityStat.total_charity_rub + amount)
        )

    if commit:
        await session.commit()


async def refresh_goal_progress(
    session: AsyncSession, city_ids: set[int], *, commit: bool = True
) -> None:
    if not city_ids:
        return
    cities = list(
        await session.scalars(select(CityStat).where(CityStat.id.in_(city_ids)))
    )
    for city in cities:
        if city.goal_smiles > 0:
            pct = min(
                Decimal("100.00"),
                (
                    Decimal(city.total_smiles) * Decimal("100") / Decimal(city.goal_smiles)
                ).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP),
            )
            if city.goal_progress_pct != pct:
                city.goal_progress_pct = pct
    if commit:
        await session.commit()


async def _claim_outbox_keys(session: AsyncSession, keys: list[str]) -> set[str]:
    if not keys:
        return set()
    dialect = session.get_bind().dialect.name
    rows = [{"outbox_key": key} for key in keys]
    if dialect == "postgresql":
        stmt = (
            pg_insert(ProcessedOutboxEvent)
            .values(rows)
            .on_conflict_do_nothing(index_elements=["outbox_key"])
            .returning(ProcessedOutboxEvent.outbox_key)
        )
        return set((await session.scalars(stmt)).all())
    if dialect == "sqlite":
        stmt = (
            sqlite_insert(ProcessedOutboxEvent)
            .values(rows)
            .on_conflict_do_nothing(index_elements=["outbox_key"])
            .returning(ProcessedOutboxEvent.outbox_key)
        )
        return set((await session.scalars(stmt)).all())
    existing = set(
        (
            await session.scalars(
                select(ProcessedOutboxEvent.outbox_key).where(
                    ProcessedOutboxEvent.outbox_key.in_(keys)
                )
            )
        ).all()
    )
    fresh = [k for k in keys if k not in existing]
    for k in fresh:
        session.add(ProcessedOutboxEvent(outbox_key=k))
    await session.flush()
    return set(fresh)


def _dedup_key(entry_id: str, fields: dict[str, str]) -> str:
    outbox_id = fields.get("outbox_id")
    if outbox_id:
        return f"{AGG_DEDUP_PREFIX}outbox:{outbox_id}"
    return f"{AGG_DEDUP_PREFIX}{entry_id}"


async def handle_batch(redis: Redis, entries: list[tuple[str, dict[str, str]]]) -> None:
    settings = get_worker_settings()
    ok_ids: list[str] = []
    pending_items: list[tuple[str, dict[str, str], str, str, int, dict]] = []
    retried: list[tuple[str, dict[str, str]]] = []
    dead: list[tuple[str, dict[str, str]]] = []
    dedup_keys: list[str] = []
    seen_keys: set[str] = set()

    for entry_id, fields in entries:
        topic = fields.get("topic", "")
        try:
            if topic in AGGREGATED_TOPICS:
                key = _dedup_key(entry_id, fields)
                if key in seen_keys or await redis.exists(key):
                    logger.info("Событие %s (topic=%s) уже учтено, пропуск", entry_id, topic)
                    ok_ids.append(entry_id)
                    continue
                payload = json.loads(fields.get("payload", "{}"))
                aggregate_id = int(fields.get("aggregate_id", "0"))
                seen_keys.add(key)
                pending_items.append((entry_id, fields, key, topic, aggregate_id, payload))
            else:
                ok_ids.append(entry_id)
        except Exception as exc:
            attempt = int(fields.get("attempt", "0"))
            if attempt + 1 < settings.WORKER_RETRY_MAX_ATTEMPTS:
                retried.append((entry_id, {**fields, "attempt": str(attempt + 1)}))
                logger.warning(
                    "Событие %s (topic=%s) уходит на повтор (attempt=%s): %s",
                    entry_id, topic, attempt + 1, exc,
                )
            else:
                dead.append((entry_id, fields))
                logger.warning(
                    "Событие %s (topic=%s) уходит в DLQ после %s попыток: %s",
                    entry_id, topic, settings.WORKER_RETRY_MAX_ATTEMPTS, exc,
                )

    if pending_items:
        try:
            async with SessionLocal() as session:
                claimed_keys = await _claim_outbox_keys(
                    session, [item[2] for item in pending_items]
                )
                deltas = empty_deltas()
                for _entry_id, _fields, key, topic, aggregate_id, payload in pending_items:
                    if key in claimed_keys:
                        accumulate(deltas, topic, aggregate_id, payload)
                if deltas["city_smiles"] or deltas["fund_charity"] or deltas["city_charity"]:
                    await apply_deltas(session, deltas, commit=False)
                    await refresh_goal_progress(
                        session, set(deltas["city_smiles"].keys()), commit=False
                    )
                await session.commit()
            for entry_id, _fields, key, _topic, _agg_id, _payload in pending_items:
                ok_ids.append(entry_id)
                dedup_keys.append(key)
        except Exception as exc:
            logger.warning("Ошибка применения батча к БД (%s записей): %s", len(pending_items), exc)
            dedup_keys.clear()
            for entry_id, fields, _key, _topic, _agg_id, _payload in pending_items:
                attempt = int(fields.get("attempt", "0"))
                if attempt + 1 < settings.WORKER_RETRY_MAX_ATTEMPTS:
                    retried.append((entry_id, {**fields, "attempt": str(attempt + 1)}))
                else:
                    dead.append((entry_id, fields))

    pipe = redis.pipeline(transaction=False)
    for key in dedup_keys:
        pipe.set(key, "1", ex=AGG_DEDUP_TTL_SECONDS)
    for entry_id, fields in retried:
        pipe.xadd(settings.WORKER_STREAM, fields, maxlen=settings.WORKER_STREAM_MAXLEN, approximate=True)
        pipe.xack(settings.WORKER_STREAM, settings.WORKER_GROUP, entry_id)
    for entry_id, fields in dead:
        pipe.xadd(
            settings.WORKER_DLQ_STREAM,
            {**fields, "error": "исчерпаны попытки обработки"},
            maxlen=settings.WORKER_STREAM_MAXLEN,
            approximate=True,
        )
        pipe.xack(settings.WORKER_STREAM, settings.WORKER_GROUP, entry_id)
    if ok_ids:
        pipe.xack(settings.WORKER_STREAM, settings.WORKER_GROUP, *ok_ids)
    await pipe.execute()

    if ok_ids:
        CONSUMER_PROCESSED.inc(len(ok_ids))
    if retried:
        CONSUMER_RETRIES.inc(len(retried))
    if dead:
        CONSUMER_DLQ.inc(len(dead))


async def evaluate_achievements_batch(redis: Redis, entries: list[tuple[str, dict[str, str]]]) -> None:
    settings = get_worker_settings()
    ok_ids: list[str] = []
    entries_by_user: dict[int, list[tuple[str, dict[str, str]]]] = defaultdict(list)
    retried: list[tuple[str, dict[str, str]]] = []
    dead: list[tuple[str, dict[str, str]]] = []

    for entry_id, fields in entries:
        if fields.get("topic") != "achievements_evaluate":
            ok_ids.append(entry_id)
            continue
        try:
            payload = json.loads(fields.get("payload", "{}"))
            user_id = int(payload.get("user_id", fields.get("aggregate_id", "0")))
            entries_by_user[user_id].append((entry_id, fields))
        except Exception as exc:
            attempt = int(fields.get("attempt", "0"))
            if attempt + 1 < settings.WORKER_RETRY_MAX_ATTEMPTS:
                retried.append((entry_id, {**fields, "attempt": str(attempt + 1)}))
            else:
                dead.append((entry_id, fields))
            logger.warning("achievements_evaluate %s не распознано: %s", entry_id, exc)

    unlocked_count = 0
    for user_id, user_entries in entries_by_user.items():
        try:
            async with SessionLocal() as session:
                stmt = select(User).where(User.id == user_id)
                if session.get_bind().dialect.name == "postgresql":
                    stmt = stmt.with_for_update()
                user = (await session.execute(stmt)).scalar_one_or_none()
                if user is None:
                    ok_ids.extend(entry_id for entry_id, _ in user_entries)
                    continue
                unlocked = await evaluate_achievements(session, user)
                await session.commit()
                if unlocked:
                    pipe = redis.pipeline(transaction=False)
                    for item in unlocked:
                        pipe.xadd(
                            settings.WORKER_ACHIEVEMENTS_STREAM,
                            {
                                "topic": "achievements.unlocked",
                                "aggregate_id": str(user_id),
                                "payload": json.dumps({
                                    "user_id": user_id,
                                    "code": item.code,
                                    "title": item.title,
                                    "luchiki_reward": item.luchiki_reward,
                                }),
                                "attempt": "0",
                            },
                            maxlen=settings.WORKER_STREAM_MAXLEN,
                            approximate=True,
                        )
                        unlocked_count += 1
                    await pipe.execute()
                ok_ids.extend(entry_id for entry_id, _ in user_entries)
        except Exception as exc:
            logger.warning("Не удалось обработать ачивки user_id=%s: %s", user_id, exc)
            for entry_id, fields in user_entries:
                attempt = int(fields.get("attempt", "0"))
                if attempt + 1 < settings.WORKER_RETRY_MAX_ATTEMPTS:
                    retried.append((entry_id, {**fields, "attempt": str(attempt + 1)}))
                else:
                    dead.append((entry_id, fields))

    pipe = redis.pipeline(transaction=False)
    if ok_ids:
        pipe.xack(settings.WORKER_ACHIEVEMENTS_STREAM, settings.WORKER_EVALUATORS_GROUP, *ok_ids)
    for entry_id, fields in retried:
        pipe.xadd(
            settings.WORKER_ACHIEVEMENTS_STREAM,
            fields,
            maxlen=settings.WORKER_STREAM_MAXLEN,
            approximate=True,
        )
        pipe.xack(settings.WORKER_ACHIEVEMENTS_STREAM, settings.WORKER_EVALUATORS_GROUP, entry_id)
    for entry_id, fields in dead:
        pipe.xadd(
            settings.WORKER_DLQ_STREAM,
            {**fields, "error": "achievements_evaluate: исчерпаны попытки обработки"},
            maxlen=settings.WORKER_STREAM_MAXLEN,
            approximate=True,
        )
        pipe.xack(settings.WORKER_ACHIEVEMENTS_STREAM, settings.WORKER_EVALUATORS_GROUP, entry_id)
    if ok_ids or retried or dead:
        await pipe.execute()

    if retried:
        CONSUMER_RETRIES.inc(len(retried))
    if dead:
        CONSUMER_DLQ.inc(len(dead))
    if unlocked_count:
        CONSUMER_PROCESSED.inc(unlocked_count)


async def notify_achievements_batch(redis: Redis, entries: list[tuple[str, dict[str, str]]]) -> None:
    settings = get_worker_settings()
    ok_ids: list[str] = []
    pipe = redis.pipeline(transaction=False)
    for entry_id, fields in entries:
        if fields.get("topic") != "achievements.unlocked":
            ok_ids.append(entry_id)
            continue
        try:
            payload = json.loads(fields.get("payload", "{}"))
            user_id = int(payload["user_id"])
            pipe.publish(
                f"events:user:{user_id}",
                json.dumps({
                    "event": "achievement_unlocked",
                    "event_id": str(uuid4()),
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                    "user_id": user_id,
                    "payload": {
                        "code": payload.get("code"),
                        "title": payload.get("title"),
                        "luchiki_reward": payload.get("luchiki_reward", 0),
                    },
                }),
            )
            ok_ids.append(entry_id)
        except Exception as exc:
            logger.warning("Не удалось отправить уведомление %s: %s", entry_id, exc)
            ok_ids.append(entry_id)
    await pipe.execute()
    if ok_ids:
        await redis.xack(settings.WORKER_ACHIEVEMENTS_STREAM, settings.WORKER_NOTIFIERS_GROUP, *ok_ids)


async def evaluators_loop(redis: Redis, shutdown_event: asyncio.Event) -> None:
    settings = get_worker_settings()
    await ensure_group(redis, settings.WORKER_ACHIEVEMENTS_STREAM, settings.WORKER_EVALUATORS_GROUP)
    logger.info("Evaluators запущены: %s", settings.WORKER_ACHIEVEMENTS_STREAM)
    while not shutdown_event.is_set():
        try:
            response = await redis.xreadgroup(
                settings.WORKER_EVALUATORS_GROUP,
                consumer_name(),
                {settings.WORKER_ACHIEVEMENTS_STREAM: ">"},
                count=settings.WORKER_BATCH_SIZE,
                block=settings.WORKER_BLOCK_MS,
            )
            if not response:
                continue
            entries = [
                (entry_id, dict(fields))
                for _, batch in response
                for entry_id, fields in batch
            ]
            await evaluate_achievements_batch(redis, entries)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("Ошибка evaluators-цикла: %s", exc)
            await relay.wait_or_shutdown(shutdown_event, settings.WORKER_BLOCK_MS / 1000)


async def notifiers_loop(redis: Redis, shutdown_event: asyncio.Event) -> None:
    settings = get_worker_settings()
    await ensure_group(redis, settings.WORKER_ACHIEVEMENTS_STREAM, settings.WORKER_NOTIFIERS_GROUP)
    logger.info("Notifiers запущены: %s", settings.WORKER_ACHIEVEMENTS_STREAM)
    while not shutdown_event.is_set():
        try:
            response = await redis.xreadgroup(
                settings.WORKER_NOTIFIERS_GROUP,
                consumer_name(),
                {settings.WORKER_ACHIEVEMENTS_STREAM: ">"},
                count=settings.WORKER_BATCH_SIZE,
                block=settings.WORKER_BLOCK_MS,
            )
            if not response:
                continue
            entries = [
                (entry_id, dict(fields))
                for _, batch in response
                for entry_id, fields in batch
            ]
            await notify_achievements_batch(redis, entries)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("Ошибка notifiers-цикла: %s", exc)
            await relay.wait_or_shutdown(shutdown_event, settings.WORKER_BLOCK_MS / 1000)


async def scheduler_loop(redis: Redis, shutdown_event: asyncio.Event) -> None:
    interval_seconds = 3600.0
    logger.info("Scheduler запущен: сверка и ретеншн раз в час, розыгрыш по понедельникам")
    while not shutdown_event.is_set():
        try:
            issues = await run_reconciliation()
            if issues:
                logger.warning("Сверка нашла %s расхождений: %s", len(issues), "; ".join(issues))
            else:
                logger.info("Сверка пройдена")
            removed = await cleanup_expired_idempotency()
            if removed:
                logger.info("Ретеншн idempotency_records: удалено %s", removed)
            async with SessionLocal() as session:
                draw_result = await run_weekly_draw_if_due(session)
                if draw_result is not None:
                    winner_id, prize_promo = draw_result
                    await redis.publish(
                        f"events:user:{winner_id}",
                        json.dumps({
                            "event": "raffle_won",
                            "event_id": str(uuid4()),
                            "timestamp": datetime.now(timezone.utc).isoformat(),
                            "user_id": winner_id,
                            "payload": {"promo_code": prize_promo},
                        }),
                    )
                    logger.info("Проведён еженедельный розыгрыш: промокод %s, победитель уведомлён", prize_promo)
        except Exception as exc:
            logger.warning("Ошибка scheduler-цикла: %s", exc)
        await relay.wait_or_shutdown(shutdown_event, interval_seconds)


async def _reclaim_stream_group(redis: Redis, stream: str, group: str, handler) -> int:
    settings = get_worker_settings()
    cursor = "0-0"
    claimed_total = 0
    while True:
        result = await redis.xautoclaim(
            stream,
            group,
            consumer_name(),
            min_idle_time=settings.WORKER_CLAIM_MIN_IDLE_MS,
            start_id=cursor,
            count=settings.WORKER_BATCH_SIZE,
        )
        next_cursor, entries = result[0], list(result[1])
        claimed = [(entry_id, dict(fields)) for entry_id, fields in entries]
        claimed_total += len(claimed)
        if claimed:
            logger.info("Reclaim (%s/%s): забрано зависших записей: %s", stream, group, len(claimed))
            await handler(redis, claimed)
        if next_cursor == "0-0" or not entries:
            break
        cursor = next_cursor
    return claimed_total


async def reclaim_stale(redis: Redis) -> int:
    settings = get_worker_settings()
    total = 0
    targets = (
        (settings.WORKER_STREAM, settings.WORKER_GROUP, handle_batch),
        (settings.WORKER_ACHIEVEMENTS_STREAM, settings.WORKER_EVALUATORS_GROUP, evaluate_achievements_batch),
        (settings.WORKER_ACHIEVEMENTS_STREAM, settings.WORKER_NOTIFIERS_GROUP, notify_achievements_batch),
    )
    for stream, group, handler in targets:
        try:
            total += await _reclaim_stream_group(redis, stream, group, handler)
        except Exception as exc:
            if "NOGROUP" not in str(exc):
                logger.warning("Ошибка reclaim (%s/%s): %s", stream, group, exc)
    return total


async def reclaim_loop(redis: Redis, shutdown_event: asyncio.Event) -> None:
    settings = get_worker_settings()
    while not shutdown_event.is_set():
        try:
            await reclaim_stale(redis)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("Ошибка reclaim-цикла: %s", exc)
        await relay.wait_or_shutdown(shutdown_event, settings.WORKER_CLAIM_INTERVAL_SECONDS)


async def pending_gauge_loop(redis: Redis, shutdown_event: asyncio.Event) -> None:
    settings = get_worker_settings()
    groups = (
        (settings.WORKER_STREAM, settings.WORKER_GROUP),
        (settings.WORKER_ACHIEVEMENTS_STREAM, settings.WORKER_EVALUATORS_GROUP),
        (settings.WORKER_ACHIEVEMENTS_STREAM, settings.WORKER_NOTIFIERS_GROUP),
    )
    while not shutdown_event.is_set():
        total_pending = 0
        for stream, group in groups:
            try:
                summary = await redis.xpending(stream, group)
                pending = summary["pending"] if isinstance(summary, dict) else summary.pending
                total_pending += int(pending)
            except Exception:
                continue
        STREAM_PENDING.set(total_pending)
        await relay.wait_or_shutdown(shutdown_event, settings.WORKER_CLAIM_INTERVAL_SECONDS)


async def consumer_loop(redis: Redis, shutdown_event: asyncio.Event) -> None:
    settings = get_worker_settings()
    await ensure_group(redis)
    logger.info(
        "Consumer запущен: группа=%s, consumer=%s, батч до %s",
        settings.WORKER_GROUP, consumer_name(), settings.WORKER_BATCH_SIZE,
    )
    reclaim_task = asyncio.create_task(reclaim_loop(redis, shutdown_event))
    pending_task = asyncio.create_task(pending_gauge_loop(redis, shutdown_event))

    try:
        while not shutdown_event.is_set():
            try:
                response = await redis.xreadgroup(
                    settings.WORKER_GROUP,
                    consumer_name(),
                    {settings.WORKER_STREAM: ">"},
                    count=settings.WORKER_BATCH_SIZE,
                    block=settings.WORKER_BLOCK_MS,
                )
                if not response:
                    continue
                entries = [
                    (entry_id, dict(fields))
                    for _, batch in response
                    for entry_id, fields in batch
                ]
                await handle_batch(redis, entries)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning("Ошибка consumer-цикла: %s", exc)
                await relay.wait_or_shutdown(shutdown_event, settings.WORKER_BLOCK_MS / 1000)
    finally:
        for task in (reclaim_task, pending_task):
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass
