from app.schemas.money import Rub
from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field, field_validator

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
    onboarding_bonus_awarded: bool = False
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
    charity_cashback_percent: int = 0
    cashback_rate_pct: int = 5
    charity_monthly_spent: Rub
    charity_monthly_limit: Rub
    charity_monthly_remaining: Rub
    total_charity_contributed: Rub
    selected_fund: FundMiniOut | None = None
    pinless_limit_rub: int
    a11y_large_font: bool
    shield: ShieldSettingsOut

class OnboardingRequest(BaseModel):

    has_biometry: bool = True
    onboarding_branch: Literal["existing_bio", "new_bio"] | None = None
    city_code: str = Field(default="yakutsk", min_length=2, max_length=32)
    selected_fund_id: int | None = Field(default=None, ge=1, le=2_147_483_647)
    consent_biometrics: bool = False

class OnboardingResponse(BaseModel):

    user: UserSummaryOut
    welcome_luchiki_awarded: int

class SettingsPatchRequest(BaseModel):

    charity_rounding_enabled: bool | None = None
    charity_cashback_percent: int | None = Field(default=None, ge=0, le=100)
    selected_fund_id: int | None = Field(default=None, ge=1, le=2_147_483_647)
    pinless_limit_rub: int | None = Field(default=None, ge=100, le=50000)
    a11y_large_font: bool | None = None
    city_code: str | None = Field(default=None, min_length=2, max_length=32)
    biometrics_status: Literal["active", "paused"] | None = None
    shield_notifications_enabled: bool | None = None
    shield_anti_spoofing_enabled: bool | None = None

    @field_validator("charity_cashback_percent")
    @classmethod
    def _validate_charity_cashback_percent(cls, value: int | None) -> int | None:
        if value is not None and value % 10 != 0:
            raise ValueError("Процент отчисления от кэшбэка должен быть кратен 10 (0, 10, ..., 100)")
        return value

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


class FamilyPiggyMemberOut(BaseModel):
    user_id: int | None = None
    name: str
    luchiki: int
    is_you: bool = False


class FamilyPiggyOut(BaseModel):
    goal_title: str
    goal_luchiki: int
    total_luchiki: int
    progress_pct: int
    remaining_luchiki: int
    invite_code: str
    members: list[FamilyPiggyMemberOut]


class FamilyPiggyGoalPatchRequest(BaseModel):
    goal_title: str = Field(min_length=2, max_length=80)
    goal_luchiki: int = Field(ge=50, le=10000)


class FamilyPiggyClaimResponse(BaseModel):
    user_reward_id: int
    title: str
    promo_code: str
    luchiki_spent: int
    your_luchiki_spent: int
    piggy: FamilyPiggyOut


class SmilePathMilestoneOut(BaseModel):
    step: int
    title: str
    reward_luchiki: int = 0
    promo_code: str | None = None
    reached: bool
    claimed: bool


class SmilePathFriendOut(BaseModel):
    name: str
    step: int


class SmilePathOut(BaseModel):
    current_step: int
    total_steps: int
    next_milestone_step: int
    next_milestone_title: str
    steps_to_next: int
    claimed_steps: list[int]
    milestones: list[SmilePathMilestoneOut]
    friends: list[SmilePathFriendOut]


class SmilePathClaimRequest(BaseModel):
    step: int = Field(ge=1, le=30)


class SmilePathClaimResponse(BaseModel):
    step: int
    title: str
    promo_code: str
    user_reward_id: int
    reward_luchiki: int = 0
    luchiki_balance: int
    claimed_steps: list[int]


class FamilyPiggyJoinRequest(BaseModel):
    invite_code: str = Field(min_length=4, max_length=32)


class UserPreferencesOut(BaseModel):
    streak_reminder_sunday: bool = True
    selected_card_mask: str = "СберКарта МИР •• 4812"
    available_cards: list[str] = Field(
        default_factory=lambda: [
            "СберКарта МИР •• 4812",
            "СберКарта Travel •• 9034",
            "Молодёжная МИР •• 1176",
        ]
    )


class UserPreferencesPatchRequest(BaseModel):
    streak_reminder_sunday: bool | None = None
    selected_card_mask: str | None = Field(default=None, min_length=4, max_length=64)


class ParentConsentRequest(BaseModel):
    parent_phone: str = Field(min_length=6, max_length=32)


class ParentConsentResponse(BaseModel):
    request_id: str
    parent_phone: str
    status: str
    consent_link: str


class UserNotificationOut(BaseModel):
    id: int
    kind: str
    title: str
    body: str
    url: str | None = None
    created_at: datetime
