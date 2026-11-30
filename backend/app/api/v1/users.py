from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import desc, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.constants import ONBOARDING_BONUS_LUCHIKI
from app.db.session import get_db
from app.models.charity import CharityFund
from app.models.city import CityStat
from app.models.reward import UserReward
from app.models.transaction import Transaction
from app.models.user import User
from app.schemas.gamification import ProfileResponse
from app.schemas.user import (
    ConnectionStepsPatchRequest,
    OnboardingRequest,
    OnboardingResponse,
    SettingsPatchRequest,
    UserSummaryOut,
)
from app.services.gamification import (
    build_user_summary,
    get_user_achievements,
    get_user_or_404,
    serialize_transaction,
    serialize_user_reward,
)

router = APIRouter(tags=["users"])

@router.get(
    "/users/demo",
    response_model=list[UserSummaryOut],
    summary="Демо-профили для быстрого переключения",
)
async def list_demo_users(db: AsyncSession = Depends(get_db)) -> list[UserSummaryOut]:
    users = list(await db.scalars(select(User).order_by(User.id)))
    return [await build_user_summary(db, u) for u in users]

@router.post(
    "/users/{user_id}/onboarding",
    response_model=OnboardingResponse,
    summary="Завершить онбординг (уже сдал биометрию или подключает новую)",
)
async def complete_onboarding(
    user_id: int,
    payload: OnboardingRequest,
    db: AsyncSession = Depends(get_db),
) -> OnboardingResponse:
    user = await get_user_or_404(db, user_id)

    city = await _get_city_or_400(db, payload.city_code)
    user.city_code = city.code

    if payload.selected_fund_id is not None:
        fund = await db.get(CharityFund, payload.selected_fund_id)
        if fund is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Выбранный фонд не найден",
            )
        user.selected_fund_id = fund.id

    branch = payload.onboarding_branch or ("existing_bio" if payload.has_biometry else "new_bio")
    user.onboarding_branch = branch

    if payload.has_biometry:
        user.step_gosuslugi_biometry = True
        user.step_sbol_linked = True

    if payload.consent_biometrics:
        user.has_biometry = True
        user.biometrics_status = "active"
    else:
        user.has_biometry = payload.has_biometry
        user.biometrics_status = "pending_ebs"

    bonus_stmt = (
        update(User)
        .where(User.id == user.id, User.onboarding_completed.is_(False))
        .values(
            onboarding_completed=True,
            luchiki_balance=User.luchiki_balance + ONBOARDING_BONUS_LUCHIKI,
            total_luchiki_earned=User.total_luchiki_earned + ONBOARDING_BONUS_LUCHIKI,
        )
        .execution_options(synchronize_session=False)
    )
    bonus_result = await db.execute(bonus_stmt)
    welcome_bonus = ONBOARDING_BONUS_LUCHIKI if bonus_result.rowcount else 0

    await db.commit()
    await db.refresh(user)

    return OnboardingResponse(
        user=await build_user_summary(db, user),
        welcome_luchiki_awarded=welcome_bonus,
    )

@router.patch(
    "/users/{user_id}/connection-steps",
    response_model=UserSummaryOut,
    summary="Отметить шаги подключения (Госуслуги + СБОЛ)",
)
async def update_connection_steps(
    user_id: int,
    payload: ConnectionStepsPatchRequest,
    db: AsyncSession = Depends(get_db),
) -> UserSummaryOut:
    user = await get_user_or_404(db, user_id)

    if payload.step_gosuslugi_biometry is not None:
        user.step_gosuslugi_biometry = payload.step_gosuslugi_biometry
    if payload.step_sbol_linked is not None:
        user.step_sbol_linked = payload.step_sbol_linked
    if payload.step_first_payment is not None:
        user.step_first_payment = payload.step_first_payment

    if user.step_gosuslugi_biometry and user.step_sbol_linked:
        user.has_biometry = True
        if user.biometrics_status == "none":
            user.biometrics_status = "active"
        user.onboarding_completed = True

    await db.commit()
    await db.refresh(user)
    return await build_user_summary(db, user)

@router.patch(
    "/users/{user_id}/settings",
    response_model=UserSummaryOut,
    summary="Настройки округления, фонда, «Щита безопасности» и доступности",
)
async def update_user_settings(
    user_id: int,
    payload: SettingsPatchRequest,
    db: AsyncSession = Depends(get_db),
) -> UserSummaryOut:
    user = await get_user_or_404(db, user_id)

    if payload.charity_rounding_enabled is not None:
        user.charity_rounding_enabled = payload.charity_rounding_enabled
    if payload.selected_fund_id is not None:
        fund = await db.get(CharityFund, payload.selected_fund_id)
        if fund is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Выбранный фонд не найден",
            )
        user.selected_fund_id = fund.id
    if payload.pinless_limit_rub is not None:
        user.pinless_limit_rub = payload.pinless_limit_rub
    if payload.a11y_large_font is not None:
        user.a11y_large_font = payload.a11y_large_font
    if payload.city_code is not None:
        city = await _get_city_or_400(db, payload.city_code)
        user.city_code = city.code
    if payload.biometrics_status is not None:
        user.biometrics_status = payload.biometrics_status
        if payload.biometrics_status == "active":
            user.has_biometry = True
    if payload.shield_notifications_enabled is not None:
        user.shield_notifications_enabled = payload.shield_notifications_enabled
    if payload.shield_anti_spoofing_enabled is not None:
        user.shield_anti_spoofing_enabled = payload.shield_anti_spoofing_enabled

    await db.commit()
    await db.refresh(user)
    return await build_user_summary(db, user)

@router.delete(
    "/users/{user_id}/biometrics",
    response_model=UserSummaryOut,
    summary="Отозвать биометрию в «Щите безопасности»",
)
async def revoke_biometrics(
    user_id: int,
    db: AsyncSession = Depends(get_db),
) -> UserSummaryOut:
    user = await get_user_or_404(db, user_id)
    user.has_biometry = False
    user.biometrics_status = "none"
    user.onboarding_completed = False
    user.step_sbol_linked = False
    await db.commit()
    await db.refresh(user)
    return await build_user_summary(db, user)

@router.get(
    "/profile/{user_id}",
    response_model=ProfileResponse,
    summary="Профиль: бейджи, история, купленные награды и «Щит безопасности»",
)
async def get_profile(
    user_id: int,
    db: AsyncSession = Depends(get_db),
) -> ProfileResponse:
    user = await get_user_or_404(db, user_id)
    user_summary = await build_user_summary(db, user)
    achievements = await get_user_achievements(db, user.id)

    txs = list(
        await db.scalars(
            select(Transaction)
            .where(Transaction.user_id == user.id)
            .order_by(desc(Transaction.created_at), desc(Transaction.id))
            .limit(20)
        )
    )
    user_rewards = list(
        await db.scalars(
            select(UserReward)
            .where(UserReward.user_id == user.id)
            .order_by(desc(UserReward.redeemed_at), desc(UserReward.id))
            .limit(20)
        )
    )

    return ProfileResponse(
        user=user_summary,
        achievements=achievements,
        transactions=[serialize_transaction(tx) for tx in txs],
        redeemed_rewards=[serialize_user_reward(item) for item in user_rewards],
    )

async def _get_city_or_400(db: AsyncSession, city_code: str) -> CityStat:
    city = await db.scalar(select(CityStat).where(CityStat.code == city_code))
    if city is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Город '{city_code}' не найден в рейтинге",
        )
    return city
