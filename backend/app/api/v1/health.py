from datetime import datetime, timezone
from fastapi import APIRouter
from pydantic import BaseModel

from app.core.config import get_settings
from app.db.session import check_db_connection

router = APIRouter(tags=["health"])
settings = get_settings()

class HealthResponse(BaseModel):

    status: str
    service: str
    database: str
    database_error: str | None = None
    version: str
    environment: str
    timestamp: datetime

@router.get("/health", response_model=HealthResponse, summary="Проверка сервиса и БД")
async def health_check() -> HealthResponse:
    db_ok, db_error = await check_db_connection()
    return HealthResponse(
        status="ok" if db_ok else "degraded",
        service="sbersmile-api",
        database="connected" if db_ok else "disconnected",
        database_error=None if db_ok else db_error,
        version=settings.VERSION,
        environment=settings.ENVIRONMENT,
        timestamp=datetime.now(timezone.utc),
    )
