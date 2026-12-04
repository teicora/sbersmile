from datetime import datetime, timezone
import secrets

from fastapi import APIRouter, Depends, HTTPException, Path, Request, status
from sqlalchemy import delete, desc, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.rate_limit import check_rate_limit_factory
from app.core.config import get_settings
from app.core.constants import ONBOARDING_BONUS_LUCHIKI
from app.core.security import user_id_from_token_or_path
from app.db.session import get_db
from app.models.charity import CharityFund
from app.models.city import CityStat
from app.models.family import FamilyGroup, FamilyMember
from app.models.ledger import LuchikiLedger
from app.models.notification import UserNotification
from app.models.reward import UserReward
from app.models.transaction import Transaction
from app.models.user import User
from app.schemas.gamification import ProfileResponse
from app.schemas.push import BiometricStateResponse
from app.schemas.user import (
    ConnectionStepsPatchRequest,
    FamilyPiggyClaimResponse,
    FamilyPiggyGoalPatchRequest,
    FamilyPiggyJoinRequest,
    FamilyPiggyMemberOut,
    FamilyPiggyOut,
    OnboardingRequest,
    OnboardingResponse,
    ParentConsentRequest,
    ParentConsentResponse,
    SettingsPatchRequest,
    SmilePathClaimRequest,
    SmilePathClaimResponse,
    SmilePathFriendOut,
    SmilePathMilestoneOut,
    SmilePathOut,
    UserNotificationOut,
    UserPreferencesOut,
    UserPreferencesPatchRequest,
    UserSummaryOut,
)
from app.services.biometrics import (
    refresh_state,
    request_biometrics,
    revoke_biometrics as revoke_biometrics_service,
)
from app.services.gamification import (
    build_user_summary,
    get_user_achievements,
    get_user_or_404,
    serialize_transaction,
    serialize_user_reward,
)
from app.services.ws_manager import ws_manager

router = APIRouter(tags=["users"])

MAX_PG_INT32 = 2_147_483_647


def _user_id_param() -> int:
    return Path(..., ge=1, le=MAX_PG_INT32)


@router.get(
    "/users/demo",
    response_model=list[UserSummaryOut],
    summary="Демо-профили для быстрого переключения (только в development)",
)
async def list_demo_users(db: AsyncSession = Depends(get_db)) -> list[UserSummaryOut]:
    if get_settings().ENVIRONMENT != "development":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Эндпоинт доступен только в development-окружении",
        )
    users = list(await db.scalars(select(User).order_by(User.id)))
    return [await build_user_summary(db, u) for u in users]


@router.post(
    "/users/{user_id}/onboarding",
    response_model=OnboardingResponse,
    summary="Завершить онбординг (уже сдал биометрию или подключает новую)",
    dependencies=[Depends(check_rate_limit_factory("onboarding"))],
)
async def complete_onboarding(
    request: Request,
    payload: OnboardingRequest,
    user_id: int = _user_id_param(),
    db: AsyncSession = Depends(get_db),
) -> OnboardingResponse:
    user_id = await user_id_from_token_or_path(db, request, user_id)
    user = await get_user_or_404(db, user_id, for_update=True)

    city = await _get_city_or_400(db, payload.city_code)
    user.city_code = city.code

    if payload.selected_fund_id is not None:
        fund = await db.get(CharityFund, payload.selected_fund_id)
        if fund is None or not fund.is_active:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Выбранный фонд не найден",
            )
        user.selected_fund_id = fund.id

    branch = payload.onboarding_branch or ("existing_bio" if payload.has_biometry else "new_bio")
    user.onboarding_branch = branch

    if user.biometrics_status == "none" and payload.consent_biometrics:
        user.biometrics_status = "pending_ebs"
        user.biometrics_requested_at = datetime.now(timezone.utc)

    user.onboarding_completed = True

    prior_bonus = await db.scalar(
        select(LuchikiLedger.id).where(
            LuchikiLedger.user_id == user.id,
            LuchikiLedger.reason == "onboarding",
        )
    )
    welcome_bonus = 0
    if not user.onboarding_bonus_awarded and prior_bonus is None:
        bonus_stmt = (
            update(User)
            .where(User.id == user.id, User.onboarding_bonus_awarded.is_(False))
            .values(
                onboarding_completed=True,
                onboarding_bonus_awarded=True,
                luchiki_balance=User.luchiki_balance + ONBOARDING_BONUS_LUCHIKI,
                total_luchiki_earned=User.total_luchiki_earned + ONBOARDING_BONUS_LUCHIKI,
            )
            .execution_options(synchronize_session=False)
        )
        bonus_result = await db.execute(bonus_stmt)
        if bonus_result.rowcount:
            welcome_bonus = ONBOARDING_BONUS_LUCHIKI
            db.add(
                LuchikiLedger(
                    user_id=user.id,
                    delta=welcome_bonus,
                    reason="onboarding",
                    ref_id=user.id,
                )
            )
    elif not user.onboarding_bonus_awarded and prior_bonus is not None:
        user.onboarding_bonus_awarded = True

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
    request: Request,
    payload: ConnectionStepsPatchRequest,
    user_id: int = _user_id_param(),
    db: AsyncSession = Depends(get_db),
) -> UserSummaryOut:
    user_id = await user_id_from_token_or_path(db, request, user_id)
    user = await get_user_or_404(db, user_id)

    if payload.step_gosuslugi_biometry is not None:
        user.step_gosuslugi_biometry = payload.step_gosuslugi_biometry
    if payload.step_sbol_linked is not None:
        user.step_sbol_linked = payload.step_sbol_linked
    if payload.step_first_payment is not None:
        user.step_first_payment = payload.step_first_payment

    await db.commit()
    await db.refresh(user)
    return await build_user_summary(db, user)


