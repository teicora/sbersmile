import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///:memory:"
os.environ["REDIS_URL"] = ""
os.environ["KAFKA_BOOTSTRAP_SERVERS"] = ""
os.environ["KEYCLOAK_URL"] = ""
os.environ["JWT_SECRET"] = "test-jwt-secret-key"
os.environ["ENVIRONMENT"] = "production"
os.environ["SEED_DEMO_DATA"] = "true"
os.environ["AGGREGATION_MODE"] = "worker"
os.environ["VAPID_PUBLIC_KEY"] = "test-vapid-public"
os.environ["VAPID_PRIVATE_KEY"] = "test-vapid-private"

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.core.config import get_settings
from app.core.security import create_dev_token
from app.db.base import Base
from app.db.session import get_db
import app.models
from app.main import app
from app.services import security_store as security_store_module
from scripts.seed import seed_database


@pytest.fixture
async def db_session():
    get_settings.cache_clear()
    engine = create_async_engine(
        "sqlite+aiosqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(
        bind=engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )
    async with session_factory() as session:
        await seed_database(session, demo_data=True)

    yield session_factory

    await engine.dispose()


@pytest.fixture
async def client(db_session):
    security_store_module._store = security_store_module.LocalSecurityStore()

    async def override_get_db():
        async with db_session() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as async_client:
        yield async_client
    app.dependency_overrides.clear()


def user_headers(user_id: int = 1, extra_claims: dict | None = None) -> dict[str, str]:
    token = create_dev_token(user_id, extra_claims=extra_claims)
    return {"Authorization": f"Bearer {token}"}


def operator_headers(*, via_role: bool = False) -> dict[str, str]:
    if via_role:
        claims = {
            "sub": "0",
            "app_user_id": "0",
            "preferred_username": "staff-member",
            "azp": "terminal-emulator",
            "realm_access": {"roles": ["operator"]},
        }
    else:
        claims = {
            "sub": "0",
            "app_user_id": "0",
            "preferred_username": "operator",
            "azp": "terminal-emulator",
        }
    token = create_dev_token(0, extra_claims=claims)
    return {"Authorization": f"Bearer {token}"}
