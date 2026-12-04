from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.rate_limit import check_rate_limit_factory
from app.api.v1.users import ensure_smile_path_rewards
from app.core.security import user_id_from_token_or_path
from app.db.session import get_db
from app.models.reward import Reward, UserReward
from app.schemas.gamification import (
    RedeemRewardRequest,
    RedeemRewardResponse,
    RewardsListResponse,
    StreakRescueRequest,
    StreakRescueResponse,
)
from app.services.cache import cached_json_or
from app.services.gamification import (
    get_user_or_404,
    redeem_reward,
    rescue_streak,
    serialize_reward,
    serialize_user_reward,
)
from app.services.ws_manager import ws_manager

router = APIRouter(tags=["rewards-and-streak"])

async def _load_reward_catalog(db: AsyncSession) -> list[dict]:
    rewards = list(
        await db.scalars(
            select(Reward)
            .where(Reward.is_active.is_(True))
            .order_by(Reward.sort_order, Reward.id)
        )
    )
    return [serialize_reward(r).model_dump(mode="json") for r in rewards]

@router.get(
    "/rewards",
    response_model=RewardsListResponse,
    summary="Витрина «Лукошка» и баланс пользователя",
)
async def list_rewards(
    request: Request,
    user_id: int | None = Query(default=None, ge=1, le=2_147_483_647),
    db: AsyncSession = Depends(get_db),
) -> RewardsListResponse:
    catalog = await cached_json_or(
        "rewards:catalog",
        lambda: _load_reward_catalog(db),
        ttl_seconds=60,
    )

    luchiki_balance = None
    streak_freezes = None
    raffle_tickets = None
    redeemed_rewards = []

    if user_id is not None:
        user_id = await user_id_from_token_or_path(db, request, user_id)
        user = await get_user_or_404(db, user_id)
        await ensure_smile_path_rewards(db, user.id)
        luchiki_balance = user.luchiki_balance
        streak_freezes = user.streak_freezes
        raffle_tickets = user.raffle_tickets
        user_reward_rows = list(
            await db.scalars(
                select(UserReward)
                .where(UserReward.user_id == user.id)
                .order_by(desc(UserReward.redeemed_at), desc(UserReward.id))
                .limit(20)
            )
        )
        redeemed_rewards = [serialize_user_reward(row) for row in user_reward_rows]

    return RewardsListResponse(
        luchiki_balance=luchiki_balance,
        streak_freezes=streak_freezes,
        raffle_tickets=raffle_tickets,
        rewards=catalog,
        redeemed_rewards=redeemed_rewards,
    )

@router.post(
    "/rewards/redeem",
    response_model=RedeemRewardResponse,
    summary="Купить награду в «Лукошке» за Лучики",
    dependencies=[Depends(check_rate_limit_factory("redeem"))],
)
async def redeem_lukoshko_reward(
    request: Request,
    payload: RedeemRewardRequest,
    db: AsyncSession = Depends(get_db),
) -> RedeemRewardResponse:
    user_id = await user_id_from_token_or_path(db, request, payload.user_id)
    return await redeem_reward(db, user_id, payload.reward_id)

@router.post(
    "/streak/rescue",
    response_model=StreakRescueResponse,
    summary="Спасти стрик заморозкой или 30 Лучиками",
    dependencies=[Depends(check_rate_limit_factory("rescue"))],
)
async def rescue_user_streak(
    request: Request,
    payload: StreakRescueRequest,
    db: AsyncSession = Depends(get_db),
) -> StreakRescueResponse:
    user_id = await user_id_from_token_or_path(db, request, payload.user_id)
    return await rescue_streak(db, user_id, payload.action, ws_manager)
