from app.schemas.money import Rub
from datetime import datetime
from decimal import Decimal
from typing import Literal
from pydantic import BaseModel, Field

class SimulateTransactionRequest(BaseModel):

    user_id: int = Field(default=1, ge=1, le=2_147_483_647)
    terminal_id: int | None = Field(default=None, ge=1, le=2_147_483_647)
    amount: Decimal = Field(..., ge=Decimal("0.01"), le=Decimal("1000000.00"), decimal_places=2)
    method: Literal["smile", "card"]
    merchant_name: str | None = Field(default=None, min_length=1, max_length=160)
    merchant_category: str | None = Field(default=None, max_length=64)
    has_smile_terminal: bool = True
    idempotency_key: str | None = Field(default=None, min_length=1, max_length=80)
    pin_code: str | None = Field(default=None, min_length=4, max_length=8)

class UnlockedAchievementMini(BaseModel):

    code: str
    title: str
    luchiki_reward: int

class SimulateTransactionResponse(BaseModel):

    transaction_id: int
    terminal_id: int | None = None
    method: Literal["smile", "card"]
    status: str
    merchant_name: str
    amount: Rub
    has_smile_terminal: bool
    luchiki_earned: int
    base_luchiki: int
    bonus_luchiki: int
    luchiki_balance: int
    multiplier_applied: float
    streak_before: int
    streak_after: int
    streak_status: str
    streak_at_risk: bool
    streak_freezes: int
    charity_rounding_rub: Rub
    charity_monthly_spent: Rub
    charity_monthly_limit: Rub
    fund_name: str | None = None
    missed_luchiki: int
    missed_charity_rub: Rub
    rescue_cost_luchiki: int
    xp: int
    level: int
    smile_share_pct: float
    step_first_payment: bool
    unlocked_achievements: list[UnlockedAchievementMini] = []

class TransactionOut(BaseModel):

    id: int
    terminal_id: int | None = None
    merchant_name: str
    merchant_category: str
    city_code: str
    amount: Rub
    method: str
    has_smile_terminal: bool
    luchiki_earned: int
    bonus_luchiki: int
    missed_luchiki: int
    streak_before: int
    streak_after: int
    multiplier_applied: float
    charity_rounding_rub: Rub
    missed_charity_rub: Rub
    streak_status: str
    created_at: datetime
