from datetime import datetime, timedelta, timezone
from decimal import Decimal
from types import SimpleNamespace

from sqlalchemy import select, update

from app.core.config import get_settings
from app.core.constants import MOSCOW_TZ
from app.models.event_outbox import EventOutbox
from app.models.ledger import LuchikiLedger
from app.models.user import User
from app.services.reconciliation import run_reconciliation
from app.worker import relay, sink
from tests.conftest import operator_headers, user_headers


async def test_simulate_kopeck_rounding_idempotency_and_outbox(client, db_session):
    last_week = datetime.now(MOSCOW_TZ).date() - timedelta(days=7)
    async with db_session() as session:
        await session.execute(update(User).where(User.id == 1).values(last_smile_date=last_week))
        await session.commit()

    payload = {
        "user_id": 1,
        "terminal_id": 1,
        "amount": "243.50",
        "method": "smile",
        "idempotency_key": "tx-kopeck-1",
    }
    r1 = await client.post("/api/v1/transactions/simulate", headers=operator_headers(), json=payload)
    assert r1.status_code == 200
    data1 = r1.json()
    assert data1["charity_rounding_rub"] == "6.50"
    assert data1["streak_after"] == 5

    r2 = await client.post("/api/v1/transactions/simulate", headers=operator_headers(), json=payload)
    assert r2.status_code == 200
    assert r2.json()["transaction_id"] == data1["transaction_id"]

    async with db_session() as session:
        topics = list(await session.scalars(select(EventOutbox.topic)))
        assert "payment_processed" in topics
        assert "city_smile" in topics
        assert "charity_donation" in topics
        assert "achievements_evaluate" in topics
        ledger_rows = list(
            await session.scalars(select(LuchikiLedger).where(LuchikiLedger.user_id == 1))
        )
        assert len(ledger_rows) == 1
        assert ledger_rows[0].ref_id == data1["transaction_id"]


async def test_rescue_missed_day_streak_restores_date_and_continues_series(client, db_session):
    two_weeks_ago = datetime.now(MOSCOW_TZ).date() - timedelta(days=14)
    async with db_session() as session:
        await session.execute(
            update(User)
            .where(User.id == 1)
            .values(streak_count=4, last_smile_date=two_weeks_ago, streak_at_risk=False)
        )
        await session.commit()

    dash_before = await client.get("/api/v1/dashboard/1", headers=user_headers(1))
    assert dash_before.status_code == 200
    assert dash_before.json()["user"]["streak_count"] == 0
    assert dash_before.json()["user"]["streak_at_risk"] is True

    rescue = await client.post(
        "/api/v1/streak/rescue",
        headers=user_headers(1),
        json={"user_id": 1, "action": "pay_luchiki"},
    )
    assert rescue.status_code == 200
    assert rescue.json()["streak_at_risk"] is False

    dash_after = await client.get("/api/v1/dashboard/1", headers=user_headers(1))
    assert dash_after.status_code == 200
    assert dash_after.json()["user"]["streak_count"] == 4
    assert dash_after.json()["user"]["streak_at_risk"] is False

    pay = await client.post(
        "/api/v1/transactions/simulate",
        headers=operator_headers(),
        json={"user_id": 1, "terminal_id": 1, "amount": "150.00", "method": "smile"},
    )
    assert pay.status_code == 200
    assert pay.json()["streak_before"] == 4
    assert pay.json()["streak_after"] == 5


async def test_redeem_charity_boost_writes_ledger_ref_and_outbox(client, db_session):
    from app.models.reward import Reward

    async with db_session() as session:
        boost_id = await session.scalar(select(Reward.id).where(Reward.code == "charity_boost_50"))
    assert boost_id is not None

    r = await client.post(
        "/api/v1/rewards/redeem",
        headers=user_headers(1),
        json={"user_id": 1, "reward_id": boost_id},
    )
    assert r.status_code == 200
    body = r.json()
    assert Decimal(body["total_charity_contributed"]) == Decimal("84.00")

    async with db_session() as session:
        ledger = await session.scalar(
            select(LuchikiLedger).where(LuchikiLedger.reason == "redeem")
        )
        assert ledger is not None
        assert ledger.ref_id == body["user_reward_id"]
        charity_event = await session.scalar(
            select(EventOutbox).where(EventOutbox.topic == "charity_donation")
        )
        assert charity_event is not None


