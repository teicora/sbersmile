from fastapi import APIRouter, Depends, Path, Request
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import user_id_from_token_or_path
from app.db.session import get_db
from app.models.city import CityStat
from app.models.story import Story
from app.models.transaction import Transaction
from app.schemas.charity import ActiveChallengeOut, DashboardResponse, StoryOut
from app.services.gamification import (
    build_user_summary,
    get_user_achievements,
    get_user_or_404,
    serialize_transaction,
)

router = APIRouter(tags=["dashboard"])

@router.get(
    "/dashboard/{user_id}",
    response_model=DashboardResponse,
    summary="Данные для главного экрана",
)
async def get_dashboard(
    request: Request,
    user_id: int = Path(..., ge=1, le=2_147_483_647),
    db: AsyncSession = Depends(get_db),
) -> DashboardResponse:
    user_id = await user_id_from_token_or_path(db, request, user_id)
    user = await get_user_or_404(db, user_id)
    user_summary = await build_user_summary(db, user)

    stories_rows = list(
        await db.scalars(select(Story).order_by(Story.sort_order, Story.id))
    )
    stories_out = [
        StoryOut(
            id=story.id,
            title=story.title,
            subtitle=story.subtitle,
            badge_text=story.badge_text,
            body_text=story.body_text,
            impact_metric=story.impact_metric,
            total_raised_rub=float(story.total_raised_rub),
            total_smiles=story.total_smiles,
            personal_contribution_rub=float(
                story.base_personal_rub
                + (
                    user.total_charity_contributed
                    if story.fund_id and story.fund_id == user.selected_fund_id
                    else 0
                )
            ),
            gradient_theme=story.gradient_theme,
            cover_emoji=story.cover_emoji,
            is_closed_campaign=story.is_closed_campaign,
            published_at=story.published_at,
        )
        for story in stories_rows
    ]

    cities = list(
        await db.scalars(select(CityStat).order_by(desc(CityStat.smiles_per_1000), CityStat.id))
    )
    city_rank = 1
    user_city = None
    for idx, city in enumerate(cities, start=1):
        if city.code == user.city_code:
            city_rank = idx
            user_city = city
            break
    if user_city is None and cities:
        user_city = cities[0]

    achievements = await get_user_achievements(db, user.id)
    next_badge = next((a for a in achievements if not a.unlocked), None)

    active_challenge = ActiveChallengeOut(
        city_name=user_city.name if user_city else user.city_code,
        city_rank=city_rank,
        city_goal_title=user_city.goal_title if user_city else "Доброе дело",
        city_goal_progress_pct=float(user_city.goal_progress_pct) if user_city else 0.0,
        city_smiles_per_1000=float(user_city.smiles_per_1000) if user_city else 0.0,
        next_badge_title=next_badge.title if next_badge else None,
        next_badge_progress=next_badge.progress_value if next_badge else 0,
        next_badge_target=next_badge.target_value if next_badge else 1,
    )

    recent_rows = list(
        await db.scalars(
            select(Transaction)
            .where(Transaction.user_id == user.id)
            .order_by(desc(Transaction.created_at), desc(Transaction.id))
            .limit(5)
        )
    )

    return DashboardResponse(
        user=user_summary,
        stories=stories_out,
        active_challenge=active_challenge,
        recent_transactions=[serialize_transaction(tx) for tx in recent_rows],
    )
