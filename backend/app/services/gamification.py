from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
import json
import logging
import secrets

from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from sqlalchemy import Integer, cast, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.constants import (
    BASE_LUCHIKI_PER_SMILE,
    CASHBACK_RATE_PCT,
    FLAT_CHECK_ROUNDING_RUB,
    MOSCOW_TZ,
    STREAK_RESCUE_COST_LUCHIKI,
    XP_PER_ACHIEVEMENT,
    XP_PER_LEVEL,
    XP_PER_SMILE,
    get_level_title,
    get_streak_multiplier,
)
from app.db.session import AsyncSessionLocal
from app.models.achievement import Achievement, UserAchievement
from app.models.charity import CharityFund
from app.models.city import CityStat
from app.models.event_outbox import EventOutbox
from app.models.idempotency import IdempotencyRecord
from app.models.ledger import LuchikiLedger
from app.models.reward import Reward, UserReward
from app.models.terminal import Terminal
from app.models.transaction import Transaction
from app.models.user import User
from app.schemas.gamification import (
    RedeemRewardResponse,
    RewardOut,
    StreakRescueResponse,
    UserRewardOut,
)
from app.schemas.transaction import (
    SimulateTransactionRequest,
    SimulateTransactionResponse,
    TransactionOut,
    UnlockedAchievementMini,
)
from app.schemas.user import (
    AchievementOut,
    ConnectionStepsOut,
    FundMiniOut,
    ShieldSettingsOut,
    UserSummaryOut,
)
from app.services.metrics import SIMULATED_PAYMENTS
from app.services.ws_manager import BaseConnectionManager

logger = logging.getLogger("sbersmile.gamification")


def _aggregation_mode() -> str:
    return get_settings().AGGREGATION_MODE


def _record_luchiki_delta(session: AsyncSession, user_id: int, delta: int, reason: str, ref_id: int | None = None) -> None:
    if delta == 0:
        return
    session.add(LuchikiLedger(user_id=user_id, delta=delta, reason=reason, ref_id=ref_id))


def _queue_payment_processed(session: AsyncSession, payment_facts: dict) -> None:
    session.add(
        EventOutbox(
            topic="payment_processed",
            aggregate_id=int(payment_facts["transaction_id"]),
            payload_json=json.dumps(payment_facts),
        )
    )


def _queue_city_smile(session: AsyncSession, city_id: int | None, payment_facts: dict) -> None:
    if city_id is None:
        return
    session.add(
        EventOutbox(
            topic="city_smile",
            aggregate_id=city_id,
            payload_json=json.dumps({**payment_facts, "city_id": city_id}),
        )
    )


def _queue_charity_donation(
    session: AsyncSession,
    fund_id: int | None,
    city_id: int | None,
    amount: Decimal,
    payment_facts: dict,
) -> None:
    if amount <= Decimal("0.00") or (fund_id is None and city_id is None):
        return
    session.add(
        EventOutbox(
            topic="charity_donation",
            aggregate_id=fund_id if fund_id is not None else city_id,
            payload_json=json.dumps(
                {
                    "fund_id": fund_id,
                    "city_id": city_id,
                    "amount": str(amount),
                    **payment_facts,
                }
            ),
        )
    )

async def get_user_or_404(
    session: AsyncSession, user_id: int, *, for_update: bool = False
) -> User:
    stmt = select(User).where(User.id == user_id)
    if for_update:
        stmt = stmt.with_for_update()
    user = (await session.execute(stmt)).scalar_one_or_none()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Пользователь с id={user_id} не найден",
        )
    return user

def _ensure_monthly_period(user: User, now: datetime) -> None:
    current_period = now.astimezone(MOSCOW_TZ).strftime("%Y-%m")
    if user.charity_monthly_period != current_period:
        user.charity_monthly_period = current_period
        user.charity_monthly_spent = Decimal("0.00")

def _calculate_raw_rounding(amount: Decimal) -> Decimal:
    normalized = amount.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    remainder = normalized % Decimal("10.00")
    if remainder == Decimal("0.00"):
        return FLAT_CHECK_ROUNDING_RUB
    return (Decimal("10.00") - remainder).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