@router.patch(
    "/users/{user_id}/settings",
    response_model=UserSummaryOut,
    summary="Настройки округления, фонда, «Щита безопасности» и доступности",
)
async def update_user_settings(
    request: Request,
    payload: SettingsPatchRequest,
    user_id: int = _user_id_param(),
    db: AsyncSession = Depends(get_db),
) -> UserSummaryOut:
    user_id = await user_id_from_token_or_path(db, request, user_id)
    user = await get_user_or_404(db, user_id)

    if payload.charity_cashback_percent is not None:
        user.charity_cashback_percent = payload.charity_cashback_percent
        user.charity_rounding_enabled = payload.charity_cashback_percent > 0
    elif payload.charity_rounding_enabled is not None:
        user.charity_rounding_enabled = payload.charity_rounding_enabled
        if not payload.charity_rounding_enabled:
            user.charity_cashback_percent = 0
        elif user.charity_cashback_percent == 0:
            user.charity_cashback_percent = 10
    if payload.selected_fund_id is not None:
        fund = await db.get(CharityFund, payload.selected_fund_id)
        if fund is None or not fund.is_active:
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
        if not user.has_biometry or user.biometrics_status not in {"active", "paused"}:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Биометрия не подтверждена в ЕБС: сначала завершите регистрацию",
            )
        user.biometrics_status = payload.biometrics_status
    if payload.shield_notifications_enabled is not None:
        user.shield_notifications_enabled = payload.shield_notifications_enabled
    if payload.shield_anti_spoofing_enabled is not None:
        user.shield_anti_spoofing_enabled = payload.shield_anti_spoofing_enabled

    await db.commit()
    await db.refresh(user)
    return await build_user_summary(db, user)


@router.get(
    "/users/{user_id}/biometrics",
    response_model=BiometricStateResponse,
    summary="Статус биометрии: приложение опрашивает ЕБС после заявки",
)
async def get_biometrics_state(
    request: Request,
    user_id: int = _user_id_param(),
    db: AsyncSession = Depends(get_db),
) -> BiometricStateResponse:
    user_id = await user_id_from_token_or_path(db, request, user_id)
    user = await get_user_or_404(db, user_id)
    return BiometricStateResponse(**await refresh_state(db, user))


@router.post(
    "/users/{user_id}/biometrics/request",
    response_model=BiometricStateResponse,
    summary="Заявка в ЕБС через «Госуслуги Биометрия»",
    dependencies=[Depends(check_rate_limit_factory("biometrics"))],
)
async def request_user_biometrics(
    request: Request,
    user_id: int = _user_id_param(),
    db: AsyncSession = Depends(get_db),
) -> BiometricStateResponse:
    user_id = await user_id_from_token_or_path(db, request, user_id)
    user = await get_user_or_404(db, user_id)
    return BiometricStateResponse(**await request_biometrics(db, user))


