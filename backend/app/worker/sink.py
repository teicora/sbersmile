import asyncio
import json
import logging
import signal
import threading
from datetime import datetime, timezone

from aiokafka import AIOKafkaConsumer

from app.core.config import get_settings
from app.worker.relay import wait_or_shutdown

logger = logging.getLogger("sbersmile.worker.sink")

BATCH_SIZE = 500
PAYMENT_FACT_TOPICS = {"payment_processed"}

_ch_lock = threading.Lock()
_ch_client = None


def _normalize_datetime(value: object) -> datetime:
    if isinstance(value, datetime):
        moment = value
    else:
        text = str(value or "").strip()
        moment = datetime.now(timezone.utc)
        if text:
            try:
                moment = datetime.fromisoformat(text.replace("Z", "+00:00"))
            except ValueError:
                moment = datetime.now(timezone.utc)
    if moment.tzinfo is None:
        return moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(timezone.utc)


def _get_clickhouse_client():
    global _ch_client
    with _ch_lock:
        if _ch_client is None:
            import clickhouse_connect

            settings = get_settings()
            _ch_client = clickhouse_connect.get_client(
                host=settings.CLICKHOUSE_HOST,
                port=8123,
                username=settings.CLICKHOUSE_USER,
                password=settings.CLICKHOUSE_PASSWORD,
                database="analytics",
            )
        return _ch_client


def _reset_clickhouse_client() -> None:
    global _ch_client
    with _ch_lock:
        if _ch_client is not None:
            try:
                _ch_client.close()
            except Exception:
                pass
            _ch_client = None


def _clickhouse_insert(table: str, rows: list[dict]) -> None:
    if table == "analytics_payments":
        columns = [
            "event_id",
            "user_id",
            "method",
            "amount",
            "luchiki_earned",
            "charity_rub",
            "occurred_at",
        ]
        target = "analytics.payments"
    else:
        columns = [
            "event_id",
            "session_id",
            "type",
            "page",
            "user_id",
            "payload",
            "occurred_at",
        ]
        target = "analytics.events"
    client = _get_clickhouse_client()
    try:
        client.insert(
            target,
            [[row[column] for column in columns] for row in rows],
            column_names=columns,
        )
    except Exception:
        _reset_clickhouse_client()
        raise


def _payment_row(message: dict) -> dict | None:
    if message.get("topic") not in PAYMENT_FACT_TOPICS:
        return None
    payload = message.get("payload", {})
    if "user_id" not in payload:
        logger.warning("Sink: платёжное событие без user_id пропущено: %s", message.get("event_id"))
        return None
    return {
        "event_id": message.get("event_id"),
        "user_id": int(payload["user_id"]),
        "method": payload.get("method", ""),
        "amount": float(payload.get("amount", 0)),
        "luchiki_earned": int(payload.get("luchiki_earned", 0)),
        "charity_rub": float(payload.get("charity_rub", 0)),
        "occurred_at": _normalize_datetime(message.get("occurred_at")),
    }


def _event_row(message: dict) -> dict:
    return {
        "event_id": message.get("event_id"),
        "session_id": message.get("session_id", ""),
        "type": message.get("type", ""),
        "page": message.get("page"),
        "user_id": message.get("user_id"),
        "payload": json.dumps(message.get("payload", {}), ensure_ascii=False),
        "occurred_at": _normalize_datetime(message.get("occurred_at")),
    }


def _decode_message_value(raw: object) -> dict | None:
    if isinstance(raw, dict):
        return raw
    if not isinstance(raw, (bytes, bytearray, str)):
        return None
    try:
        text = raw.decode("utf-8") if isinstance(raw, (bytes, bytearray)) else raw
        parsed = json.loads(text)
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        logger.warning("Sink: битое JSON-сообщение пропущено: %s", exc)
        return None
    return parsed if isinstance(parsed, dict) else None


async def process_batch(consumer, result: dict, payments_topic: str) -> bool:
    payments_rows: list[dict] = []
    event_rows: list[dict] = []
    rewind_offsets: list[tuple[object, int]] = []

    for tp, messages in result.items():
        if not messages:
            continue
        rewind_offsets.append((tp, messages[0].offset))
        for message in messages:
            value = _decode_message_value(message.value)
            if value is None:
                continue
            if message.topic == payments_topic:
                row = _payment_row(value)
                if row is not None:
                    payments_rows.append(row)
            else:
                event_rows.append(_event_row(value))

    try:
        if payments_rows:
            await asyncio.to_thread(_clickhouse_insert, "analytics_payments", payments_rows)
        if event_rows:
            await asyncio.to_thread(_clickhouse_insert, "analytics_events", event_rows)
        await consumer.commit()
        logger.info("Sink: записано платежей=%s, событий=%s", len(payments_rows), len(event_rows))
        return True
    except Exception as exc:
        logger.warning("Sink: ошибка записи в ClickHouse, откат офсетов для повтора: %s", exc)
        for tp, offset in rewind_offsets:
            consumer.seek(tp, offset)
        return False


async def sink_loop(shutdown_event: asyncio.Event) -> None:
    settings = get_settings()
    consumer = AIOKafkaConsumer(
        settings.PAYMENTS_TOPIC,
        settings.ANALYTICS_TOPIC,
        bootstrap_servers=settings.KAFKA_BOOTSTRAP_SERVERS,
        group_id="analytics-sink",
        enable_auto_commit=False,
        auto_offset_reset="earliest",
    )
    while True:
        try:
            await consumer.start()
            break
        except Exception as exc:
            logger.warning("Sink: Kafka недоступна (%s), повтор через 5 с", exc)
            await wait_or_shutdown(shutdown_event, 5.0)
            if shutdown_event.is_set():
                return

    logger.info("Analytics-sink запущен: %s", settings.KAFKA_BOOTSTRAP_SERVERS)
    try:
        while not shutdown_event.is_set():
            result = await consumer.getmany(timeout_ms=5000, max_records=BATCH_SIZE)
            if not result:
                continue
            ok = await process_batch(consumer, result, settings.PAYMENTS_TOPIC)
            if not ok:
                await wait_or_shutdown(shutdown_event, 5.0)
    finally:
        await consumer.stop()
        _reset_clickhouse_client()


async def run_sink() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
    settings = get_settings()
    if not settings.KAFKA_BOOTSTRAP_SERVERS:
        raise SystemExit("KAFKA_BOOTSTRAP_SERVERS не задан: sink'у требуется Kafka")
    if not settings.CLICKHOUSE_HOST:
        raise SystemExit("CLICKHOUSE_HOST не задан: sink'у требуется ClickHouse")
    shutdown_event = asyncio.Event()

    def request_shutdown(sig_name: str) -> None:
        logger.info("Sink получил %s: завершаю после текущего батча", sig_name)
        shutdown_event.set()

    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        try:
            loop.add_signal_handler(sig, request_shutdown, sig.name)
        except NotImplementedError:
            pass

    try:
        await sink_loop(shutdown_event)
    except KeyboardInterrupt:
        shutdown_event.set()


if __name__ == "__main__":
    asyncio.run(run_sink())
