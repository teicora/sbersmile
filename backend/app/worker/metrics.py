from prometheus_client import Counter, Gauge, start_http_server

from app.worker.config import get_worker_settings

RELAY_PUBLISHED = Counter(
    "sbersmile_worker_relay_published_total",
    "События, переданные из outbox в Redis Stream",
)

CONSUMER_PROCESSED = Counter(
    "sbersmile_worker_consumer_processed_total",
    "События, успешно применённые к агрегатам",
)

CONSUMER_RETRIES = Counter(
    "sbersmile_worker_consumer_retries_total",
    "События, отправленные на повторную обработку",
)

CONSUMER_DLQ = Counter(
    "sbersmile_worker_consumer_dlq_total",
    "События, отправленные в DLQ после исчерпания ретраев",
)

OUTBOX_BACKLOG = Gauge(
    "sbersmile_worker_outbox_backlog",
    "Записи event_outbox, не опубликованные в Redis Streams",
)

OUTBOX_KAFKA_BACKLOG = Gauge(
    "sbersmile_worker_outbox_kafka_backlog",
    "Записи event_outbox, не опубликованные в Kafka",
)

STREAM_PENDING = Gauge(
    "sbersmile_worker_stream_pending_entries",
    "Неподтверждённые записи в consumer group (PEL)",
)


def start_metrics_server() -> None:
    start_http_server(get_worker_settings().WORKER_METRICS_PORT)
