import pytest

from tests.conftest import operator_headers, user_headers


async def test_authz_idor_and_operator_escalation_blocked(client):
    r = await client.get("/api/v1/rewards?user_id=1")
    assert r.status_code == 401

    r = await client.get("/api/v1/charity/overview/1")
    assert r.status_code == 401

    r = await client.post("/api/v1/charity/funds/2/select", json={"user_id": 1})
    assert r.status_code == 401

    r = await client.get("/api/v1/rewards?user_id=1", headers=user_headers(2))
    assert r.status_code == 403

    r = await client.get("/api/v1/charity/overview/1", headers=user_headers(2))
    assert r.status_code == 403

    spoofed_operator = user_headers(
        2,
        extra_claims={"azp": "terminal-emulator", "preferred_username": "+79160000002"},
    )
    r = await client.get("/api/v1/admin/users", headers=spoofed_operator)
    assert r.status_code == 403

    r = await client.post(
        "/api/v1/transactions/simulate",
        headers=spoofed_operator,
        json={"user_id": 1, "terminal_id": 1, "amount": "243.50", "method": "smile"},
    )
    assert r.status_code == 403

    r = await client.post(
        "/api/v1/transactions/simulate",
        headers=user_headers(1),
        json={"user_id": 1, "terminal_id": 1, "amount": "243.50", "method": "smile"},
    )
    assert r.status_code == 403

    r = await client.get("/api/v1/admin/users", headers=operator_headers(via_role=False))
    assert r.status_code == 200

    r = await client.get("/api/v1/admin/users", headers=operator_headers(via_role=True))
    assert r.status_code == 200

    r = await client.get("/api/v1/auth/me", headers=operator_headers(via_role=True))
    assert r.status_code == 403


async def test_biometrics_bypass_blocked_but_pause_resume_allowed(client):
    r = await client.patch(
        "/api/v1/users/2/settings",
        headers=user_headers(2),
        json={"biometrics_status": "active"},
    )
    assert r.status_code == 409

    r = await client.patch(
        "/api/v1/users/2/connection-steps",
        headers=user_headers(2),
        json={"step_gosuslugi_biometry": True, "step_sbol_linked": True},
    )
    assert r.status_code == 200
    assert r.json()["has_biometry"] is False
    assert r.json()["biometrics_status"] == "none"

    r = await client.patch(
        "/api/v1/users/1/settings",
        headers=user_headers(1),
        json={"biometrics_status": "paused"},
    )
    assert r.status_code == 200
    assert r.json()["biometrics_status"] == "paused"

    r = await client.patch(
        "/api/v1/users/1/settings",
        headers=user_headers(1),
        json={"biometrics_status": "active"},
    )
    assert r.status_code == 200
    assert r.json()["biometrics_status"] == "active"


async def test_push_ssrf_and_unsubscribe_ownership(client):
    r = await client.post(
        "/api/v1/push/subscribe",
        headers=user_headers(1),
        json={
            "endpoint": "http://keycloak:8080/realms/sbersmile",
            "keys": {"p256dh": "k1", "auth": "a1"},
        },
    )
    assert r.status_code == 422

    r = await client.post(
        "/api/v1/push/subscribe",
        headers=user_headers(1),
        json={
            "endpoint": "https://127.0.0.1/push",
            "keys": {"p256dh": "k1", "auth": "a1"},
        },
    )
    assert r.status_code == 422

    endpoint = "https://fcm.googleapis.com/fcm/send/demo-device-1"
    r = await client.post(
        "/api/v1/push/subscribe",
        headers=user_headers(1),
        json={"endpoint": endpoint, "keys": {"p256dh": "k1", "auth": "a1"}},
    )
    assert r.status_code == 200

    r = await client.delete(
        "/api/v1/push/subscribe",
        params={"endpoint": endpoint},
        headers=user_headers(2),
    )
    assert r.status_code == 200
    assert r.json()["unsubscribed"] is False

    r = await client.delete(
        "/api/v1/push/subscribe",
        params={"endpoint": endpoint},
        headers=user_headers(1),
    )
    assert r.status_code == 200
    assert r.json()["unsubscribed"] is True


async def test_terminals_validation_analytics_spoofing_and_cursor_safety(client, monkeypatch):
    r = await client.get("/api/v1/terminals", params={"category": "invalid_cat"})
    assert r.status_code == 422

    r = await client.get("/api/v1/terminals", params={"category": "coffee"})
    assert r.status_code == 200
    assert len(r.json()) > 0

    captured: list[bytes] = []

    async def fake_send(_topic: str, _key: str, value: bytes) -> bool:
        captured.append(value)
        return True

    monkeypatch.setattr("app.api.v1.analytics.send_analytics_event", fake_send)
    r = await client.post(
        "/api/v1/analytics/events",
        json={
            "session_id": "sess-12345678",
            "type": "page_view",
            "page": "/",
            "user_id": 999,
        },
    )
    assert r.status_code == 202
    assert b'"user_id": null' in captured[0]
    assert b'"occurred_at":' in captured[0]

    import base64

    naive_cursor = base64.urlsafe_b64encode(b"2026-01-01T00:00:00|999999999999").decode()
    r = await client.get(
        "/api/v1/transactions",
        params={"user_id": 1, "cursor": naive_cursor},
        headers=user_headers(1),
    )
    assert r.status_code == 200