@router.delete(
    "/users/{user_id}/biometrics",
    response_model=UserSummaryOut,
    summary="Отозвать биометрию в «Щите безопасности»",
    dependencies=[Depends(check_rate_limit_factory("biometrics"))],
)
async def revoke_biometrics(
    request: Request,
    user_id: int = _user_id_param(),
    db: AsyncSession = Depends(get_db),
) -> UserSummaryOut:
    user_id = await user_id_from_token_or_path(db, request, user_id)
    user = await get_user_or_404(db, user_id)
    await revoke_biometrics_service(db, user)
    await db.refresh(user)
    return await build_user_summary(db, user)


@router.get(
    "/profile/{user_id}",
    response_model=ProfileResponse,
    summary="Профиль: бейджи, история, купленные награды и «Щит безопасности»",
)
async def get_profile(
    request: Request,
    user_id: int = _user_id_param(),
    db: AsyncSession = Depends(get_db),
) -> ProfileResponse:
    user_id = await user_id_from_token_or_path(db, request, user_id)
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


_MAX_FAMILY_MEMBERS = 6

_AVAILABLE_CARDS = [
    "СберКарта МИР •• 4812",
    "СберКарта Travel •• 9034",
    "Молодёжная МИР •• 1176",
]

_PATH_MILESTONES: list[tuple[int, str, str]] = [
    (5, "Кофе за улыбку", "COFFEE"),
    (10, "Okko на 30 дней", "OKKO"),
    (15, "Самокат −200 ₽", "SMK"),
    (20, "Колонка SberBoom Mini 2", "BOOM"),
    (30, "СберПрайм и 100 000 Спасибо", "PRIME"),
]


def _family_prize_prefix(goal_title: str) -> str:
    lower = goal_title.lower()
    if any(word in lower for word in ("приют", "помощ", "добро", "фонд")):
        return "DOBRO"
    if any(word in lower for word in ("колонк", "sberboom", "boom")):
        return "BOOM"
    if "кофе" in lower:
        return "COFFEE"
    if "самокат" in lower:
        return "SMK"
    if "okko" in lower:
        return "OKKO"
    return "FAM"


async def _unique_family_invite_code(db: AsyncSession) -> str:
    for _ in range(12):
        candidate = f"SMILE-FAM-{secrets.token_hex(4).upper()}"
        taken = await db.scalar(select(FamilyGroup.id).where(FamilyGroup.invite_code == candidate))
        if taken is None:
            return candidate
    return f"SMILE-FAM-{secrets.token_hex(6).upper()}"


async def _ensure_user_family(db: AsyncSession, user: User) -> tuple[FamilyGroup, FamilyMember]:
    membership = await db.get(FamilyMember, user.id)
    if membership is not None:
        family = await db.get(FamilyGroup, membership.family_id)
        if family is not None:
            return family, membership

    for _ in range(5):
        invite_code = await _unique_family_invite_code(db)
        try:
            async with db.begin_nested():
                family = FamilyGroup(
                    invite_code=invite_code,
                    goal_title="Колонка SberBoom",
                    goal_luchiki=500,
                    created_by_user_id=user.id,
                )
                db.add(family)
                await db.flush()
                membership = FamilyMember(user_id=user.id, family_id=family.id)
                db.add(membership)
                await db.flush()
            await db.commit()
            return family, membership
        except IntegrityError:
            await db.rollback()
            membership = await db.get(FamilyMember, user.id)
            if membership is not None:
                family = await db.get(FamilyGroup, membership.family_id)
                if family is not None:
                    return family, membership
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Не удалось инициализировать семейную копилку, попробуйте ещё раз",
    )


async def _notify_family_members(
    db: AsyncSession, family_id: int, exclude_user_id: int | None = None
) -> None:
    member_ids = list(
        await db.scalars(
            select(FamilyMember.user_id).where(FamilyMember.family_id == family_id)
        )
    )
    for mid in member_ids:
        if exclude_user_id is not None and mid == exclude_user_id:
            continue
        try:
            await ws_manager.send_event(mid, "streak_updated", {"source": "family_piggy"})
        except Exception:
            continue


