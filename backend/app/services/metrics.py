import logging
import os

from prometheus_client import CollectorRegistry, Counter, Gauge, make_asgi_app, multiprocess

logger = logging.getLogger("sbersmile.metrics")

SIMULATED_PAYMENTS = Counter(
    "sbersmile_payments_total",
    "Симулированные платежи по методу оплаты",
    ["method", "status"],
)

HTTP_REQUESTS = Counter(
    "http_requests_status_total",
    "HTTP-запросы по статус-классу",
    ["status"],
)

WS_CONNECTIONS = Gauge(
    "sbersmile_ws_connections",
    "Активные WebSocket-соединения (по пользователям)",
    multiprocess_mode="livesum",
)

WS_REDIS_MODE = Gauge(
    "sbersmile_ws_redis_mode",
    "Режим доставки WS-событий: 1 = Redis pub/sub, 0 = локальный",
    multiprocess_mode="max",
)


def build_metrics_app():
    if os.environ.get("PROMETHEUS_MULTIPROC_DIR"):
        registry = CollectorRegistry()
        multiprocess.MultiProcessCollector(registry)
        return make_asgi_app(registry=registry)
    return make_asgi_app()


async def check_redis_connection(redis_url: str) -> tuple[bool, str | None]:
    if not redis_url:
        return True, None
    try:
        from redis.asyncio import Redis

        redis = Redis.from_url(redis_url, decode_responses=True)
        try:
            await redis.ping()
        finally:
            await redis.aclose()
        return True, None
    except Exception as exc:
        return False, str(exc)
