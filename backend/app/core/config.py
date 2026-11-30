from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):

    PROJECT_NAME: str = "SberSmile API"
    VERSION: str = "0.3.0"
    ENVIRONMENT: str = "development"
    API_V1_PREFIX: str = "/api/v1"
    SEED_DEMO_DATA: bool = True
    REDIS_URL: str = ""
    DATABASE_URL: str = (
        "postgresql+asyncpg://sbersmile:sbersmile_secret@postgres:5432/sbersmile"
    )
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

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

@lru_cache
def get_settings() -> Settings:
    return Settings()
