from datetime import datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import delete, func, select

from app.core.cities import EXTRA_CITIES_BASELINE_CHARITY, EXTRA_CITIES_BASELINE_SMILES
from app.core.config import get_settings
from app.db.session import AsyncSessionLocal
from app.models.charity import CharityFund
from app.models.city import CityStat
from app.models.idempotency import IdempotencyRecord
from app.models.ledger import LuchikiLedger
from app.models.reward import Reward, UserReward
from app.models.transaction import Transaction
from app.models.user import User

SEED_BASELINE_CITIES_SMILES = {
    "yakutsk": 52400 - 4,
    "kazan": 173400,
    "ekaterinburg": 184200,
    "novosibirsk": 176500,
    "moscow": 1264000,
    **EXTRA_CITIES_BASELINE_SMILES,
}
SEED_BASELINE_CITIES_CHARITY = {
    "yakutsk": Decimal("222000.00") - Decimal("34.00"),
    "kazan": Decimal("684500.00"),
    "ekaterinburg": Decimal("712300.00"),
    "novosibirsk": Decimal("645000.00"),
    "moscow": Decimal("4920000.00"),
    **EXTRA_CITIES_BASELINE_CHARITY,
}
SEED_BASELINE_FUNDS_CHARITY = {
    1: Decimal("222000.00") - Decimal("34.00"),
    2: Decimal("315000.00"),
    3: Decimal("196000.00"),
}
SEED_BASELINE_USER_BALANCE = {1: 85, 2: 0}

IDEMPOTENCY_RETENTION_HOURS = 48


def _demo_baselines_enabled() -> bool:
    settings = get_settings()
    return settings.ENVIRONMENT == "development" or settings.SEED_DEMO_DATA


async def _expected_aggregates(session) -> dict:
    demo = _demo_baselines_enabled()
    baseline_smiles = SEED_BASELINE_CITIES_SMILES if demo else {}
    baseline_city_charity = SEED_BASELINE_CITIES_CHARITY if demo else {}
    baseline_fund_charity = SEED_BASELINE_FUNDS_CHARITY if demo else {}

    city_code_by_id = dict(
        (await session.execute(select(CityStat.id, CityStat.code))).all()
    )

    expected_smiles = dict(
        (await session.execute(
            select(Transaction.city_code, func.count(Transaction.id))
            .where(Transaction.method == "smile")
            .group_by(Transaction.city_code)
        )).all()
    )
    expected_charity_city = dict(
        (await session.execute(
            select(Transaction.city_code, func.coalesce(func.sum(Transaction.charity_rounding_rub), 0))
            .group_by(Transaction.city_code)
        )).all()
    )
    expected_funds = dict(
        (await session.execute(
            select(Transaction.fund_id, func.coalesce(func.sum(Transaction.charity_rounding_rub), 0))
            .where(Transaction.fund_id.is_not(None))
            .group_by(Transaction.fund_id)
        )).all()
    )

    charity_boosts = list(
        (await session.execute(
            select(UserReward, Reward.charity_amount_rub, User.city_code)
            .outerjoin(Reward, Reward.id == UserReward.reward_id)
            .join(User, User.id == UserReward.user_id)
            .where(UserReward.reward_type == "charity_boost")
        )).all()
    )
    boost_by_fund: dict[int, Decimal] = {}
    boost_by_city: dict[str, Decimal] = {}
    for reward_row, charity_amount, fallback_city_code in charity_boosts:
        metadata = reward_row.metadata_json or {}
        raw_amount = charity_amount if charity_amount is not None else metadata.get("charity_amount_rub", "0")
        amount = Decimal(str(raw_amount))
        fund_id = metadata.get("fund_id")
        if isinstance(fund_id, int):
            boost_by_fund[fund_id] = boost_by_fund.get(fund_id, Decimal("0")) + amount
        meta_city_id = metadata.get("city_id")
        boost_city_code = (
            city_code_by_id.get(meta_city_id)
            if isinstance(meta_city_id, int)
            else None
        ) or fallback_city_code
        if boost_city_code:
            boost_by_city[boost_city_code] = boost_by_city.get(boost_city_code, Decimal("0")) + amount

    all_smile_cities = set(baseline_smiles) | set(expected_smiles)
    all_charity_cities = set(baseline_city_charity) | set(expected_charity_city) | set(boost_by_city)
    all_funds = set(baseline_fund_charity) | set(expected_funds) | set(boost_by_fund)

    return {
        "smiles": {
            city_code: baseline_smiles.get(city_code, 0) + int(expected_smiles.get(city_code, 0))
            for city_code in all_smile_cities
        },
        "city_charity": {
            city_code: baseline_city_charity.get(city_code, Decimal("0"))
            + Decimal(expected_charity_city.get(city_code, 0))
            + boost_by_city.get(city_code, Decimal("0"))
            for city_code in all_charity_cities
        },
        "fund_charity": {
            fund_id: baseline_fund_charity.get(fund_id, Decimal("0"))
            + Decimal(expected_funds.get(fund_id, 0))
            + boost_by_fund.get(fund_id, Decimal("0"))
            for fund_id in all_funds
        },
    }