async def _build_family_piggy(db: AsyncSession, user: User) -> FamilyPiggyOut:
    family, _ = await _ensure_user_family(db, user)
    rows = list(
        (
            await db.execute(
                select(User)
                .join(FamilyMember, FamilyMember.user_id == User.id)
                .where(FamilyMember.family_id == family.id)
                .order_by(FamilyMember.joined_at, User.id)
            )
        )
        .scalars()
        .all()
    )

    seen_ids: set[int] = set()
    peers: list[User] = []
    for member_user in rows:
        if member_user.id in seen_ids:
            continue
        seen_ids.add(member_user.id)
        if member_user.id != user.id:
            peers.append(member_user)

    first_name_counts: dict[str, int] = {}
    for p in peers:
        fn = (p.full_name or f"Участник #{p.id}").split()[0]
        first_name_counts[fn] = first_name_counts.get(fn, 0) + 1

    members: list[FamilyPiggyMemberOut] = [
        FamilyPiggyMemberOut(
            user_id=user.id,
            name="Вы",
            luchiki=user.luchiki_balance,
            is_you=True,
        )
    ]
    for p in peers:
        parts = (p.full_name or f"Участник #{p.id}").split()
        first_name = parts[0]
        if first_name_counts.get(first_name, 0) > 1:
            suffix = f" {parts[1][0]}." if len(parts) > 1 and parts[1] else f" #{p.id}"
            display_name = f"{first_name}{suffix}"
        else:
            display_name = first_name
        members.append(
            FamilyPiggyMemberOut(
                user_id=p.id,
                name=display_name,
                luchiki=p.luchiki_balance,
                is_you=False,
            )
        )

    total = sum(m.luchiki for m in members)
    pct = min(100, round(total * 100 / max(1, family.goal_luchiki)))
    return FamilyPiggyOut(
        goal_title=family.goal_title,
        goal_luchiki=family.goal_luchiki,
        total_luchiki=total,
        progress_pct=pct,
        remaining_luchiki=max(0, family.goal_luchiki - total),
        invite_code=family.invite_code,
        members=members,
    )


@router.get(
    "/users/{user_id}/family-piggy",
    response_model=FamilyPiggyOut,
    summary="Семейная копилка Лучиков: цель, участники и общий прогресс",
)
async def get_family_piggy(
    request: Request,
    user_id: int = _user_id_param(),
    db: AsyncSession = Depends(get_db),
) -> FamilyPiggyOut:
    user_id = await user_id_from_token_or_path(db, request, user_id)
    user = await get_user_or_404(db, user_id)
    return await _build_family_piggy(db, user)


@router.patch(
    "/users/{user_id}/family-piggy/goal",
    response_model=FamilyPiggyOut,
    summary="Изменить цель семейной копилки Лучиков",
)
async def update_family_piggy_goal(
    request: Request,
    payload: FamilyPiggyGoalPatchRequest,
    user_id: int = _user_id_param(),
    db: AsyncSession = Depends(get_db),
) -> FamilyPiggyOut:
    user_id = await user_id_from_token_or_path(db, request, user_id)
    user = await get_user_or_404(db, user_id)
    family, _ = await _ensure_user_family(db, user)
    if family.created_by_user_id is not None and family.created_by_user_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Изменять цель семейной копилки может только её создатель",
        )
    title = payload.goal_title.strip()
    if len(title) < 2:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Название цели должно содержать минимум 2 символа",
        )
    family.goal_title = title
    family.goal_luchiki = payload.goal_luchiki
    await db.commit()
    await _notify_family_members(db, family.id, exclude_user_id=user.id)
    return await _build_family_piggy(db, user)


async def _claimed_path_steps(db: AsyncSession, user_id: int) -> list[int]:
    reasons = list(
        await db.scalars(
            select(LuchikiLedger.reason).where(
                LuchikiLedger.user_id == user_id,
                LuchikiLedger.reason.like("path_milestone_%"),
            )
        )
    )
    steps: set[int] = set()
    for r in reasons:
        try:
            steps.add(int(r.rsplit("_", 1)[-1]))
        except ValueError:
            continue
    reward_rows = list(
        await db.scalars(
            select(UserReward).where(
                UserReward.user_id == user_id,
                UserReward.reward_type == "path_promo",
            )
        )
    )
    for row in reward_rows:
        meta = row.metadata_json if isinstance(row.metadata_json, dict) else {}
        step_raw = meta.get("step")
        if isinstance(step_raw, int):
            steps.add(step_raw)
    return sorted(steps)


