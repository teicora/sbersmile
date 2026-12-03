from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class WorkerSettings(BaseSettings):

    REDIS_URL: str = ""
    DATABASE_URL: str = "postgresql+asyncpg://sbersmile@postgres:5432/sbersmile"

    WORKER_STREAM: str = "sbersmile:payments"
    WORKER_ACHIEVEMENTS_STREAM: str = "sbersmile:achievements"
    WORKER_DLQ_STREAM: str = "sbersmile:payments:dlq"
    WORKER_GROUP: str = "aggregators"
    WORKER_EVALUATORS_GROUP: str = "evaluators"
    WORKER_NOTIFIERS_GROUP: str = "notifiers"
    WORKER_STREAM_MAXLEN: int = 100000
    WORKER_BATCH_SIZE: int = 200
    WORKER_BLOCK_MS: int = 5000
    WORKER_RETRY_MAX_ATTEMPTS: int = 3
    WORKER_CLAIM_MIN_IDLE_MS: int = 60000
    WORKER_CLAIM_INTERVAL_SECONDS: float = 30.0
    WORKER_METRICS_PORT: int = 8001
    OUTBOX_BATCH_SIZE: int = 200
    OUTBOX_RETENTION_HOURS: int = 24
    OUTBOX_POLL_INTERVAL_SECONDS: float = 1.0

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache
def get_worker_settings() -> WorkerSettings:
    return WorkerSettings()