async def run_reconciliation(session=None) -> list[str]:
    issues: list[str] = []
    baseline_user_balance = SEED_BASELINE_USER_BALANCE if _demo_baselines_enabled() else {}

    async def _check(db) -> list[str]:
        expected = await _expected_aggregates(db)

        cities = list(await db.scalars(select(CityStat)))
        for city in cities:
            expected_smiles_city = expected["smiles"].get(city.code, 0)
            if city.total_smiles != expected_smiles_city:
                issues.append(
                    f"город {city.code}: total_smiles={city.total_smiles}, ожидалось {expected_smiles_city}"
                )
            city_expected = expected["city_charity"].get(city.code, Decimal("0"))
            if Decimal(city.total_charity_rub) != city_expected:
                issues.append(
                    f"город {city.code}: total_charity_rub={city.total_charity_rub}, ожидалось {city_expected}"
                )

        funds = list(await db.scalars(select(CharityFund)))
        for fund in funds:
            fund_expected = expected["fund_charity"].get(fund.id, Decimal("0"))
            if Decimal(fund.total_collected_rub) != fund_expected:
                issues.append(
                    f"фонд id={fund.id}: total_collected_rub={fund.total_collected_rub}, ожидалось {fund_expected}"
                )

        ledger_sums = dict(
            (await db.execute(
                select(LuchikiLedger.user_id, func.coalesce(func.sum(LuchikiLedger.delta), 0))
                .group_by(LuchikiLedger.user_id)
            )).all()
        )
        users = (await db.execute(select(User.id, User.luchiki_balance))).all()
        for user_id, balance in users:
            ledger_sum = int(ledger_sums.get(user_id, 0))
            baseline = baseline_user_balance.get(user_id, 0)
            if balance != baseline + ledger_sum:
                issues.append(
                    f"юзер id={user_id}: баланс={balance}, ожидалось {baseline + ledger_sum} (сид {baseline} + леджер {ledger_sum})"
                )
        return issues

    if session is not None:
        return await _check(session)
    async with AsyncSessionLocal() as own_session:
        return await _check(own_session)


async def repair_aggregates() -> list[str]:
    fixed: list[str] = []
    async with AsyncSessionLocal() as session:
        expected = await _expected_aggregates(session)
        cities = list(await session.scalars(select(CityStat)))
        for city in cities:
            wanted_smiles = expected["smiles"].get(city.code, 0)
            wanted_charity = expected["city_charity"].get(city.code, Decimal("0"))
            if city.total_smiles != wanted_smiles:
                delta_smiles = wanted_smiles - city.total_smiles
                city.total_smiles = wanted_smiles
                city.smiles_per_1000 = max(
                    Decimal("0.00"),
                    Decimal(city.smiles_per_1000) + Decimal("0.10") * delta_smiles,
                )
                fixed.append(f"город {city.code}: total_smiles -> {wanted_smiles}")
            if Decimal(city.total_charity_rub) != wanted_charity:
                city.total_charity_rub = wanted_charity
                fixed.append(f"город {city.code}: total_charity_rub -> {wanted_charity}")
            if city.goal_smiles > 0:
                pct = min(
                    Decimal("100.00"),
                    (
                        Decimal(city.total_smiles) * Decimal("100") / Decimal(city.goal_smiles)
                    ).quantize(Decimal("0.01")),
                )
                city.goal_progress_pct = pct

        funds = list(await session.scalars(select(CharityFund)))
        for fund in funds:
            fund_expected = expected["fund_charity"].get(fund.id, Decimal("0"))
            if Decimal(fund.total_collected_rub) != fund_expected:
                fund.total_collected_rub = fund_expected
                fixed.append(f"фонд id={fund.id}: total_collected_rub -> {fund_expected}")

        await session.commit()
    return fixed


async def cleanup_expired_idempotency() -> int:
    cutoff = datetime.now(timezone.utc) - timedelta(hours=IDEMPOTENCY_RETENTION_HOURS)
    async with AsyncSessionLocal() as session:
        result = await session.execute(
            delete(IdempotencyRecord).where(IdempotencyRecord.created_at < cutoff)
        )
        await session.commit()
        return result.rowcount or 0
