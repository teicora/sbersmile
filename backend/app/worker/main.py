import asyncio
import logging
import signal

from redis.asyncio import Redis

from app.worker import consumer, relay
from app.worker import relay_kafka
from app.worker.config import get_worker_settings
from app.worker.db import dispose
from app.worker.metrics import start_metrics_server

logger = logging.getLogger("sbersmile.worker")


async def run() -> None:
    settings = get_worker_settings()
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(name)s %(levelname)s %(message)s",
    )
    if not settings.REDIS_URL:
        raise SystemExit("REDIS_URL не задан: воркеру агрегации требуется Redis")

    start_metrics_server()
    shutdown_event = asyncio.Event()

    def request_shutdown(sig_name: str) -> None:
        logger.info("Получен %s: останавливаю воркер после текущего батча", sig_name)
        shutdown_event.set()

    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        try:
            loop.add_signal_handler(sig, request_shutdown, sig.name)
        except NotImplementedError:
            logger.warning(
                "%s: обработка сигнала через event loop недоступна на этой платформе "
                "(на Windows завершение по Ctrl+C штатное), graceful shutdown активен только на Linux",
                sig.name,
            )

    redis = Redis.from_url(settings.REDIS_URL, decode_responses=True)
    await redis.ping()
    logger.info("Воркер агрегации запущен (Redis: %s)", settings.REDIS_URL)

    from app.core.config import get_settings as get_app_settings

    app_settings = get_app_settings()
    kafka_enabled = bool(app_settings.KAFKA_BOOTSTRAP_SERVERS)
    if kafka_enabled:
        logger.info("Аналитический контур включён (Kafka: %s)", app_settings.KAFKA_BOOTSTRAP_SERVERS)
    else:
        logger.info("KAFKA_BOOTSTRAP_SERVERS не задан: аналитический контур отключён")

    tasks = [
        relay.relay_loop(redis, shutdown_event),
        consumer.consumer_loop(redis, shutdown_event),
        consumer.evaluators_loop(redis, shutdown_event),
        consumer.notifiers_loop(redis, shutdown_event),
        consumer.scheduler_loop(redis, shutdown_event),
    ]
    if kafka_enabled:
        tasks.append(relay_kafka.kafka_relay_loop(shutdown_event))

    try:
        await asyncio.gather(*tasks)
    finally:
        shutdown_event.set()
        await redis.aclose()
        await dispose()
        logger.info("Воркер остановлен")


if __name__ == "__main__":
    asyncio.run(run())
