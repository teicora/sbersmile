from datetime import datetime
from pydantic import BaseModel, Field

from app.schemas.transaction import TransactionOut
from app.schemas.money import Rub
from app.schemas.user import UserSummaryOut

class CharityFundOut(BaseModel):

    id: int
    slug: str
    name: str
    category: str
    description: str
    icon_emoji: str
    accent_color: str
    total_collected_rub: Rub
    goal_rub: Rub
    progress_pct: float
    supporters_count: int
    is_selected: bool = False

class CityStatOut(BaseModel):

    rank: int
    code: str
    name: str
    region_badge: str
    total_smiles: int
    smiles_per_1000: float
    total_charity_rub: Rub
    active_users_count: int
    goal_title: str
    goal_progress_pct: float
    goal_smiles: int
    is_user_city: bool = False

class StoryOut(BaseModel):

    id: int
    title: str
    subtitle: str
    badge_text: str
    body_text: str
    impact_metric: str
    total_raised_rub: Rub
    total_smiles: int
    personal_contribution_rub: Rub
    gradient_theme: str
    cover_emoji: str
    is_closed_campaign: bool
    published_at: datetime

class ActiveChallengeOut(BaseModel):

    city_name: str
    city_rank: int
    city_goal_title: str
    city_goal_progress_pct: float
    city_smiles_per_1000: float
    next_badge_title: str | None = None
    next_badge_progress: int = 0
    next_badge_target: int = 1

class DashboardResponse(BaseModel):

    user: UserSummaryOut
    stories: list[StoryOut]
    active_challenge: ActiveChallengeOut
    recent_transactions: list[TransactionOut]

class CharityOverviewResponse(BaseModel):

    charity_rounding_enabled: bool
    charity_cashback_percent: int = 0
    cashback_rate_pct: int = 5
    charity_monthly_spent: Rub
    charity_monthly_limit: Rub
    total_charity_contributed: Rub
    selected_fund_id: int | None = None
    funds: list[CharityFundOut]
    user_city: CityStatOut
    cities: list[CityStatOut]

class SelectFundRequest(BaseModel):

    user_id: int = Field(default=1, ge=1, le=2_147_483_647)
