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
    r = await client.post(
        "/api/v1/rewards/redeem",
        headers=user_headers(1),
        json={"user_id": 1, "reward_id": 5},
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