def _calculate_cashback_charity(user: User, amount: Decimal) -> Decimal:
    pct = int(getattr(user, "charity_cashback_percent", 0) or 0)
    if pct <= 0:
        return Decimal("0.00")
    normalized = amount.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    cashback_rub = (normalized * CASHBACK_RATE_PCT / Decimal("100")).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )
    return (cashback_rub * Decimal(pct) / Decimal("100")).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )


def _calculate_allowed_rounding(user: User, amount: Decimal) -> Decimal:
    return _calculate_cashback_charity(user, amount)

def _sync_level(user: User) -> None:
    user.level = 1 + (user.xp // XP_PER_LEVEL)

def _smile_share_pct(user: User) -> float:
    if user.total_transactions_count <= 0:
        return 0.0
    return round((user.total_smiles_count / user.total_transactions_count) * 100, 1)

async def _resolve_charity_targets(
    session: AsyncSession, user: User
) -> tuple[CharityFund | None, CityStat | None]:
    fund = await session.get(CharityFund, user.selected_fund_id) if user.selected_fund_id else None
    if fund is None or not fund.is_active:
        fund = await session.scalar(
            select(CharityFund).where(CharityFund.is_active.is_(True)).order_by(CharityFund.id)
        )
        if fund is not None:
            user.selected_fund_id = fund.id

    city = await session.scalar(select(CityStat).where(CityStat.code == user.city_code))
    return fund, city

async def _advance_city_on_smile(city_id: int | None) -> None:
    if city_id is None:
        return
    try:
        async with AsyncSessionLocal() as session:
            result = await session.execute(
                update(CityStat)
                .where(CityStat.id == city_id)
                .values(
                    total_smiles=CityStat.total_smiles + 1,
                    smiles_per_1000=CityStat.smiles_per_1000 + Decimal("0.10"),
                )
                .returning(CityStat.total_smiles, CityStat.goal_smiles)
            )
            row = result.one()
            if row.goal_smiles > 0:
                pct = (
                    Decimal(row.total_smiles) * Decimal("100") / Decimal(row.goal_smiles)
                ).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
                await session.execute(
                    update(CityStat)
                    .where(CityStat.id == city_id)
                    .values(goal_progress_pct=min(Decimal("100.00"), pct))
                )
            await session.commit()
    except Exception as exc:
        logger.warning("Не удалось обновить счётчики города id=%s: %s", city_id, exc)

async def _add_charity_amounts(
    fund_id: int | None, city_id: int | None, amount: Decimal
) -> None:
    if amount <= Decimal("0.00") or (fund_id is None and city_id is None):
        return
    try:
        async with AsyncSessionLocal() as session:
            if fund_id is not None:
                await session.execute(
                    update(CharityFund)
                    .where(CharityFund.id == fund_id)
                    .values(total_collected_rub=CharityFund.total_collected_rub + amount)
                )
            if city_id is not None:
                await session.execute(
                    update(CityStat)
                    .where(CityStat.id == city_id)
                    .values(total_charity_rub=CityStat.total_charity_rub + amount)
                )
            await session.commit()
    except Exception as exc:
        logger.warning("Не удалось зачислить %s ₽ в фонд/город: %s", amount, exc)

async def _stored_idempotent_response(
    session: AsyncSession, user_id: int, key: str
) -> SimulateTransactionResponse | None:
    record = await session.scalar(
        select(IdempotencyRecord).where(
            IdempotencyRecord.key == key,
            IdempotencyRecord.user_id == user_id,
        )
    )
    if record is None:
        return None
    return SimulateTransactionResponse.model_validate_json(record.response_json)

def _is_coffee_purchase(merchant_category: str, merchant_name: str) -> bool:
    return merchant_category == "coffee" or "кофе" in merchant_name.lower()


def _week_start(d: date) -> date:
    return d - timedelta(days=d.weekday())


def _effective_streak(user: User, today: date) -> int:
    if user.streak_count <= 0:
        return 0
    if user.last_smile_date is None:
        return user.streak_count
    prev_week_start = _week_start(today) - timedelta(days=7)
    if _week_start(user.last_smile_date) >= prev_week_start:
        return user.streak_count
    return 0


async def evaluate_achievements(session: AsyncSession, user: User) -> list[UnlockedAchievementMini]:
    achievements = list(
        await session.scalars(select(Achievement).order_by(Achievement.sort_order, Achievement.id))
    )
    existing_rows = list(
        await session.scalars(
            select(UserAchievement).where(UserAchievement.user_id == user.id)
        )
    )
    by_ach_id = {row.achievement_id: row for row in existing_rows}

    coffee_smiles = user.coffee_smiles_count
    progress_map: dict[str, int] = {
        "first_smile": min(1, user.total_smiles_count),
        "frost_smile": user.total_smiles_count,
        "streak_5": max(_effective_streak(user, datetime.now(MOSCOW_TZ).date()), user.max_streak),
        "kind_heart": int(user.total_charity_contributed),
        "coffee_ambassador": coffee_smiles,
        "city_defender": user.total_smiles_count,
    }

    now = datetime.now(timezone.utc)
    newly_unlocked: list[UnlockedAchievementMini] = []

    for ach in achievements:
        ua = by_ach_id.get(ach.id)
        if ua is None:
            ua = UserAchievement(
                user_id=user.id,
                achievement_id=ach.id,
                progress_value=0,
                unlocked=False,
            )
            session.add(ua)
            by_ach_id[ach.id] = ua

        current_val = progress_map.get(ach.code, ua.progress_value)
        ua.progress_value = min(ach.target_value, max(ua.progress_value, current_val))

        if not ua.unlocked and current_val >= ach.target_value:
            ua.unlocked = True
            ua.unlocked_at = now
            await session.flush()
            if ach.luchiki_reward > 0:
                await session.execute(
                    update(User)
                    .where(User.id == user.id)
                    .values(
                        luchiki_balance=User.luchiki_balance + ach.luchiki_reward,
                        total_luchiki_earned=User.total_luchiki_earned + ach.luchiki_reward,
                    )
                    .execution_options(synchronize_session=False)
                )
                session.add(
                    LuchikiLedger(
                        user_id=user.id,
                        delta=ach.luchiki_reward,
                        reason="achievement",
                        ref_id=ua.id,
                    )
                )
            await session.execute(
                update(User)
                .where(User.id == user.id)
                .values(
                    xp=User.xp + XP_PER_ACHIEVEMENT,
                    level=1 + cast((User.xp + XP_PER_ACHIEVEMENT) / XP_PER_LEVEL, Integer),
                )
                .execution_options(synchronize_session=False)
            )
            newly_unlocked.append(
                UnlockedAchievementMini(
                    code=ach.code,
                    title=ach.title,
                    luchiki_reward=ach.luchiki_reward,
                )
            )

    return newly_unlocked

async def build_user_summary(session: AsyncSession, user: User) -> UserSummaryOut:
    now = datetime.now(timezone.utc)
    _ensure_monthly_period(user, now)

    city = await session.scalar(select(CityStat).where(CityStat.code == user.city_code))
    fund = await session.get(CharityFund, user.selected_fund_id) if user.selected_fund_id else None

    live_streak = _effective_streak(user, datetime.now(MOSCOW_TZ).date())
    effective_streak = max(1, live_streak)
    multiplier = float(get_streak_multiplier(effective_streak))
    streak_at_risk = user.streak_at_risk or (
        user.streak_count > 0 and live_streak == 0
    )
    remaining_charity = max(Decimal("0.00"), user.charity_monthly_limit - user.charity_monthly_spent)

    return UserSummaryOut(
        id=user.id,
        phone=user.phone,
        full_name=user.full_name,
        avatar_initials=user.avatar_initials,
        city_code=user.city_code,
        city_name=city.name if city else user.city_code,
        has_biometry=user.has_biometry,
        biometrics_status=user.biometrics_status,
        onboarding_branch=user.onboarding_branch,
        onboarding_completed=user.onboarding_completed,
        onboarding_bonus_awarded=user.onboarding_bonus_awarded,
        connection_steps=ConnectionStepsOut(
            step_gosuslugi_biometry=user.step_gosuslugi_biometry,
            step_sbol_linked=user.step_sbol_linked,
            step_first_payment=user.step_first_payment,
        ),
        streak_count=live_streak,
        max_streak=user.max_streak,
        streak_multiplier=multiplier,
        streak_freezes=user.streak_freezes,
        streak_at_risk=streak_at_risk,
        luchiki_balance=user.luchiki_balance,
        total_luchiki_earned=user.total_luchiki_earned,
        xp=user.xp,
        level=user.level,
        level_title=get_level_title(user.level),
        xp_in_level=user.xp % XP_PER_LEVEL,
        xp_for_next_level=XP_PER_LEVEL,
        raffle_tickets=user.raffle_tickets,
        total_smiles_count=user.total_smiles_count,
        total_transactions_count=user.total_transactions_count,
        smile_share_pct=_smile_share_pct(user),
        charity_rounding_enabled=user.charity_cashback_percent > 0,
        charity_cashback_percent=int(user.charity_cashback_percent),
        cashback_rate_pct=int(CASHBACK_RATE_PCT),
        charity_monthly_spent=float(user.charity_monthly_spent),
        charity_monthly_limit=float(user.charity_monthly_limit),
        charity_monthly_remaining=float(remaining_charity),
        total_charity_contributed=float(user.total_charity_contributed),
        selected_fund=(
            FundMiniOut(
                id=fund.id,
                name=fund.name,
                icon_emoji=fund.icon_emoji,
                accent_color=fund.accent_color,
            )
            if fund
            else None
        ),
        pinless_limit_rub=user.pinless_limit_rub,
        a11y_large_font=user.a11y_large_font,
        shield=ShieldSettingsOut(
            has_biometry=user.has_biometry,
            biometrics_status=user.biometrics_status,
            pinless_limit_rub=user.pinless_limit_rub,
            notifications_enabled=user.shield_notifications_enabled,
            anti_spoofing_enabled=user.shield_anti_spoofing_enabled,
        ),
    )

def serialize_transaction(tx: Transaction) -> TransactionOut:
    return TransactionOut(
        id=tx.id,
        terminal_id=tx.terminal_id,
        merchant_name=tx.merchant_name,
        merchant_category=tx.merchant_category,
        city_code=tx.city_code,
        amount=float(tx.amount),
        method=tx.method,
        has_smile_terminal=tx.has_smile_terminal,
        luchiki_earned=tx.luchiki_earned,
        bonus_luchiki=tx.bonus_luchiki,
        missed_luchiki=tx.missed_luchiki,
        streak_before=tx.streak_before,
        streak_after=tx.streak_after,
        multiplier_applied=float(tx.multiplier_applied),
        charity_rounding_rub=float(tx.charity_rounding_rub),
        missed_charity_rub=float(tx.missed_charity_rub),
        streak_status=tx.streak_status,
        created_at=tx.created_at,
    )

async def get_user_achievements(session: AsyncSession, user_id: int) -> list[AchievementOut]:
    achievements = list(
        await session.scalars(select(Achievement).order_by(Achievement.sort_order, Achievement.id))
    )
    user_rows = list(
        await session.scalars(select(UserAchievement).where(UserAchievement.user_id == user_id))
    )
    by_ach = {row.achievement_id: row for row in user_rows}

    result: list[AchievementOut] = []
    for ach in achievements:
        ua = by_ach.get(ach.id)
        result.append(
            AchievementOut(
                id=ach.id,
                code=ach.code,
                title=ach.title,
                description=ach.description,
                icon_name=ach.icon_name,
                category=ach.category,
                target_value=ach.target_value,
                progress_value=ua.progress_value if ua else 0,
                luchiki_reward=ach.luchiki_reward,
                unlocked=ua.unlocked if ua else False,
                unlocked_at=ua.unlocked_at if ua else None,
            )
        )
    return result

async def simulate_payment(
    session: AsyncSession,
    payload: SimulateTransactionRequest,
    ws_manager: BaseConnectionManager,
) -> SimulateTransactionResponse:
    if payload.idempotency_key:
        stored = await _stored_idempotent_response(
            session, payload.user_id, payload.idempotency_key
        )
        if stored is not None:
            return stored

    user = await get_user_or_404(session, payload.user_id, for_update=True)
    now = datetime.now(timezone.utc)
    _ensure_monthly_period(user, now)

    terminal: Terminal | None = None
    if payload.terminal_id is not None:
        terminal = await session.get(Terminal, payload.terminal_id)
        if terminal is None or not terminal.is_active:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Терминал с id={payload.terminal_id} не найден",
            )

    merchant_name = (
        terminal.name
        if terminal is not None
        else (payload.merchant_name or "Терминал Сбера")
    )
    merchant_category = (
        terminal.category
        if terminal is not None
        else (payload.merchant_category or "retail")
    )
    partner_bonus = terminal.bonus_luchiki if terminal is not None else 0

    if user.biometrics_status == "pending_ebs" and (
        user.biometrics_requested_at is None
        or (now - user.biometrics_requested_at).total_seconds()
        >= get_settings().EBS_VERIFICATION_SECONDS
    ):
        user.has_biometry = True
        user.biometrics_status = "active"
        user.biometrics_requested_at = user.biometrics_requested_at or now
        user.step_gosuslugi_biometry = True
        user.step_sbol_linked = True

    if payload.method == "smile" and (
        not user.has_biometry or user.biometrics_status in {"paused", "none"}
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Оплата улыбкой приостановлена или биометрия не подключена в Настройках",
        )

    if payload.method == "smile" and payload.amount > Decimal(user.pinless_limit_rub):
        if not payload.pin_code:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "PIN_REQUIRED",
                    "message": f"Сумма превышает лимит без ПИН-кода ({user.pinless_limit_rub} ₽) — введите код подтверждения",
                    "pinless_limit_rub": int(user.pinless_limit_rub),
                },
            )
        if payload.pin_code.strip() != "1234":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "INVALID_PIN",
                    "message": "Неверный ПИН-код (демо-код: 1234)",
                    "pinless_limit_rub": int(user.pinless_limit_rub),
                },
            )

    today_msk = datetime.now(MOSCOW_TZ).date()
    streak_before = _effective_streak(user, today_msk)
    base_luchiki = 0
    applied_bonus = 0
    luchiki_earned = 0
    missed_luchiki = 0
    charity_rounding = Decimal("0.00")
    missed_charity = Decimal("0.00")
    multiplier = Decimal("1.0")
    streak_status = "unchanged"
    unlocked_achievements: list[UnlockedAchievementMini] = []

    user.total_transactions_count += 1
    fund: CharityFund | None = None
    city: CityStat | None = None

    same_week_smile = (
        user.last_smile_date is not None
        and _week_start(user.last_smile_date) == _week_start(today_msk)
    )

    if payload.method == "smile":
        if same_week_smile and streak_before > 0:
            streak_status = "unchanged"
            user.streak_count = max(user.streak_count, streak_before)
        else:
            user.streak_count = streak_before + 1
            streak_status = "incremented"
        user.max_streak = max(user.max_streak, user.streak_count)
        user.streak_at_risk = False
        user.last_smile_at = now
        user.last_smile_date = today_msk
        user.total_smiles_count += 1
        user.step_first_payment = True
        if _is_coffee_purchase(merchant_category, merchant_name):
            user.coffee_smiles_count += 1

        multiplier = get_streak_multiplier(user.streak_count)
        base_luchiki = round(BASE_LUCHIKI_PER_SMILE * float(multiplier))
        applied_bonus = partner_bonus
        luchiki_earned = base_luchiki + applied_bonus

        user.luchiki_balance += luchiki_earned
        user.total_luchiki_earned += luchiki_earned
        user.xp += XP_PER_SMILE
        _sync_level(user)

        charity_rounding = _calculate_allowed_rounding(user, payload.amount)
        fund, city = await _resolve_charity_targets(session, user)
        if charity_rounding > Decimal("0.00"):
            user.charity_monthly_spent += charity_rounding
            user.total_charity_contributed += charity_rounding
    else:
        if payload.has_smile_terminal:
            potential_streak = streak_before if same_week_smile and streak_before > 0 else streak_before + 1
            multiplier = get_streak_multiplier(max(1, potential_streak))
            missed_luchiki = round(BASE_LUCHIKI_PER_SMILE * float(multiplier)) + partner_bonus
            missed_charity = _calculate_allowed_rounding(user, payload.amount)
            if streak_before > 0 and not same_week_smile:
                user.streak_at_risk = True
                streak_status = "at_risk"
        fund = await session.get(CharityFund, user.selected_fund_id) if user.selected_fund_id else None
        city = await session.scalar(select(CityStat).where(CityStat.code == user.city_code))

    streak_after = user.streak_count if payload.method == "smile" else streak_before

    tx = Transaction(
        user_id=user.id,
        terminal_id=terminal.id if terminal else None,
        fund_id=fund.id if fund else user.selected_fund_id,
        merchant_name=merchant_name,
        merchant_category=merchant_category,
        city_code=user.city_code,
        amount=payload.amount,
        method=payload.method,
        has_smile_terminal=payload.has_smile_terminal,
        luchiki_earned=luchiki_earned,
        bonus_luchiki=applied_bonus,
        missed_luchiki=missed_luchiki,
        streak_before=streak_before,
        streak_after=streak_after,
        multiplier_applied=multiplier,
        charity_rounding_rub=charity_rounding,
        missed_charity_rub=missed_charity,
        streak_status=streak_status,
        created_at=now,
    )
    session.add(tx)
    await session.flush()

    if payload.method == "smile":
        if _aggregation_mode() == "worker":
            session.add(
                EventOutbox(
                    topic="achievements_evaluate",
                    aggregate_id=user.id,
                    payload_json=json.dumps({"user_id": user.id}),
                )
            )
            unlocked_achievements = []
        else:
            unlocked_achievements = await evaluate_achievements(session, user)
        await session.flush()
        _record_luchiki_delta(session, user.id, luchiki_earned, "payment", ref_id=tx.id)
        await session.flush()
        await session.refresh(user)

    smile_share = _smile_share_pct(user)
    fund_name = fund.name if fund else None

    response = SimulateTransactionResponse(
        transaction_id=tx.id,
        terminal_id=tx.terminal_id,
        method=payload.method,
        status="approved",
        merchant_name=merchant_name,
        amount=float(payload.amount),
        has_smile_terminal=payload.has_smile_terminal,
        luchiki_earned=luchiki_earned,
        base_luchiki=base_luchiki,
        bonus_luchiki=applied_bonus,
        luchiki_balance=user.luchiki_balance,
        multiplier_applied=float(multiplier),
        streak_before=streak_before,
        streak_after=streak_after,
        streak_status=streak_status,
        streak_at_risk=user.streak_at_risk,
        streak_freezes=user.streak_freezes,
        charity_rounding_rub=float(charity_rounding),
        charity_monthly_spent=float(user.charity_monthly_spent),
        charity_monthly_limit=float(user.charity_monthly_limit),
        fund_name=fund_name,
        missed_luchiki=missed_luchiki,
        missed_charity_rub=float(missed_charity),
        rescue_cost_luchiki=STREAK_RESCUE_COST_LUCHIKI,
        xp=user.xp,
        level=user.level,
        smile_share_pct=smile_share,
        step_first_payment=user.step_first_payment,
        unlocked_achievements=unlocked_achievements,
    )

    if payload.idempotency_key:
        session.add(
            IdempotencyRecord(
                key=payload.idempotency_key,
                user_id=user.id,
                response_json=response.model_dump_json(),
            )
        )

    if _aggregation_mode() == "worker":
        payment_facts = {
            "user_id": user.id,
            "method": payload.method,
            "amount": float(payload.amount),
            "luchiki_earned": luchiki_earned,
            "charity_rub": float(charity_rounding),
            "transaction_id": response.transaction_id,
            "terminal_id": payload.terminal_id,
            "city_code": city.code if city is not None else None,
        }
        _queue_payment_processed(session, payment_facts)
        if payload.method == "smile":
            _queue_city_smile(session, city.id if city is not None else None, payment_facts)
            _queue_charity_donation(
                session,
                fund.id if fund is not None else None,
                city.id if city is not None else None,
                charity_rounding,
                payment_facts,
            )

    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        if payload.idempotency_key:
            stored = await _stored_idempotent_response(
                session, payload.user_id, payload.idempotency_key
            )
            if stored is not None:
                return stored
        raise

    SIMULATED_PAYMENTS.labels(method=payload.method, status="approved").inc()

    ws_payload = response.model_dump()
    ws_payload.pop("status", None)
    ws_payload["city_code"] = user.city_code
    ws_payload["city_smiles_per_1000"] = float(city.smiles_per_1000) if city else 0.0
    await ws_manager.send_event(user.id, "payment_processed", ws_payload)

    if payload.method == "smile" and _aggregation_mode() != "worker":
        await _advance_city_on_smile(city.id if city is not None else None)
        await _add_charity_amounts(
            fund.id if fund is not None else None,
            city.id if city is not None else None,
            charity_rounding,
        )

    return response

