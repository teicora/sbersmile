from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.constants import GUIDE_CONTENT
from app.db.session import get_db
from app.models.terminal import Terminal
from app.schemas.terminal import GuideResponse, TerminalOut

router = APIRouter(tags=["terminals-and-guide"])

@router.get(
    "/terminals",
    response_model=list[TerminalOut],
    summary="Точки с биотерминалами «Оплаты улыбкой»",
)
async def list_terminals(
    category: str | None = Query(
        default=None,
        description="Фильтр по категории: coffee | grocery | cafe | pharmacy",
    ),
    city_code: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> list[TerminalOut]:
    stmt = select(Terminal).where(Terminal.is_active.is_(True))
    if category:
        stmt = stmt.where(Terminal.category == category)
    if city_code:
        stmt = stmt.where(Terminal.city_code == city_code)
    stmt = stmt.order_by(Terminal.id)

    rows = list(await db.scalars(stmt))
    return [
        TerminalOut(
            id=t.id,
            name=t.name,
            category=t.category,
            address=t.address,
            city_code=t.city_code,
            lat=t.lat,
            lng=t.lng,
            bonus_luchiki=t.bonus_luchiki,
            promo_text=t.promo_text,
        )
        for t in rows
    ]

@router.get(
    "/guide",
    response_model=GuideResponse,
    summary="Гайд подключения биометрии (Госуслуги + СБОЛ) и FAQ",
)
async def get_connection_guide() -> GuideResponse:
    return GuideResponse(**GUIDE_CONTENT)