async def test_reconciliation_outbox_cleanup_and_sink_rewind(db_session, monkeypatch):
    async with db_session() as session:
        issues = await run_reconciliation(session)
        assert issues == []

        old_ts = datetime.now(timezone.utc) - timedelta(hours=48)
        session.add(
            EventOutbox(
                topic="payment_processed",
                aggregate_id=1,
                payload_json="{}",
                created_at=old_ts,
                published_at=old_ts,
                published_kafka_at=None,
            )
        )
        await session.commit()

        monkeypatch.setenv("KAFKA_BOOTSTRAP_SERVERS", "redpanda:9092")
        get_settings.cache_clear()
        removed = await relay.cleanup_published(session)
        assert removed == 0
        monkeypatch.delenv("KAFKA_BOOTSTRAP_SERVERS", raising=False)
        get_settings.cache_clear()

    seeks: list[tuple[object, int]] = []
    committed = []

    class FakeConsumer:
        def seek(self, tp, offset):
            seeks.append((tp, offset))

        async def commit(self):
            committed.append(True)

    def failing_insert(_table, _rows):
        raise RuntimeError("ClickHouse down")

    monkeypatch.setattr(sink, "_clickhouse_insert", failing_insert)
    msg = SimpleNamespace(
        topic="payments.processed.v1",
        offset=42,
        value=b'{"event_id":"e1","topic":"payment_processed","payload":{"user_id":1,"amount":100}}',
    )
    ok = await sink.process_batch(FakeConsumer(), {("payments.processed.v1", 0): [msg]}, "payments.processed.v1")
    assert ok is False
    assert committed == []
    assert seeks == [(("payments.processed.v1", 0), 42)]


async def test_smile_path_claim_issues_promo_code_and_backfills_legacy(client, db_session):
    async with db_session() as session:
        await session.execute(
            update(User).where(User.id == 1).values(total_smiles_count=10, luchiki_balance=135)
        )
        session.add(LuchikiLedger(user_id=1, delta=50, reason="path_milestone_5"))
        await session.commit()

    rewards_before = await client.get("/api/v1/rewards?user_id=1", headers=user_headers(1))
    assert rewards_before.status_code == 200
    redeemed_before = rewards_before.json()["redeemed_rewards"]
    coffee_reward = next((r for r in redeemed_before if r["reward_type"] == "path_promo"), None)
    assert coffee_reward is not None
    assert coffee_reward["promo_code"].startswith("COFFEE-")

    claim = await client.post(
        "/api/v1/users/1/smile-path/claim",
        headers=user_headers(1),
        json={"step": 10},
    )
    assert claim.status_code == 200
    body = claim.json()
    assert body["step"] == 10
    assert body["reward_luchiki"] == 0
    assert body["luchiki_balance"] == 135
    assert body["promo_code"].startswith("OKKO-")
    assert body["claimed_steps"] == [5, 10]

    path_resp = await client.get("/api/v1/users/1/smile-path", headers=user_headers(1))
    assert path_resp.status_code == 200
    ms10 = next(m for m in path_resp.json()["milestones"] if m["step"] == 10)
    assert ms10["claimed"] is True
    assert ms10["promo_code"] == body["promo_code"]

    rewards_after = await client.get("/api/v1/rewards?user_id=1", headers=user_headers(1))
    assert rewards_after.status_code == 200
    okko_reward = next(
        (r for r in rewards_after.json()["redeemed_rewards"] if r["promo_code"] == body["promo_code"]),
        None,
    )
    assert okko_reward is not None
    assert okko_reward["title"] == "Okko на 30 дней"

    async with db_session() as session:
        issues = await run_reconciliation(session)
        assert issues == []