async def ensure_smile_path_rewards(db: AsyncSession, user_id: int) -> dict[int, str]:
    reward_rows = list(
        await db.scalars(
            select(UserReward).where(
                UserReward.user_id == user_id,
                UserReward.reward_type == "path_promo",
            )
        )
    )
    promos: dict[int, str] = {}
    for row in reward_rows:
        meta = row.metadata_json if isinstance(row.metadata_json, dict) else {}
        step_raw = meta.get("step")
        if isinstance(step_raw, int) and row.promo_code:
            promos[step_raw] = row.promo_code

    legacy_reasons = list(
        await db.scalars(
            select(LuchikiLedger.reason).where(
                LuchikiLedger.user_id == user_id,
                LuchikiLedger.reason.like("path_milestone_%"),
            )
        )
    )
    milestone_by_step = {step: (title, prefix) for step, title, prefix in _PATH_MILESTONES}
    created_any = False
    for reason in legacy_reasons:
        try:
            step = int(reason.rsplit("_", 1)[-1])
        except ValueError:
            continue
        if step in promos or step not in milestone_by_step:
            continue
        title, prefix = milestone_by_step[step]
        code = f"{prefix}-{secrets.token_hex(3).upper()}"
        db.add(
            UserReward(
                user_id=user_id,
                reward_id=None,
                title=title,
                reward_type="path_promo",
                cost_luchiki=0,
                promo_code=code,
                status="active",
                metadata_json={"step": step},
            )
        )
        promos[step] = code
        created_any = True

    if created_any:
        await db.commit()
    return promos


@router.get(
    "/users/{user_id}/smile-path",
    response_model=SmilePathOut,
    summary="Новогодний путь улыбки: прогресс 30 шагов, контрольные призы и друзья",
)
async def get_smile_path(
    request: Request,
    user_id: int = _user_id_param(),
    db: AsyncSession = Depends(get_db),
) -> SmilePathOut:
    user_id = await user_id_from_token_or_path(db, request, user_id)
    user = await get_user_or_404(db, user_id)

    current_step = min(30, max(1, user.total_smiles_count or user.streak_count or 1))
    promos = await ensure_smile_path_rewards(db, user.id)
    claimed = await _claimed_path_steps(db, user.id)

    milestones = [
        SmilePathMilestoneOut(
            step=step,
            title=title,
            reward_luchiki=0,
            promo_code=promos.get(step),
            reached=current_step >= step,
            claimed=step in claimed,
        )
        for step, title, _prefix in _PATH_MILESTONES
    ]

    next_m = next((m for m in milestones if not m.reached), milestones[-1])
    steps_to_next = max(0, next_m.step - current_step)

    membership = await db.get(FamilyMember, user.id)
    family_peers: list[User] = []
    if membership is not None:
        family_peers = list(
            (
                await db.execute(
                    select(User)
                    .join(FamilyMember, FamilyMember.user_id == User.id)
                    .where(
                        FamilyMember.family_id == membership.family_id,
                        User.id != user.id,
                    )
                    .order_by(desc(User.total_smiles_count), desc(User.streak_count), User.id)
                )
            )
            .scalars()
            .all()
        )
    friends = [
        SmilePathFriendOut(
            name=(peer.full_name or f"Участник #{peer.id}").split()[0],
            step=min(30, max(1, peer.total_smiles_count or peer.streak_count or 1)),
        )
        for peer in family_peers
    ]

    return SmilePathOut(
        current_step=current_step,
        total_steps=30,
        next_milestone_step=next_m.step,
        next_milestone_title=next_m.title,
        steps_to_next=steps_to_next,
        claimed_steps=claimed,
        milestones=milestones,
        friends=friends,
    )


