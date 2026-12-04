from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field

from app.schemas.transaction import TransactionOut
from app.schemas.money import Rub
from app.schemas.user import AchievementOut, UserSummaryOut

class RewardOut(BaseModel):

    id: int
    code: str
    title: str
    subtitle: str
    partner_name: str
    reward_type: str
    cost_luchiki: int
    charity_amount_rub: Rub
    badge_text: str | None = None
    icon_name: str

class UserRewardOut(BaseModel):

    id: int
    reward_id: int | None = None
    title: str
    reward_type: str
    cost_luchiki: int
    promo_code: str | None = None
    status: str
    redeemed_at: datetime

class RewardsListResponse(BaseModel):

    luchiki_balance: int | None = None
    streak_freezes: int | None = None
    raffle_tickets: int | None = None
    rewards: list[RewardOut]
    redeemed_rewards: list[UserRewardOut] = []

class RedeemRewardRequest(BaseModel):

    user_id: int = Field(default=1, ge=1, le=2_147_483_647)
    reward_id: int = Field(..., ge=1, le=2_147_483_647)

class RedeemRewardResponse(BaseModel):

    user_reward_id: int
    reward_type: str
    title: str
    promo_code: str | None = None
    luchiki_spent: int
    luchiki_balance: int
    streak_freezes: int
    raffle_tickets: int
    total_charity_contributed: Rub

class StreakRescueRequest(BaseModel):

    user_id: int = Field(default=1, ge=1, le=2_147_483_647)
    action: Literal["use_freeze", "pay_luchiki", "reset"] = "use_freeze"

class StreakRescueResponse(BaseModel):

    status: str
    streak_count: int
    streak_freezes: int
    streak_at_risk: bool
    luchiki_balance: int

class ProfileResponse(BaseModel):

    user: UserSummaryOut
    achievements: list[AchievementOut]
    transactions: list[TransactionOut]
    redeemed_rewards: list[UserRewardOut]
