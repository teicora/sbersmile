from __future__ import annotations

import argparse
import asyncio
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import json
import logging
import math
from pathlib import Path
import random
import sys
import uuid

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from sqlalchemy import text

from app.core.config import get_settings
from app.db.session import AsyncSessionLocal, engine

logger = logging.getLogger("sbersmile.seed_analytics")

DEMO_USER_ID_START = 10_001
NUM_DEMO_USERS = 680
HISTORY_DAYS = 180
EVENTS_DAYS = 35
RNG_SEED = 20261204

CITIES = [
    ("yakutsk", 0.28),
    ("moscow", 0.26),
    ("kazan", 0.18),
    ("ekaterinburg", 0.15),
    ("novosibirsk", 0.13),
]

CATEGORIES = [
    ("coffee", 0.36, 175, 415, (5, 10)),
    ("grocery", 0.30, 310, 1790, (5, 10)),
    ("cafe", 0.22, 340, 960, (5, 10, 15)),
    ("pharmacy", 0.12, 230, 1450, (5, 10)),
]

WEEKDAY_WEIGHTS = [1.00, 1.03, 1.06, 1.08, 1.14, 0.98, 0.91]  # Mon..Sun (gentle realistic seasonality)

HOUR_WEIGHTS = [
    0.05, 0.03, 0.02, 0.02, 0.03, 0.08,
    0.25, 0.70, 1.45, 1.60, 1.15, 1.05,
    1.55, 1.65, 1.25, 0.95, 1.00, 1.35,
    1.60, 1.45, 1.05, 0.65, 0.35, 0.15,
]

PAGES = [
    ("home", 0.34),
    ("path", 0.17),
    ("map", 0.14),
    ("rewards", 0.12),
    ("charity", 0.08),
    ("profile", 0.07),
    ("guide", 0.04),
    ("notifications", 0.02),
    ("settings", 0.015),
    ("onboarding", 0.005),
]

CLICK_ACTIONS = [
    ("home", "open_story"),
    ("home", "open_path_card"),
    ("map", "filter_category"),
    ("map", "select_terminal"),
    ("rewards", "open_reward"),
    ("rewards", "redeem_reward"),
    ("charity", "select_fund"),
    ("guide", "check_ebs"),
    ("path", "claim_milestone"),
    ("profile", "open_achievements"),
]

ONBOARDING_STEPS = ["start", "biometry", "city", "fund", "completed"]


def _weighted_choice(rng: random.Random, items: list[tuple[str, float]]) -> str:
    r = rng.random()
    acc = 0.0
    for value, weight in items:
        acc += weight
        if r <= acc:
            return value
    return items[-1][0]


def _pick_hour(rng: random.Random) -> int:
    total = sum(HOUR_WEIGHTS)
    r = rng.random() * total
    acc = 0.0
    for hour, weight in enumerate(HOUR_WEIGHTS):
        acc += weight
        if r <= acc:
            return hour
    return 12


def _random_ts_on_day(
    rng: random.Random, day_start: datetime, anchor_end: datetime
) -> datetime:
    """Return a realistic timestamp on `day_start` (always <= anchor_end)."""
    if day_start.date() == anchor_end.date():
        # Spread across elapsed seconds of the current UTC day so no future timestamps exist
        elapsed_sec = max(60, int((anchor_end - day_start).total_seconds()))
        return day_start + timedelta(seconds=rng.randint(1, elapsed_sec))
    hour = _pick_hour(rng)
    return day_start.replace(
        hour=hour, minute=rng.randint(0, 59), second=rng.randint(0, 59)
    )


def _deterministic_uuid(namespace: str, key: str) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_DNS, f"sbersmile.{namespace}.{key}"))