async def test_family_piggy_claim_splits_cost_and_grants_prize(client, db_session):
    piggy_init = await client.get("/api/v1/users/1/family-piggy", headers=user_headers(1))
    assert piggy_init.status_code == 200
    invite_code = piggy_init.json()["invite_code"]

    join_resp = await client.post(
        "/api/v1/users/2/family-piggy/join",
        headers=user_headers(2),
        json={"invite_code": invite_code},
    )
    assert join_resp.status_code == 200

    goal_resp = await client.patch(
        "/api/v1/users/1/family-piggy/goal",
        headers=user_headers(1),
        json={"goal_title": "Помощь приюту", "goal_luchiki": 300},
    )
    assert goal_resp.status_code == 200

    too_early = await client.post("/api/v1/users/1/family-piggy/claim", headers=user_headers(1))
    assert too_early.status_code == 400

    async with db_session() as session:
        await session.execute(update(User).where(User.id == 1).values(luchiki_balance=250))
        await session.execute(update(User).where(User.id == 2).values(luchiki_balance=150))
        session.add(LuchikiLedger(user_id=1, delta=165, reason="test_topup"))
        session.add(LuchikiLedger(user_id=2, delta=150, reason="test_topup"))
        await session.commit()

    claim_resp = await client.post("/api/v1/users/1/family-piggy/claim", headers=user_headers(1))
    assert claim_resp.status_code == 200
    data = claim_resp.json()
    assert data["promo_code"].startswith("DOBRO-")
    assert data["luchiki_spent"] == 300
    assert data["piggy"]["total_luchiki"] == 100
    assert data["piggy"]["remaining_luchiki"] == 200

    r1 = await client.get("/api/v1/rewards?user_id=1", headers=user_headers(1))
    r2 = await client.get("/api/v1/rewards?user_id=2", headers=user_headers(2))
    assert any(item["promo_code"] == data["promo_code"] for item in r1.json()["redeemed_rewards"])
    assert any(item["promo_code"] == data["promo_code"] for item in r2.json()["redeemed_rewards"])

    async with db_session() as session:
        issues = await run_reconciliation(session)
        assert issues == []


async def test_streak_reset_guard_and_restart_on_same_week(client, db_session):
    healthy_reset = await client.post(
        "/api/v1/streak/rescue",
        headers=user_headers(1),
        json={"user_id": 1, "action": "reset"},
    )
    assert healthy_reset.status_code == 400

    async with db_session() as session:
        await session.execute(update(User).where(User.id == 1).values(streak_at_risk=True))
        await session.commit()

    risky_reset = await client.post(
        "/api/v1/streak/rescue",
        headers=user_headers(1),
        json={"user_id": 1, "action": "reset"},
    )
    assert risky_reset.status_code == 200
    assert risky_reset.json()["streak_count"] == 0

    pay = await client.post(
        "/api/v1/transactions/simulate",
        headers=operator_headers(),
        json={"user_id": 1, "terminal_id": 1, "amount": "150.00", "method": "smile"},
    )
    assert pay.status_code == 200
    assert pay.json()["streak_after"] == 1


async def test_cross_user_idempotency_key_and_worker_db_dedup(client, db_session, monkeypatch):
    from app.models.city import CityStat
    from app.worker import consumer

    async with db_session() as session:
        await session.execute(
            update(User).where(User.id == 2).values(has_biometry=True, biometrics_status="active")
        )
        await session.commit()

    r1 = await client.post(
        "/api/v1/transactions/simulate",
        headers=operator_headers(),
        json={"user_id": 1, "terminal_id": 1, "amount": "100.00", "method": "smile", "idempotency_key": "shared-key"},
    )
    r2 = await client.post(
        "/api/v1/transactions/simulate",
        headers=operator_headers(),
        json={"user_id": 2, "terminal_id": 1, "amount": "100.00", "method": "smile", "idempotency_key": "shared-key"},
    )
    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r1.json()["transaction_id"] != r2.json()["transaction_id"]

    class FakePipe:
        def set(self, *_args, **_kwargs):
            return self

        def xadd(self, *_args, **_kwargs):
            return self

        def xack(self, *_args, **_kwargs):
            return self

        async def execute(self):
            return []

    class FakeRedis:
        async def exists(self, _key):
            return 0

        def pipeline(self, transaction=False):
            return FakePipe()

    monkeypatch.setattr(consumer, "SessionLocal", db_session)
    async with db_session() as session:
        before_smiles = await session.scalar(select(CityStat.total_smiles).where(CityStat.id == 1))

    entries = [
        ("1-0", {"topic": "city_smile", "outbox_id": "9001", "aggregate_id": "1", "payload": "{}"}),
        ("1-1", {"topic": "city_smile", "outbox_id": "9001", "aggregate_id": "1", "payload": "{}"}),
    ]
    await consumer.handle_batch(FakeRedis(), entries)
    await consumer.handle_batch(FakeRedis(), entries)

    async with db_session() as session:
        after_smiles = await session.scalar(select(CityStat.total_smiles).where(CityStat.id == 1))
    assert after_smiles == before_smiles + 1