@router.post(
    "/users/{user_id}/smile-path/claim",
    response_model=SmilePathClaimResponse,
    summary="Забрать награду за пройденный чекпоинт Новогоднего пути улыбки",
    dependencies=[Depends(check_rate_limit_factory("smile_path_claim"))],
)
async def claim_smile_path_milestone(
    request: Request,
    payload: SmilePathClaimRequest,
    user_id: int = _user_id_param(),
    db: AsyncSession = Depends(get_db),
) -> SmilePathClaimResponse:
    user_id = await user_id_from_token_or_path(db, request, user_id)
    user = await get_user_or_404(db, user_id, for_update=True)

    milestone = next((m for m in _PATH_MILESTONES if m[0] == payload.step), None)
    if milestone is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Чекпоинт пути не найден",
        )
    step, title, prefix = milestone
    current_step = min(30, max(1, user.total_smiles_count or user.streak_count or 1))
    if current_step < step:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"До этой награды осталось {step - current_step} шагов",
        )

    await ensure_smile_path_rewards(db, user.id)
    claimed = await _claimed_path_steps(db, user.id)
    if step in claimed:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Награда за этот чекпоинт уже получена",
        )

    promo_code = f"{prefix}-{secrets.token_hex(3).upper()}"
    user_reward = UserReward(
        user_id=user.id,
        reward_id=None,
        title=title,
        reward_type="path_promo",
        cost_luchiki=0,
        promo_code=promo_code,
        status="active",
        metadata_json={"step": step},
    )
    db.add(user_reward)
    await db.commit()
    await db.refresh(user)
    await db.refresh(user_reward)

    return SmilePathClaimResponse(
        step=step,
        title=title,
        promo_code=promo_code,
        user_reward_id=user_reward.id,
        reward_luchiki=0,
        luchiki_balance=user.luchiki_balance,
        claimed_steps=sorted(claimed + [step]),
    )


