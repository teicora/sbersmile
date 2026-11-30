from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field

class FundMiniOut(BaseModel):

    id: int
    name: str
    icon_emoji: str
    accent_color: str

class ConnectionStepsOut(BaseModel):

    step_gosuslugi_biometry: bool
    step_sbol_linked: bool
    step_first_payment: bool

class ConnectionStepsPatchRequest(BaseModel):

    step_gosuslugi_biometry: bool | None = None
    step_sbol_linked: bool | None = None
    step_first_payment: bool | None = None

class ShieldSettingsOut(BaseModel):

    has_biometry: bool
    biometrics_status: str
    pinless_limit_rub: int
    notifications_enabled: bool
    anti_spoofing_enabled: bool

class UserSummaryOut(BaseModel):

    id: int
    phone: str
    full_name: str
    avatar_initials: str
    city_code: str
    city_name: str
    has_biometry: bool
    biometrics_status: str
    onboarding_branch: str | None = None
    onboarding_completed: bool
    connection_steps: ConnectionStepsOut
    streak_count: int
    max_streak: int
    streak_multiplier: float
    streak_freezes: int
    streak_at_risk: bool
    luchiki_balance: int
    total_luchiki_earned: int
    xp: int
    level: int
    level_title: str
    xp_in_level: int
    xp_for_next_level: int
    raffle_tickets: int
    total_smiles_count: int
    total_transactions_count: int
    smile_share_pct: float
    charity_rounding_enabled: bool
    charity_monthly_spent: float
    charity_monthly_limit: float
    charity_monthly_remaining: float
    total_charity_contributed: float
    selected_fund: FundMiniOut | None = None
    pinless_limit_rub: int
    a11y_large_font: bool
    shield: ShieldSettingsOut

class OnboardingRequest(BaseModel):

    has_biometry: bool = True
    onboarding_branch: Literal["existing_bio", "new_bio"] | None = None
    city_code: str = Field(default="yakutsk", min_length=2, max_length=32)
    selected_fund_id: int | None = None
    consent_biometrics: bool = True

class OnboardingResponse(BaseModel):

    user: UserSummaryOut
    welcome_luchiki_awarded: int

class SettingsPatchRequest(BaseModel):

    charity_rounding_enabled: bool | None = None
    selected_fund_id: int | None = None
    pinless_limit_rub: int | None = Field(default=None, ge=100, le=50000)
    a11y_large_font: bool | None = None
    city_code: str | None = Field(default=None, min_length=2, max_length=32)
    biometrics_status: Literal["active", "paused"] | None = None
    shield_notifications_enabled: bool | None = None
    shield_anti_spoofing_enabled: bool | None = None

class AchievementOut(BaseModel):

    id: int
    code: str
    title: str
    description: str
    icon_name: str
    category: str
    target_value: int
    progress_value: int
    luchiki_reward: int
    unlocked: bool
    unlocked_at: datetime | None = None
