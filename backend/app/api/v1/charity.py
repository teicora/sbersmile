from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Path, Request, status
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.constants import CASHBACK_RATE_PCT
from app.core.security import user_id_from_token_or_path
from app.db.session import get_db
from app.models.charity import CharityFund
from app.models.city import CityStat
from app.schemas.charity import (
    CharityFundOut,
    CharityOverviewResponse,
    CityStatOut,
    SelectFundRequest,
)
from app.services.gamification import _ensure_monthly_period, get_user_or_404

router = APIRouter(tags=["charity"])

MAX_PG_INT32 = 2_147_483_647

@router.get(
    "/charity/overview/{user_id}",
    response_model=CharityOverviewResponse,
    summary="Фонды, личный вклад и таблица «Битвы городов»",
)
async def get_charity_overview(
    request: Request,
    user_id: int = Path(..., ge=1, le=MAX_PG_INT32),
    db: AsyncSession = Depends(get_db),
) -> CharityOverviewResponse:
    user_id = await user_id_from_token_or_path(db, request, user_id)
    user = await get_user_or_404(db, user_id)
    _ensure_monthly_period(user, datetime.now(timezone.utc))

    fund_rows = list(
        await db.scalars(
            select(CharityFund)
            .where(CharityFund.is_active.is_(True))
            .order_by(CharityFund.id)
        )
    )
    funds = [
        CharityFundOut(
            id=f.id,
            slug=f.slug,
            name=f.name,
            category=f.category,
            description=f.description,
            icon_emoji=f.icon_emoji,
            accent_color=f.accent_color,
            total_collected_rub=float(f.total_collected_rub),
            goal_rub=float(f.goal_rub),
            progress_pct=round(
                min(100.0, float(f.total_collected_rub / f.goal_rub * 100))
                if f.goal_rub > 0
                else 0.0,
                1,
            ),
            supporters_count=f.supporters_count,
            is_selected=(f.id == user.selected_fund_id),
        )
        for f in fund_rows
    ]

    city_rows = list(
        await db.scalars(
            select(CityStat).order_by(desc(CityStat.smiles_per_1000), CityStat.id)
        )
    )
    cities: list[CityStatOut] = []
    user_city_out: CityStatOut | None = None

    for idx, city in enumerate(city_rows, start=1):
        is_user = city.code == user.city_code
        item = CityStatOut(
            rank=idx,
            code=city.code,
            name=city.name,
            region_badge=city.region_badge,
            total_smiles=city.total_smiles,
            smiles_per_1000=float(city.smiles_per_1000),
            total_charity_rub=float(city.total_charity_rub),
            active_users_count=city.active_users_count,
            goal_title=city.goal_title,
            goal_progress_pct=float(city.goal_progress_pct),
            goal_smiles=city.goal_smiles,
            is_user_city=is_user,
        )
        cities.append(item)
        if is_user:
            user_city_out = item

    if user_city_out is None:
        if not cities:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Справочник городов не инициализирован",
            )
        user_city_out = cities[0]

    return CharityOverviewResponse(
        charity_rounding_enabled=user.charity_cashback_percent > 0,
        charity_cashback_percent=int(user.charity_cashback_percent),
        cashback_rate_pct=int(CASHBACK_RATE_PCT),
        charity_monthly_spent=float(user.charity_monthly_spent),
        charity_monthly_limit=float(user.charity_monthly_limit),
        total_charity_contributed=float(user.total_charity_contributed),
        selected_fund_id=user.selected_fund_id,
        funds=funds,
        user_city=user_city_out,
        cities=cities,
    )

@router.post(
    "/charity/funds/{fund_id}/select",
    response_model=CharityFundOut,
    summary="Выбрать фонд «СберВместе» для добрых округлений",
)
async def select_charity_fund(
    request: Request,
    payload: SelectFundRequest,
    fund_id: int = Path(..., ge=1, le=MAX_PG_INT32),
    db: AsyncSession = Depends(get_db),
) -> CharityFundOut:
    user_id = await user_id_from_token_or_path(db, request, payload.user_id)
    user = await get_user_or_404(db, user_id)
    fund = await db.get(CharityFund, fund_id)
    if fund is None or not fund.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Фонд не найден",
        )
    user.selected_fund_id = fund.id
    await db.commit()
    await db.refresh(fund)

    return CharityFundOut(
        id=fund.id,
        slug=fund.slug,
        name=fund.name,
        category=fund.category,
        description=fund.description,
        icon_emoji=fund.icon_emoji,
        accent_color=fund.accent_color,
        total_collected_rub=float(fund.total_collected_rub),
        goal_rub=float(fund.goal_rub),
        progress_pct=round(
            min(100.0, float(fund.total_collected_rub / fund.goal_rub * 100))
            if fund.goal_rub > 0
            else 0.0,
            1,
        ),
        supporters_count=fund.supporters_count,
        is_selected=True,
    )