def generate_mock_analytics(now: datetime) -> tuple[list[dict], list[dict]]:
    """Generate realistic 6-month growing payment history & 35-day product events."""
    rng = random.Random(RNG_SEED)
    anchor_end = now - timedelta(minutes=2)
    today_start = anchor_end.replace(hour=0, minute=0, second=0, microsecond=0)
    start_date = today_start - timedelta(days=HISTORY_DAYS)

    # 680 synthetic users with accelerating acquisition over 180 days
    users: list[dict] = []
    for idx in range(NUM_DEMO_USERS):
        user_id = DEMO_USER_ID_START + idx
        # Denser cohorts toward recent months -> steady MAU & DAU growth
        u = rng.random()
        cohort_day = int(HISTORY_DAYS * (u ** 0.62))
        cohort_day = min(HISTORY_DAYS, max(0, cohort_day))

        seg_roll = rng.random()
        if seg_roll < 0.28:
            segment = "power"
            base_weekly_prob = 0.90
            decay_rate = 0.018
            tx_range = (3, 6)
            smile_bias = 0.12
        elif seg_roll < 0.76:
            segment = "regular"
            base_weekly_prob = 0.74
            decay_rate = 0.036
            tx_range = (2, 4)
            smile_bias = 0.03
        else:
            segment = "casual"
            base_weekly_prob = 0.50
            decay_rate = 0.075
            tx_range = (1, 2)
            smile_bias = -0.08

        users.append(
            {
                "user_id": user_id,
                "cohort_day": cohort_day,
                "segment": segment,
                "base_weekly_prob": base_weekly_prob,
                "decay_rate": decay_rate,
                "tx_range": tx_range,
                "smile_bias": smile_bias,
                "charity_enabled": rng.random() < 0.82,
                "city_code": _weighted_choice(rng, CITIES),
            }
        )

    payments: list[dict] = []
    pay_seq = 0
    user_monthly_charity: dict[tuple[int, str], float] = {}
    user_streaks: dict[int, int] = {}

    def _make_payment(
        user: dict, day_start: datetime, *, streak: int, force_smile: bool = False
    ) -> dict:
        nonlocal pay_seq
        occurred_at = _random_ts_on_day(rng, day_start, anchor_end)
        progress = max(0.0, min(1.0, (day_start - start_date).days / HISTORY_DAYS))
        # Smooth upward smile adoption: ~34% six months ago -> ~80% today
        smile_prob = 0.34 + 0.45 * (progress ** 0.85) + user["smile_bias"]
        if streak >= 2:
            smile_prob += 0.07
        smile_prob = max(0.15, min(0.95, smile_prob))
        method = "smile" if (force_smile or rng.random() < smile_prob) else "card"

        cat_r = rng.random()
        cat_acc = 0.0
        chosen_cat = CATEGORIES[0]
        for cat in CATEGORIES:
            cat_acc += cat[1]
            if cat_r <= cat_acc:
                chosen_cat = cat
                break
        _, _, min_amt, max_amt, bonuses = chosen_cat
        raw_amt = rng.randint(min_amt, max_amt)
        if raw_amt % 10 == 0:
            raw_amt += rng.choice([1, 2, 3, 4, 6, 7, 8, 9])
        amount = float(raw_amt)

        if method == "smile":
            mult = 2.0 if streak >= 7 else (1.5 if streak >= 3 else 1.0)
            bonus = rng.choice(bonuses)
            luchiki = int(round(10 * mult)) + bonus

            ym = occurred_at.strftime("%Y-%m")
            key = (user["user_id"], ym)
            spent = user_monthly_charity.get(key, 0.0)
            if user["charity_enabled"] and spent < 100.0:
                rounding = float(10 - (raw_amt % 10))
                charity_rub = min(rounding, 100.0 - spent)
                user_monthly_charity[key] = spent + charity_rub
            else:
                charity_rub = 0.0
        else:
            luchiki = 0
            charity_rub = 0.0

        pay_seq += 1
        return {
            "event_id": f"demo-pay-{pay_seq:07d}",
            "user_id": user["user_id"],
            "method": method,
            "amount": amount,
            "luchiki_earned": luchiki,
            "charity_rub": round(charity_rub, 2),
            "city_code": user["city_code"],
            "occurred_at": occurred_at,
        }

    # Simulate user activity week by week across 180 days
    for user in users:
        cohort_start = start_date + timedelta(days=user["cohort_day"])
        max_weeks = max(1, ((today_start - cohort_start).days // 7) + 1)
        streak = 0

        for week_idx in range(max_weeks):
            if week_idx == 0:
                is_active = True
            else:
                floor = (
                    0.42
                    if user["segment"] == "power"
                    else (0.26 if user["segment"] == "regular" else 0.10)
                )
                ret_prob = floor + (user["base_weekly_prob"] - floor) * math.exp(
                    -user["decay_rate"] * week_idx
                )
                # Newer cohorts retain better thanks to gamification & streaks
                cohort_recency = user["cohort_day"] / HISTORY_DAYS
                ret_prob = min(0.96, ret_prob + 0.10 * cohort_recency)
                is_active = rng.random() < ret_prob

            if not is_active:
                streak = 0
                continue

            tx_min, tx_max = user["tx_range"]
            tx_count = rng.randint(tx_min, tx_max)
            week_had_smile = False

            for tx_i in range(tx_count):
                day_offset = 0 if (week_idx == 0 and tx_i == 0) else rng.randint(0, 6)
                tx_day = cohort_start + timedelta(days=week_idx * 7 + day_offset)
                if tx_day > today_start:
                    continue

                if not (week_idx == 0 and tx_i == 0):
                    wd_weight = WEEKDAY_WEIGHTS[tx_day.weekday()]
                    if rng.random() > min(1.0, wd_weight / 1.12):
                        continue

                row = _make_payment(user, tx_day, streak=streak)
                if row["method"] == "smile":
                    week_had_smile = True
                payments.append(row)

            if week_had_smile:
                streak += 1
            else:
                streak = 0
        user_streaks[user["user_id"]] = streak

    # Ensure today's day bucket (partial UTC day) does not show an artificial drop
    # on daily DAU / payments / Luchiki / charity charts: top up today's activity
    # smoothly above the recent 3-day average using active users.
    recent_day_counts: dict[datetime.date, int] = {}
    recent_day_users: dict[datetime.date, set[int]] = {}
    for row in payments:
        d = row["occurred_at"].date()
        if (today_start.date() - d).days <= 5:
            recent_day_counts[d] = recent_day_counts.get(d, 0) + 1
            recent_day_users.setdefault(d, set()).add(row["user_id"])

    prev_days = [today_start.date() - timedelta(days=i) for i in (1, 2, 3)]
    prev_tx_avg = sum(recent_day_counts.get(d, 0) for d in prev_days) / 3.0
    prev_dau_avg = sum(len(recent_day_users.get(d, set())) for d in prev_days) / 3.0
    target_today_tx = int(round(prev_tx_avg * 1.06))
    target_today_dau = int(round(prev_dau_avg * 1.05))

    today_users = set(recent_day_users.get(today_start.date(), set()))
    today_tx_count = recent_day_counts.get(today_start.date(), 0)
    eligible_users = [u for u in users if u["user_id"] not in today_users]
    rng.shuffle(eligible_users)

    # First bring today's DAU smoothly up to trend
    for user in eligible_users:
        if len(today_users) >= target_today_dau and today_tx_count >= target_today_tx:
            break
        row = _make_payment(
            user, today_start, streak=max(2, user_streaks.get(user["user_id"], 2))
        )
        payments.append(row)
        today_users.add(user["user_id"])
        today_tx_count += 1

    # Top up extra repeat payments today if needed
    today_user_objs = [u for u in users if u["user_id"] in today_users]
    while today_tx_count < target_today_tx and today_user_objs:
        user = rng.choice(today_user_objs)
        row = _make_payment(
            user, today_start, streak=max(2, user_streaks.get(user["user_id"], 2))
        )
        payments.append(row)
        today_tx_count += 1

    payments.sort(key=lambda row: row["occurred_at"])

    # Generate realistic growing product analytics events for the last 35 days
    events: list[dict] = []
    evt_seq = 0
    events_start = today_start - timedelta(days=EVENTS_DAYS)
    active_user_ids = [u["user_id"] for u in users]

    for day_idx in range(EVENTS_DAYS + 1):
        day_dt = events_start + timedelta(days=day_idx)
        if day_dt > today_start:
            break

        # Steady upward growth over 35 days (~110 -> ~225 sessions/day)
        growth = 1.0 + 0.95 * (day_idx / max(1, EVENTS_DAYS))
        wd_mult = WEEKDAY_WEIGHTS[day_dt.weekday()]
        noise = rng.uniform(0.94, 1.06)
        sessions_today = int(round(115 * growth * wd_mult * noise))

        for s_idx in range(sessions_today):
            uid = rng.choice(active_user_ids)
            session_id = _deterministic_uuid("sess", f"{day_idx}-{s_idx}-{uid}")
            session_start = _random_ts_on_day(rng, day_dt, anchor_end)

            views_count = rng.choices([2, 3, 4, 5], weights=[0.22, 0.38, 0.27, 0.13])[0]
            ts = session_start
            for v_i in range(views_count):
                page = "home" if v_i == 0 else _weighted_choice(rng, PAGES)
                evt_seq += 1
                events.append(
                    {
                        "event_id": f"demo-evt-{evt_seq:07d}",
                        "session_id": session_id,
                        "type": "page_view",
                        "page": page,
                        "user_id": uid,
                        "payload": json.dumps({"source": "pwa"}, ensure_ascii=False),
                        "occurred_at": min(ts, anchor_end),
                    }
                )
                ts += timedelta(seconds=rng.randint(8, 45))

            if rng.random() < 0.74:
                clicks_count = 1 if rng.random() < 0.62 else 2
                for _ in range(clicks_count):
                    page, action = rng.choice(CLICK_ACTIONS)
                    evt_seq += 1
                    events.append(
                        {
                            "event_id": f"demo-evt-{evt_seq:07d}",
                            "session_id": session_id,
                            "type": "click",
                            "page": page,
                            "user_id": uid,
                            "payload": json.dumps({"action": action}, ensure_ascii=False),
                            "occurred_at": min(ts, anchor_end),
                        }
                    )
                    ts += timedelta(seconds=rng.randint(3, 25))

            if rng.random() < 0.78:
                evt_seq += 1
                events.append(
                    {
                        "event_id": f"demo-evt-{evt_seq:07d}",
                        "session_id": session_id,
                        "type": "screen_time",
                        "page": _weighted_choice(rng, PAGES[:6]),
                        "user_id": uid,
                        "payload": json.dumps(
                            {"duration_sec": rng.randint(14, 170)}, ensure_ascii=False
                        ),
                        "occurred_at": min(ts, anchor_end),
                    }
                )

            if rng.random() < 0.12:
                max_step = rng.choices([2, 3, 4, 5], weights=[0.08, 0.12, 0.18, 0.62])[0]
                ob_ts = session_start
                for step_name in ONBOARDING_STEPS[:max_step]:
                    evt_seq += 1
                    events.append(
                        {
                            "event_id": f"demo-evt-{evt_seq:07d}",
                            "session_id": session_id,
                            "type": "onboarding_step",
                            "page": "onboarding",
                            "user_id": uid,
                            "payload": json.dumps({"step": step_name}, ensure_ascii=False),
                            "occurred_at": min(ob_ts, anchor_end),
                        }
                    )
                    ob_ts += timedelta(seconds=rng.randint(6, 22))

    return payments, events


async def _ensure_postgres_analytics_objects(session) -> None:
    await session.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS analytics_demo_transactions (
                event_id VARCHAR(64) PRIMARY KEY,
                user_id INTEGER NOT NULL,
                method VARCHAR(16) NOT NULL,
                amount NUMERIC(10, 2) NOT NULL,
                luchiki_earned INTEGER NOT NULL DEFAULT 0,
                charity_rounding_rub NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
                city_code VARCHAR(32) NOT NULL DEFAULT 'yakutsk',
                created_at TIMESTAMPTZ NOT NULL
            )
            """
        )
    )
    await session.execute(
        text(
            """
            CREATE INDEX IF NOT EXISTS ix_analytics_demo_tx_created
            ON analytics_demo_transactions (created_at)
            """
        )
    )
    await session.execute(
        text(
            """
            CREATE INDEX IF NOT EXISTS ix_analytics_demo_tx_user_created
            ON analytics_demo_transactions (user_id, created_at)
            """
        )
    )
    await session.execute(
        text(
            """
            CREATE OR REPLACE VIEW analytics_transactions_all AS
            SELECT
                user_id,
                method,
                amount,
                luchiki_earned,
                charity_rounding_rub,
                city_code,
                created_at
            FROM transactions
            UNION ALL
            SELECT
                user_id,
                method,
                amount,
                luchiki_earned,
                charity_rounding_rub,
                city_code,
                created_at
            FROM analytics_demo_transactions
            """
        )
    )


async def seed_postgres_analytics(
    payments: list[dict], *, demo_data: bool, force: bool = False
) -> int:
    async with AsyncSessionLocal() as session:
        if engine.dialect.name == "postgresql":
            await session.execute(
                text("SELECT pg_advisory_lock(hashtext('sbersmile_seed_analytics'))")
            )
        try:
            await _ensure_postgres_analytics_objects(session)
            if not demo_data:
                await session.commit()
                return 0

            existing = await session.scalar(
                text("SELECT COUNT(*) FROM analytics_demo_transactions")
            )
            if existing and not force:
                await session.commit()
                logger.info(
                    "PostgreSQL analytics_demo_transactions уже наполнена (%s записей).",
                    existing,
                )
                return 0

            if force and existing:
                await session.execute(text("TRUNCATE TABLE analytics_demo_transactions"))

            insert_sql = text(
                """
                INSERT INTO analytics_demo_transactions (
                    event_id, user_id, method, amount,
                    luchiki_earned, charity_rounding_rub, city_code, created_at
                )
                VALUES (
                    :event_id, :user_id, :method, :amount,
                    :luchiki_earned, :charity_rounding_rub, :city_code, :created_at
                )
                ON CONFLICT (event_id) DO NOTHING
                """
            )
            batch_size = 1500
            for start in range(0, len(payments), batch_size):
                batch = [
                    {
                        "event_id": row["event_id"],
                        "user_id": row["user_id"],
                        "method": row["method"],
                        "amount": Decimal(f"{row['amount']:.2f}"),
                        "luchiki_earned": row["luchiki_earned"],
                        "charity_rounding_rub": Decimal(f"{row['charity_rub']:.2f}"),
                        "city_code": row["city_code"],
                        "created_at": row["occurred_at"],
                    }
                    for row in payments[start : start + batch_size]
                ]
                await session.execute(insert_sql, batch)

            await session.commit()
            logger.info(
                "PostgreSQL analytics_demo_transactions засеяна: %s платежей.", len(payments)
            )
            return len(payments)
        finally:
            if engine.dialect.name == "postgresql":
                await session.execute(
                    text("SELECT pg_advisory_unlock(hashtext('sbersmile_seed_analytics'))")
                )


def seed_clickhouse_analytics(
    payments: list[dict], events: list[dict], *, force: bool = False
) -> tuple[int, int]:
    settings = get_settings()
    if not settings.CLICKHOUSE_HOST:
        logger.info("CLICKHOUSE_HOST не задан — пропуск сидирования ClickHouse.")
        return 0, 0

    import clickhouse_connect

    client = clickhouse_connect.get_client(
        host=settings.CLICKHOUSE_HOST,
        port=8123,
        username=settings.CLICKHOUSE_USER,
        password=settings.CLICKHOUSE_PASSWORD,
        database="analytics",
    )
    try:
        client.command("CREATE DATABASE IF NOT EXISTS analytics")
        client.command(
            """
            CREATE TABLE IF NOT EXISTS analytics.payments
            (
                event_id String,
                user_id Int64,
                method LowCardinality(String),
                amount Float64,
                luchiki_earned Int64,
                charity_rub Float64,
                occurred_at DateTime
            )
            ENGINE = ReplacingMergeTree
            ORDER BY event_id
            """
        )
        client.command(
            """
            CREATE TABLE IF NOT EXISTS analytics.events
            (
                event_id String,
                session_id String,
                type LowCardinality(String),
                page Nullable(String),
                user_id Nullable(Int64),
                payload String,
                occurred_at DateTime
            )
            ENGINE = ReplacingMergeTree
            ORDER BY event_id
            """
        )

        existing_payments = int(
            client.command(
                "SELECT count() FROM analytics.payments WHERE startsWith(event_id, 'demo-pay-')"
            )
            or 0
        )
        existing_events = int(
            client.command(
                "SELECT count() FROM analytics.events WHERE startsWith(event_id, 'demo-evt-')"
            )
            or 0
        )

        inserted_payments = 0
        inserted_events = 0

        if force and existing_payments:
            client.command(
                "ALTER TABLE analytics.payments DELETE WHERE startsWith(event_id, 'demo-pay-') SETTINGS mutations_sync = 1"
            )
            existing_payments = 0

        if force and existing_events:
            client.command(
                "ALTER TABLE analytics.events DELETE WHERE startsWith(event_id, 'demo-evt-') SETTINGS mutations_sync = 1"
            )
            existing_events = 0

        if existing_payments == 0 and payments:
            pay_cols = [
                "event_id",
                "user_id",
                "method",
                "amount",
                "luchiki_earned",
                "charity_rub",
                "occurred_at",
            ]
            batch_size = 5000
            for start in range(0, len(payments), batch_size):
                chunk = payments[start : start + batch_size]
                client.insert(
                    "analytics.payments",
                    [[row[c] for c in pay_cols] for row in chunk],
                    column_names=pay_cols,
                )
            inserted_payments = len(payments)
            logger.info("ClickHouse analytics.payments засеяна: %s записей.", inserted_payments)
        else:
            logger.info(
                "ClickHouse analytics.payments уже содержит демо-данные (%s записей).",
                existing_payments,
            )

        if existing_events == 0 and events:
            evt_cols = [
                "event_id",
                "session_id",
                "type",
                "page",
                "user_id",
                "payload",
                "occurred_at",
            ]
            batch_size = 5000
            for start in range(0, len(events), batch_size):
                chunk = events[start : start + batch_size]
                client.insert(
                    "analytics.events",
                    [[row[c] for c in evt_cols] for row in chunk],
                    column_names=evt_cols,
                )
            inserted_events = len(events)
            logger.info("ClickHouse analytics.events засеяна: %s записей.", inserted_events)
        else:
            logger.info(
                "ClickHouse analytics.events уже содержит демо-данные (%s записей).",
                existing_events,
            )

        return inserted_payments, inserted_events
    finally:
        client.close()


async def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Seed realistic mock analytics for Grafana")
    parser.add_argument(
        "--force",
        action="store_true",
        help="Перезаписать существующие моковые данные аналитики",
    )
    args = parser.parse_args(argv)

    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    settings = get_settings()
    demo_data = settings.ENVIRONMENT == "development" or settings.SEED_DEMO_DATA

    payments: list[dict] = []
    events: list[dict] = []
    if demo_data:
        payments, events = generate_mock_analytics(datetime.now(timezone.utc))

    await seed_postgres_analytics(payments, demo_data=demo_data, force=args.force)
    if demo_data:
        await asyncio.to_thread(seed_clickhouse_analytics, payments, events, force=args.force)

    await engine.dispose()
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