@router.post(
    "/users/{user_id}/family-piggy/claim",
    response_model=FamilyPiggyClaimResponse,
    summary="Забрать общий приз семейной копилки, когда цель достигнута",
    dependencies=[Depends(check_rate_limit_factory("redeem"))],
)
async def claim_family_piggy_prize(
    request: Request,
    user_id: int = _user_id_param(),
    db: AsyncSession = Depends(get_db),
) -> FamilyPiggyClaimResponse:
    user_id = await user_id_from_token_or_path(db, request, user_id)
    user = await get_user_or_404(db, user_id)
    family, _ = await _ensure_user_family(db, user)

    group_stmt = select(FamilyGroup).where(FamilyGroup.id == family.id)
    if db.get_bind().dialect.name == "postgresql":
        group_stmt = group_stmt.with_for_update()
    locked_family = (await db.execute(group_stmt)).scalar_one()

    member_ids = sorted(
        set(
            await db.scalars(
                select(FamilyMember.user_id).where(FamilyMember.family_id == locked_family.id)
            )
        )
    )
    users_stmt = select(User).where(User.id.in_(member_ids)).order_by(User.id)
    if db.get_bind().dialect.name == "postgresql":
        users_stmt = users_stmt.with_for_update()
    members = list((await db.scalars(users_stmt)).all())

    goal = locked_family.goal_luchiki
    total_available = sum(max(0, m.luchiki_balance) for m in members)
    if total_available < goal:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Недостаточно Лучиков в копилке: нужно {goal}, сейчас {total_available}",
        )

    shares: dict[int, int] = {}
    allocated = 0
    for member in members:
        bal = max(0, member.luchiki_balance)
        share = min(bal, (goal * bal) // total_available)
        shares[member.id] = share
        allocated += share

    remainder = goal - allocated
    if remainder > 0:
        for member in sorted(members, key=lambda m: (m.luchiki_balance - shares[m.id], m.id == user.id), reverse=True):
            spare = max(0, member.luchiki_balance) - shares[member.id]
            if spare <= 0:
                continue
            take = min(spare, remainder)
            shares[member.id] += take
            remainder -= take
            if remainder == 0:
                break

    promo_code = f"{_family_prize_prefix(locked_family.goal_title)}-{secrets.token_hex(3).upper()}"
    caller_reward: UserReward | None = None
    for member in members:
        spent = shares.get(member.id, 0)
        member.luchiki_balance -= spent
        reward_row = UserReward(
            user_id=member.id,
            reward_id=None,
            title=locked_family.goal_title,
            reward_type="family_prize",
            cost_luchiki=spent,
            promo_code=promo_code,
            status="active",
            metadata_json={"family_id": locked_family.id, "goal_luchiki": goal},
        )
        db.add(reward_row)
        await db.flush()
        if spent > 0:
            db.add(
                LuchikiLedger(
                    user_id=member.id,
                    delta=-spent,
                    reason="family_piggy_claim",
                    ref_id=reward_row.id,
                )
            )
        if member.id == user.id:
            caller_reward = reward_row

    await db.commit()
    await db.refresh(user)
    assert caller_reward is not None
    await _notify_family_members(db, locked_family.id, exclude_user_id=user.id)
    piggy = await _build_family_piggy(db, user)
    return FamilyPiggyClaimResponse(
        user_reward_id=caller_reward.id,
        title=locked_family.goal_title,
        promo_code=promo_code,
        luchiki_spent=goal,
        your_luchiki_spent=shares.get(user.id, 0),
        piggy=piggy,
    )


@router.post(
    "/users/{user_id}/family-piggy/join",
    response_model=FamilyPiggyOut,
    summary="Присоединиться к семейной копилке по коду приглашения",
    dependencies=[Depends(check_rate_limit_factory("family_join"))],
)
async def join_family_piggy(
    request: Request,
    payload: FamilyPiggyJoinRequest,
    user_id: int = _user_id_param(),
    db: AsyncSession = Depends(get_db),
) -> FamilyPiggyOut:
    user_id = await user_id_from_token_or_path(db, request, user_id)
    user = await get_user_or_404(db, user_id)
    current_family, current_membership = await _ensure_user_family(db, user)

    code = payload.invite_code.strip().upper()
    if not code.startswith("SMILE-FAM-"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Неверный формат кода приглашения (ожидается SMILE-FAM-...)",
        )

    target_family = await db.scalar(
        select(FamilyGroup).where(FamilyGroup.invite_code == code)
    )
    if target_family is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Семейная копилка с таким кодом не найдена",
        )

    if target_family.id == current_family.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Вы уже состоите в этой семейной копилке",
        )

    lock_ids = sorted({current_family.id, target_family.id})
    lock_stmt = select(FamilyGroup).where(FamilyGroup.id.in_(lock_ids)).order_by(FamilyGroup.id)
    if db.get_bind().dialect.name == "postgresql":
        lock_stmt = lock_stmt.with_for_update()
    locked_groups = {g.id: g for g in (await db.scalars(lock_stmt)).all()}
    if target_family.id not in locked_groups:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Семейная копилка с таким кодом не найдена",
        )

    target_count = await db.scalar(
        select(func.count(FamilyMember.user_id)).where(
            FamilyMember.family_id == target_family.id
        )
    )
    if (target_count or 0) >= _MAX_FAMILY_MEMBERS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"В семейной копилке уже максимум участников ({_MAX_FAMILY_MEMBERS})",
        )

    old_family_id = current_family.id
    current_membership.family_id = target_family.id
    await db.flush()

    remaining_old = await db.scalar(
        select(func.count(FamilyMember.user_id)).where(
            FamilyMember.family_id == old_family_id
        )
    )
    if (remaining_old or 0) == 0:
        await db.execute(delete(FamilyGroup).where(FamilyGroup.id == old_family_id))

    await db.commit()
    await _notify_family_members(db, target_family.id, exclude_user_id=user.id)
    if (remaining_old or 0) > 0:
        await _notify_family_members(db, old_family_id, exclude_user_id=user.id)
    return await _build_family_piggy(db, user)