async def redeem_reward(
    session: AsyncSession,
    user_id: int,
    reward_id: int,
) -> RedeemRewardResponse:
    user = await get_user_or_404(session, user_id, for_update=True)
    reward = await session.get(Reward, reward_id)
    if reward is None or not reward.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Награда не найдена в Лукошке",
        )

    spend = (
        update(User)
        .where(User.id == user.id, User.luchiki_balance >= reward.cost_luchiki)
        .values(luchiki_balance=User.luchiki_balance - reward.cost_luchiki)
        .execution_options(synchronize_session=False)
    )
    spend_result = await session.execute(spend)
    if spend_result.rowcount == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Недостаточно Лучиков: нужно {reward.cost_luchiki}, "
                f"доступно {user.luchiki_balance}"
            ),
        )

    promo_code: str | None = None
    metadata: dict = {"partner": reward.partner_name}
    boost_fund_id: int | None = None
    boost_city_id: int | None = None

    if reward.reward_type == "raffle_ticket":
        await session.execute(
            update(User)
            .where(User.id == user.id)
            .values(raffle_tickets=User.raffle_tickets + 1)
            .execution_options(synchronize_session=False)
        )
        promo_code = f"ICE-{secrets.randbelow(900000) + 100000}"
    elif reward.reward_type == "streak_freeze":
        freeze_delta = 2 if reward.code == "streak_freeze_pack_2" else 1
        await session.execute(
            update(User)
            .where(User.id == user.id)
            .values(streak_freezes=User.streak_freezes + freeze_delta)
            .execution_options(synchronize_session=False)
        )
    elif reward.reward_type == "promocode":
        title_lower = reward.title.lower()
        if "самокат" in title_lower:
            prefix = "SMK"
        elif "кофе" in title_lower:
            prefix = "COFFEE"
        elif "okko" in title_lower:
            prefix = "OKKO"
        else:
            prefix = "PRIME"
        promo_code = f"{prefix}-{secrets.token_hex(3).upper()}"
    elif reward.reward_type == "charity_boost":
        fund, city = await _resolve_charity_targets(session, user)
        metadata["fund_name"] = fund.name if fund else None
        metadata["fund_id"] = fund.id if fund else None
        metadata["city_id"] = city.id if city else None
        metadata["charity_amount_rub"] = str(reward.charity_amount_rub)
        if reward.charity_amount_rub > Decimal("0.00"):
            await session.execute(
                update(User)
                .where(User.id == user.id)
                .values(
                    total_charity_contributed=User.total_charity_contributed
                    + reward.charity_amount_rub
                )
                .execution_options(synchronize_session=False)
            )
        boost_fund_id = fund.id if fund is not None else None
        boost_city_id = city.id if city is not None else None

    user_reward = UserReward(
        user_id=user.id,
        reward_id=reward.id,
        title=reward.title,
        reward_type=reward.reward_type,
        cost_luchiki=reward.cost_luchiki,
        promo_code=promo_code,
        status="active",
        metadata_json=metadata,
    )
    session.add(user_reward)
    await session.flush()
    _record_luchiki_delta(session, user.id, -reward.cost_luchiki, "redeem", ref_id=user_reward.id)

    if _aggregation_mode() == "worker":
        session.add(
            EventOutbox(
                topic="achievements_evaluate",
                aggregate_id=user.id,
                payload_json=json.dumps({"user_id": user.id}),
            )
        )
        if boost_fund_id is not None or boost_city_id is not None:
            _queue_charity_donation(
                session,
                boost_fund_id,
                boost_city_id,
                reward.charity_amount_rub,
                {"user_id": user.id, "source": "charity_boost", "user_reward_id": user_reward.id},
            )
    else:
        await session.refresh(user)
        await evaluate_achievements(session, user)
    await session.commit()
    await session.refresh(user_reward)
    await session.refresh(user)

    if _aggregation_mode() != "worker" and (boost_fund_id is not None or boost_city_id is not None):
        await _add_charity_amounts(
            boost_fund_id, boost_city_id, reward.charity_amount_rub
        )

    return RedeemRewardResponse(
        user_reward_id=user_reward.id,
        reward_type=reward.reward_type,
        title=reward.title,
        promo_code=promo_code,
        luchiki_spent=reward.cost_luchiki,
        luchiki_balance=user.luchiki_balance,
        streak_freezes=user.streak_freezes,
        raffle_tickets=user.raffle_tickets,
        total_charity_contributed=user.total_charity_contributed,
    )