async def test_raffle_empty_pool_marks_week_and_sink_skips_malformed(db_session, monkeypatch):
    from app.models.raffle_draw import RaffleDraw
    from app.services import raffle

    fixed_tuesday = datetime(2026, 12, 1, 14, 0, tzinfo=MOSCOW_TZ)

    class FixedDatetime(datetime):
        @classmethod
        def now(cls, tz=None):
            return fixed_tuesday if tz is not None else fixed_tuesday.replace(tzinfo=None)

    monkeypatch.setattr(raffle, "datetime", FixedDatetime)

    async with db_session() as session:
        await session.execute(update(User).values(raffle_tickets=0))
        await session.commit()

        first = await raffle.run_weekly_draw_if_due(session)
        assert first is None
        draws = list(await session.scalars(select(RaffleDraw)))
        assert len(draws) == 1
        assert draws[0].winner_user_id is None
        assert draws[0].tickets_in_pool == 0

        await session.execute(update(User).where(User.id == 1).values(raffle_tickets=1))
        await session.commit()
        second = await raffle.run_weekly_draw_if_due(session)
        assert second is None

    inserted: list[tuple[str, list[dict]]] = []

    class FakeConsumer:
        def seek(self, _tp, _offset):
            return None

        async def commit(self):
            return None

    monkeypatch.setattr(sink, "_clickhouse_insert", lambda table, rows: inserted.append((table, rows)))
    bad = SimpleNamespace(
        topic="payments.processed.v1",
        offset=1,
        value=b'{"event_id":"e-bad","topic":"payment_processed","payload":{"user_id":"not-an-int"}}',
    )
    good = SimpleNamespace(
        topic="payments.processed.v1",
        offset=2,
        value=b'{"event_id":"e-good","topic":"payment_processed","payload":{"user_id":1,"amount":100}}',
    )
    ok = await sink.process_batch(
        FakeConsumer(), {("payments.processed.v1", 0): [bad, good]}, "payments.processed.v1"
    )
    assert ok is True
    assert len(inserted) == 1
    assert len(inserted[0][1]) == 1
    assert inserted[0][1][0]["event_id"] == "e-good"


async def test_achievements_streak_5_weeks_and_frost_smile_separation(client, db_session):
    from app.services.gamification import evaluate_achievements, get_user_achievements

    pay_alexey = await client.post(
        "/api/v1/transactions/simulate",
        headers=operator_headers(),
        json={"user_id": 1, "terminal_id": 1, "amount": "150.00", "method": "smile"},
    )
    assert pay_alexey.status_code == 200
    assert pay_alexey.json()["streak_after"] == 5

    async with db_session() as session:
        alexey = await session.get(User, 1)
        unlocked = await evaluate_achievements(session, alexey)
        await session.commit()
        assert any(a.code == "streak_5" and a.title == "Серия 5 недель" for a in unlocked)

        await session.execute(
            update(User).where(User.id == 2).values(has_biometry=True, biometrics_status="active")
        )
        await session.commit()

    pay_elena_1 = await client.post(
        "/api/v1/transactions/simulate",
        headers=operator_headers(),
        json={"user_id": 2, "terminal_id": 4, "amount": "100.00", "method": "smile"},
    )
    assert pay_elena_1.status_code == 200

    async with db_session() as session:
        elena = await session.get(User, 2)
        unlocked_1 = await evaluate_achievements(session, elena)
        await session.commit()
        assert [a.code for a in unlocked_1] == ["first_smile"]

    for _ in range(2):
        r = await client.post(
            "/api/v1/transactions/simulate",
            headers=operator_headers(),
            json={"user_id": 2, "terminal_id": 4, "amount": "100.00", "method": "smile"},
        )
        assert r.status_code == 200

    async with db_session() as session:
        elena = await session.get(User, 2)
        unlocked_3 = await evaluate_achievements(session, elena)
        await session.commit()
        assert any(a.code == "frost_smile" for a in unlocked_3)
        all_elena = {a.code: a for a in await get_user_achievements(session, 2)}
        assert all_elena["frost_smile"].target_value == 3
        assert all_elena["frost_smile"].unlocked is True

