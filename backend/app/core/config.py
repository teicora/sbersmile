from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.core.vapid import load_vapid_keys_file

class Settings(BaseSettings):

    PROJECT_NAME: str = "SberSmile API"
    VERSION: str = "0.3.0"
    ENVIRONMENT: str = "production"
    API_V1_PREFIX: str = "/api/v1"
    REDIS_URL: str = ""
    KAFKA_BOOTSTRAP_SERVERS: str = ""
    CLICKHOUSE_HOST: str = ""
    CLICKHOUSE_USER: str = "sbersmile"
    CLICKHOUSE_PASSWORD: str = ""
    ANALYTICS_TOPIC: str = "analytics.events.v1"
    PAYMENTS_TOPIC: str = "payments.processed.v1"
    ANALYTICS_EVENTS_ENABLED: bool = True
    AGGREGATION_MODE: str = "worker"
    SEED_DEMO_DATA: bool = True
    JWT_SECRET: str = ""
    KEYCLOAK_URL: str = ""
    KEYCLOAK_REALM: str = "sbersmile"
    KEYCLOAK_ISSUER: str = ""
    KEYCLOAK_ADMIN_USERNAME: str = "admin"
    KEYCLOAK_ADMIN_PASSWORD: str = ""
    OPERATOR_USERNAME: str = "operator"
    VAPID_PUBLIC_KEY: str = ""
    VAPID_PRIVATE_KEY: str = ""
    VAPID_KEYS_FILE: str = ""
    VAPID_SUBJECT: str = "mailto:hello@sbersmile.demo"
    EBS_VERIFICATION_SECONDS: int = 5
    ACCESS_TOKEN_TTL_MINUTES: int = 15
    WS_TICKET_TTL_SECONDS: int = 30
    DATABASE_URL: str = "postgresql+asyncpg://sbersmile@postgres:5432/sbersmile"
    CORS_ORIGINS: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:5174,http://127.0.0.1:5174,"
        "http://localhost:4173,http://127.0.0.1:4173"
    )

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    def model_post_init(self, __context: object) -> None:
        self.VAPID_PUBLIC_KEY = self.VAPID_PUBLIC_KEY.strip()
        self.VAPID_PRIVATE_KEY = self.VAPID_PRIVATE_KEY.strip()
        if (not self.VAPID_PUBLIC_KEY or not self.VAPID_PRIVATE_KEY) and self.VAPID_KEYS_FILE:
            keys = load_vapid_keys_file(self.VAPID_KEYS_FILE)
            if keys is not None:
                self.VAPID_PUBLIC_KEY, self.VAPID_PRIVATE_KEY = keys

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

@lru_cache
def get_settings() -> Settings:
    return Settings()