async def rescue_streak(
    session: AsyncSession,
    user_id: int,
    action: str,
    ws_manager: BaseConnectionManager,
) -> StreakRescueResponse:
    user = await get_user_or_404(session, user_id, for_update=True)
    today_msk = datetime.now(MOSCOW_TZ).date()
    prev_week_start = _week_start(today_msk) - timedelta(days=7)
    live_streak = _effective_streak(user, today_msk)
    effective_at_risk = user.streak_at_risk or (user.streak_count > 0 and live_streak == 0)

    if not effective_at_risk:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Стрик не находится под угрозой сброса",
        )

    restored_date = (
        prev_week_start
        if user.last_smile_date is None or _week_start(user.last_smile_date) < prev_week_start
        else user.last_smile_date
    )

    if action == "use_freeze":
        spend = (
            update(User)
            .where(User.id == user.id, User.streak_freezes > 0)
            .values(
                streak_freezes=User.streak_freezes - 1,
                streak_at_risk=False,
                last_smile_date=restored_date,
            )
            .execution_options(synchronize_session=False)
        )
        spend_result = await session.execute(spend)
        if spend_result.rowcount == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Нет доступных заморозок стрика. Используйте Лучики или купите заморозку в Лукошке.",
            )
        result_status = "frozen_with_item"
    elif action == "pay_luchiki":
        spend = (
            update(User)
            .where(User.id == user.id, User.luchiki_balance >= STREAK_RESCUE_COST_LUCHIKI)
            .values(
                luchiki_balance=User.luchiki_balance - STREAK_RESCUE_COST_LUCHIKI,
                streak_at_risk=False,
                last_smile_date=restored_date,
            )
            .execution_options(synchronize_session=False)
        )
        spend_result = await session.execute(spend)
        if spend_result.rowcount == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Недостаточно Лучиков для спасения стрика: нужно {STREAK_RESCUE_COST_LUCHIKI}, "
                    f"доступно {user.luchiki_balance}"
                ),
            )
        _record_luchiki_delta(session, user.id, -STREAK_RESCUE_COST_LUCHIKI, "streak_rescue")
        result_status = "rescued_with_luchiki"
    else:
        user.streak_count = 0
        user.streak_at_risk = False
        user.last_smile_date = None
        result_status = "reset"

    await session.commit()
    await session.refresh(user)

    await ws_manager.send_event(
        user.id,
        "streak_updated",
        {
            "status": result_status,
            "streak_count": user.streak_count,
            "streak_freezes": user.streak_freezes,
            "streak_at_risk": user.streak_at_risk,
            "luchiki_balance": user.luchiki_balance,
        },
    )

    return StreakRescueResponse(
        status=result_status,
        streak_count=user.streak_count,
        streak_freezes=user.streak_freezes,
        streak_at_risk=user.streak_at_risk,
        luchiki_balance=user.luchiki_balance,
    )

def serialize_reward(reward: Reward) -> RewardOut:
    return RewardOut(
        id=reward.id,
        code=reward.code,
        title=reward.title,
        subtitle=reward.subtitle,
        partner_name=reward.partner_name,
        reward_type=reward.reward_type,
        cost_luchiki=reward.cost_luchiki,
        charity_amount_rub=float(reward.charity_amount_rub),
        badge_text=reward.badge_text,
        icon_name=reward.icon_name,
    )

def serialize_user_reward(item: UserReward) -> UserRewardOut:
    return UserRewardOut(
        id=item.id,
        reward_id=item.reward_id,
        title=item.title,
        reward_type=item.reward_type,
        cost_luchiki=item.cost_luchiki,
        promo_code=item.promo_code,
        status=item.status,
        redeemed_at=item.redeemed_at,
    )
