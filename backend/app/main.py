from contextlib import asynccontextmanager
from datetime import datetime, timezone
import json
import logging
import re

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.health import router as health_router
from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.logging import configure_logging, new_request_id, request_id_var
from app.db.session import check_db_connection, engine
from app.services.cache import close_cache_redis
from app.services.metrics import HTTP_REQUESTS, build_metrics_app
from app.services.security_store import close_security_store, get_security_store
from app.services.ws_manager import ws_manager

configure_logging()
logger = logging.getLogger("sbersmile")
settings = get_settings()

_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")


def _safe_request_id(raw: str | None) -> str:
    if raw and _REQUEST_ID_RE.match(raw):
        return raw
    return new_request_id()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    db_ok, db_error = await check_db_connection()
    if db_ok:
        logger.info("PostgreSQL доступен.")
    else:
        logger.warning("PostgreSQL недоступен при старте: %s", db_error)
    await ws_manager.start()
    yield
    close_ws = getattr(ws_manager, "close", None)
    if close_ws is not None:
        await close_ws()
    await close_cache_redis()
    await close_security_store()
    from app.services.kafka_producer import close_kafka_producer

    await close_kafka_producer()
    await engine.dispose()


_docs_enabled = settings.ENVIRONMENT == "development"

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="MVP API для трека Сбера «Оплата улыбкой» (HACK the ICE)",
    docs_url="/docs" if _docs_enabled else None,
    redoc_url="/redoc" if _docs_enabled else None,
    openapi_url="/openapi.json" if _docs_enabled else None,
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

app.mount("/metrics", build_metrics_app())


@app.middleware("http")
async def request_id_middleware(request, call_next):
    request_id = _safe_request_id(request.headers.get("X-Request-ID"))
    token = request_id_var.set(request_id)
    try:
        response = await call_next(request)
        HTTP_REQUESTS.labels(status=str(response.status_code)[0] + "xx").inc()
        response.headers["X-Request-ID"] = request_id
        return response
    except Exception:
        HTTP_REQUESTS.labels(status="5xx").inc()
        raise
    finally:
        request_id_var.reset(token)


@app.websocket("/ws/{user_id}")
async def websocket_endpoint(websocket: WebSocket, user_id: int, ticket: str | None = None) -> None:
    if not ticket:
        await websocket.accept()
        await websocket.close(code=4401)
        return
    store = await get_security_store()
    ticket_user_id = await store.pop_ticket(ticket)
    if ticket_user_id is None:
        await websocket.accept()
        await websocket.close(code=4401)
        return
    user_id = ticket_user_id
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
        pass
    finally:
        ws_manager.disconnect(user_id, websocket)


@app.get("/", tags=["system"])
async def root() -> dict[str, str]:
    payload = {
        "service": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "health": "/health",
    }
    if _docs_enabled:
        payload["docs"] = "/docs"
    return payload
