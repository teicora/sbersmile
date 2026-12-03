from datetime import datetime, timezone
import logging

from fastapi import APIRouter, Response, status
from pydantic import BaseModel

from app.core.config import get_settings
from app.db.session import check_db_connection
from app.services.metrics import check_redis_connection

logger = logging.getLogger("sbersmile.health")
router = APIRouter(tags=["health"])


class HealthResponse(BaseModel):

    status: str
    service: str
    database: str
    database_error: str | None = None
    version: str
    environment: str
    timestamp: datetime


class ReadyResponse(BaseModel):

    status: str
    database: str
    redis: str
    redis_error: str | None = None


@router.get("/health", response_model=HealthResponse, summary="Проверка сервиса и БД")
async def health_check(response: Response) -> HealthResponse:
    settings = get_settings()
    db_ok, db_error = await check_db_connection()
    if not db_ok:
        logger.warning("Healthcheck: PostgreSQL недоступен: %s", db_error)
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    expose_details = settings.ENVIRONMENT == "development"
    return HealthResponse(
        status="ok" if db_ok else "degraded",
        service="sbersmile-api",
        database="connected" if db_ok else "disconnected",
        database_error=(db_error if (not db_ok and expose_details) else None),
        version=settings.VERSION,
        environment=settings.ENVIRONMENT,
        timestamp=datetime.now(timezone.utc),
    )


@router.get(
    "/health/ready",
    response_model=ReadyResponse,
    summary="Readiness: готов ли к трафику (Postgres и Redis)",
)
async def readiness_check(response: Response) -> ReadyResponse:
    settings = get_settings()
    db_ok, db_error = await check_db_connection()
    redis_ok, redis_error = await check_redis_connection(settings.REDIS_URL)
    ready = db_ok and redis_ok
    if not ready:
        logger.warning("Readinesscheck провален: db=%s (%s), redis=%s (%s)", db_ok, db_error, redis_ok, redis_error)
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    expose_details = settings.ENVIRONMENT == "development"
    return ReadyResponse(
        status="ready" if ready else "not_ready",
        database="connected" if db_ok else "disconnected",
        redis="connected" if redis_ok else "unavailable",
        redis_error=(redis_error if (not redis_ok and expose_details) else None),
    )