@router.post(
    "/users/{user_id}/family-piggy/leave",
    response_model=FamilyPiggyOut,
    summary="Выйти из общей семейной копилки в личную",
)
async def leave_family_piggy(
    request: Request,
    user_id: int = _user_id_param(),
    db: AsyncSession = Depends(get_db),
) -> FamilyPiggyOut:
    user_id = await user_id_from_token_or_path(db, request, user_id)
    user = await get_user_or_404(db, user_id)
    current_family, current_membership = await _ensure_user_family(db, user)

    member_count = await db.scalar(
        select(func.count(FamilyMember.user_id)).where(
            FamilyMember.family_id == current_family.id
        )
    )
    if (member_count or 0) <= 1:
        return await _build_family_piggy(db, user)

    old_family_id = current_family.id
    for _ in range(5):
        new_code = await _unique_family_invite_code(db)
        try:
            async with db.begin_nested():
                personal_family = FamilyGroup(
                    invite_code=new_code,
                    goal_title="Колонка SberBoom",
                    goal_luchiki=500,
                    created_by_user_id=user.id,
                )
                db.add(personal_family)
                await db.flush()
                current_membership.family_id = personal_family.id
                await db.flush()
            await db.commit()
            await _notify_family_members(db, old_family_id, exclude_user_id=user.id)
            return await _build_family_piggy(db, user)
        except IntegrityError:
            continue
    await db.rollback()
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Не удалось создать личную копилку, попробуйте ещё раз",
    )


@router.get(
    "/users/{user_id}/preferences",
    response_model=UserPreferencesOut,
    summary="Дополнительные настройки: воскресное напоминание и карта списания",
)
async def get_user_preferences(
    request: Request,
    user_id: int = _user_id_param(),
    db: AsyncSession = Depends(get_db),
) -> UserPreferencesOut:
    user_id = await user_id_from_token_or_path(db, request, user_id)
    user = await get_user_or_404(db, user_id)
    return UserPreferencesOut(
        streak_reminder_sunday=bool(user.streak_reminder_sunday),
        selected_card_mask=user.selected_card_mask,
        available_cards=list(_AVAILABLE_CARDS),
    )


@router.patch(
    "/users/{user_id}/preferences",
    response_model=UserPreferencesOut,
    summary="Обновить воскресное напоминание о стрике или карту списания",
)
async def update_user_preferences(
    request: Request,
    payload: UserPreferencesPatchRequest,
    user_id: int = _user_id_param(),
    db: AsyncSession = Depends(get_db),
) -> UserPreferencesOut:
    user_id = await user_id_from_token_or_path(db, request, user_id)
    user = await get_user_or_404(db, user_id)
    if payload.streak_reminder_sunday is not None:
        user.streak_reminder_sunday = payload.streak_reminder_sunday
    if payload.selected_card_mask is not None:
        if payload.selected_card_mask not in _AVAILABLE_CARDS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Карта не найдена среди привязанных",
            )
        user.selected_card_mask = payload.selected_card_mask
    await db.commit()
    await db.refresh(user)
    return UserPreferencesOut(
        streak_reminder_sunday=bool(user.streak_reminder_sunday),
        selected_card_mask=user.selected_card_mask,
        available_cards=list(_AVAILABLE_CARDS),
    )


@router.post(
    "/users/{user_id}/parent-consent-request",
    response_model=ParentConsentResponse,
    summary="Отправить запрос согласия родителя на подключение подростка",
)
async def create_parent_consent_request(
    request: Request,
    payload: ParentConsentRequest,
    user_id: int = _user_id_param(),
    db: AsyncSession = Depends(get_db),
) -> ParentConsentResponse:
    user_id = await user_id_from_token_or_path(db, request, user_id)
    await get_user_or_404(db, user_id)
    req_id = f"PCR-{user_id:03d}-2026"
    return ParentConsentResponse(
        request_id=req_id,
        parent_phone=payload.parent_phone.strip(),
        status="sent",
        consent_link=f"https://online.sberbank.ru/smile/parent-consent/{req_id}",
    )


@router.get(
    "/users/{user_id}/notifications",
    response_model=list[UserNotificationOut],
    summary="Последние push-уведомления пользователя",
)
async def list_user_notifications(
    request: Request,
    user_id: int = _user_id_param(),
    db: AsyncSession = Depends(get_db),
) -> list[UserNotificationOut]:
    user_id = await user_id_from_token_or_path(db, request, user_id)
    await get_user_or_404(db, user_id)
    rows = list(
        await db.scalars(
            select(UserNotification)
            .where(UserNotification.user_id == user_id)
            .order_by(desc(UserNotification.created_at), desc(UserNotification.id))
            .limit(30)
        )
    )
    return [
        UserNotificationOut(
            id=row.id,
            kind=row.kind,
            title=row.title,
            body=row.body,
            url=row.url,
            created_at=row.created_at,
        )
        for row in rows
    ]
