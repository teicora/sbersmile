from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.rate_limit import check_ip_or_user_rate_limit_factory
from app.core.constants import GUIDE_CONTENT
from app.db.session import get_db
from app.models.city import CityStat
from app.models.terminal import Terminal
from app.schemas.terminal import GuideResponse, TerminalOut
from app.services.cache import cached_json_or

router = APIRouter(tags=["terminals-and-guide"])

async def _load_terminals(
    db: AsyncSession, category: str | None, city_code: str | None
) -> list[dict]:
    stmt = select(Terminal).where(Terminal.is_active.is_(True))
    if category:
        stmt = stmt.where(Terminal.category == category)
    if city_code:
        stmt = stmt.where(Terminal.city_code == city_code)
    stmt = stmt.order_by(Terminal.id)

    rows = list(await db.scalars(stmt))
    return [
        {
            "id": t.id,
            "name": t.name,
            "category": t.category,
            "address": t.address,
            "city_code": t.city_code,
            "lat": t.lat,
            "lng": t.lng,
            "bonus_luchiki": t.bonus_luchiki,
            "promo_text": t.promo_text,
        }
        for t in rows
    ]

@router.get(
    "/terminals",
    response_model=list[TerminalOut],
    summary="Точки с биотерминалами «Оплаты улыбкой»",
    dependencies=[Depends(check_ip_or_user_rate_limit_factory("terminals"))],
)
async def list_terminals(
    category: Literal["coffee", "grocery", "cafe", "pharmacy"] | None = Query(
        default=None,
        description="Фильтр по категории: coffee | grocery | cafe | pharmacy",
    ),
    city_code: str | None = Query(default=None, pattern=r"^[a-z0-9_-]{2,32}$"),
    db: AsyncSession = Depends(get_db),
) -> list[TerminalOut]:
    if city_code is not None:
        known_city = await db.scalar(select(CityStat.id).where(CityStat.code == city_code))
        if known_city is None:
            return []
    cache_key = f"terminals:{category or 'all'}:{city_code or 'all'}"
    data = await cached_json_or(
        cache_key,
        lambda: _load_terminals(db, category, city_code),
        ttl_seconds=60,
    )
    return [TerminalOut.model_validate(item) for item in data]

@router.get(
    "/guide",
    response_model=GuideResponse,
    summary="Гайд подключения биометрии (Госуслуги + СБОЛ) и FAQ",
)
async def get_connection_guide() -> GuideResponse:
    return GuideResponse(**GUIDE_CONTENT)
