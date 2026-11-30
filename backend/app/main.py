from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import datetime, timezone
import asyncio
import json
import logging

from alembic import command
from alembic.config import Config
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.api.v1.health import router as health_router
from app.api.v1.router import api_router
from app.core.config import get_settings
from app.db.seed import seed_database
from app.db.session import AsyncSessionLocal, check_db_connection, engine
from app.services.ws_manager import ws_manager

logger = logging.getLogger("sbersmile")
settings = get_settings()


def run_migrations() -> None:
    alembic_cfg = Config("alembic.ini")
    command.upgrade(alembic_cfg, "head")


@asynccontextmanager
async def _bootstrap_lock() -> AsyncIterator[None]:
    if engine.dialect.name != "postgresql":
        yield
        return
    session = AsyncSessionLocal()
    try:
        await session.execute(text("SELECT pg_advisory_lock(hashtext('sbersmile_bootstrap'))"))
        try:
            yield
        finally:
            await session.execute(text("SELECT pg_advisory_unlock(hashtext('sbersmile_bootstrap'))"))
    finally:
        await session.close()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        async with _bootstrap_lock():
            await asyncio.to_thread(run_migrations)
            if settings.SEED_DEMO_DATA:
                async with AsyncSessionLocal() as session:
                    await seed_database(session)
        db_ok, db_error = await check_db_connection()
        if db_ok:
            logger.info("PostgreSQL: миграции применены, демо-данные засеяны.")
        else:
            logger.warning("PostgreSQL недоступен при старте: %s", db_error)
    except Exception as exc:
        logger.warning("Инициализация БД при старте не выполнена: %s", exc)
    yield
    close_ws = getattr(ws_manager, "close", None)
    if close_ws is not None:
        await close_ws()
    await engine.dispose()

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="MVP API для трека Сбера «Оплата улыбкой» (HACK the ICE)",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
app.include_router(api_router, prefix=settings.API_V1_PREFIX)

@app.websocket("/ws/{user_id}")
async def websocket_endpoint(websocket: WebSocket, user_id: int) -> None:
    await ws_manager.connect(user_id, websocket)
    try:
        while True:
            raw_text = await websocket.receive_text()
            is_ping = raw_text.strip().lower() == "ping"
            if not is_ping:
                try:
                    data = json.loads(raw_text)
                    is_ping = isinstance(data, dict) and data.get("event") == "ping"
                except json.JSONDecodeError:
                    is_ping = False
            if is_ping:
                await websocket.send_json(
                    {
                        "event": "pong",
                        "timestamp": datetime.now(timezone.utc).isoformat(),
                        "user_id": user_id,
                    }
                )
    except WebSocketDisconnect:
        ws_manager.disconnect(user_id, websocket)

@app.get("/", tags=["system"])
async def root() -> dict[str, str]:
    return {
        "service": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "health": "/health",
        "docs": "/docs",
    }
