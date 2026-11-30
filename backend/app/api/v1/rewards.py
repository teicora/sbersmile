from fastapi import APIRouter, Depends, Query
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.models.reward import Reward, UserReward
from app.schemas.gamification import (
    RedeemRewardRequest,
    RedeemRewardResponse,
    RewardsListResponse,
    StreakRescueRequest,
    StreakRescueResponse,
)
from app.services.gamification import (
    get_user_or_404,
    redeem_reward,
    rescue_streak,
    serialize_reward,
    serialize_user_reward,
)
from app.services.ws_manager import ws_manager

router = APIRouter(tags=["rewards-and-streak"])

@router.get(
    "/rewards",
    response_model=RewardsListResponse,
    summary="Витрина «Лукошка» и баланс пользователя",
)
async def list_rewards(
    user_id: int | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> RewardsListResponse:
    rewards = list(
        await db.scalars(
            select(Reward)
            .where(Reward.is_active.is_(True))
            .order_by(Reward.sort_order, Reward.id)
        )
    )

    luchiki_balance = None
    streak_freezes = None
    raffle_tickets = None
    redeemed_rewards = []

    if user_id is not None:
        user = await get_user_or_404(db, user_id)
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
        rewards=[serialize_reward(r) for r in rewards],
        redeemed_rewards=redeemed_rewards,
    )

@router.post(
    "/rewards/redeem",
    response_model=RedeemRewardResponse,
    summary="Купить награду в «Лукошке» за Лучики",
)
async def redeem_lukoshko_reward(
    payload: RedeemRewardRequest,
    db: AsyncSession = Depends(get_db),
) -> RedeemRewardResponse:
    return await redeem_reward(db, payload.user_id, payload.reward_id)

@router.post(
    "/streak/rescue",
    response_model=StreakRescueResponse,
    summary="Спасти стрик заморозкой или 30 Лучиками",
)
async def rescue_user_streak(
    payload: StreakRescueRequest,
    db: AsyncSession = Depends(get_db),
) -> StreakRescueResponse:
    return await rescue_streak(db, payload.user_id, payload.action, ws_manager)
