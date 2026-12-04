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


async def test_vapid_auto_generation_and_settings_fallback(client, tmp_path, monkeypatch):
    from app.core.config import get_settings
    from app.core.vapid import ensure_vapid_keys_file, load_vapid_keys_file
    from app.services.push import _vapid_private_key
    from scripts.generate_vapid import main as generate_vapid_main

    keys_file = tmp_path / "vapid.json"
    (pub1, priv1), created1 = ensure_vapid_keys_file(keys_file)
    assert created1 is True
    assert pub1 and priv1
    assert load_vapid_keys_file(keys_file) == (pub1, priv1)

    (pub2, priv2), created2 = ensure_vapid_keys_file(keys_file)
    assert created2 is False
    assert (pub2, priv2) == (pub1, priv1)

    try:
        monkeypatch.setenv("VAPID_PUBLIC_KEY", "")
        monkeypatch.setenv("VAPID_PRIVATE_KEY", "")
        monkeypatch.setenv("VAPID_KEYS_FILE", str(keys_file))
        get_settings.cache_clear()

        r = await client.get("/api/v1/push/public-key")
        assert r.status_code == 200
        assert r.json() == {"public_key": pub1, "enabled": True}
        assert _vapid_private_key() == priv1

        cli_file = tmp_path / "cli" / "vapid.json"
        assert generate_vapid_main(["--ensure", str(cli_file)]) == 0
        assert load_vapid_keys_file(cli_file) is not None

        monkeypatch.setenv("VAPID_PUBLIC_KEY", "custom-vapid-public")
        monkeypatch.setenv("VAPID_PRIVATE_KEY", "custom-vapid-private")
        get_settings.cache_clear()

        r = await client.get("/api/v1/push/public-key")
        assert r.status_code == 200
        assert r.json() == {"public_key": "custom-vapid-public", "enabled": True}
        assert _vapid_private_key() == "custom-vapid-private"

        skipped_file = tmp_path / "skipped.json"
        assert generate_vapid_main(["--ensure", str(skipped_file)]) == 0
        assert not skipped_file.exists()
    finally:
        monkeypatch.undo()
        get_settings.cache_clear()


async def test_biometrics_revoke_cannot_farm_onboarding_bonus(client, db_session):
    from app.services.reconciliation import run_reconciliation

    first = await client.post(
        "/api/v1/users/2/onboarding",
        headers=user_headers(2),
        json={"has_biometry": False, "city_code": "yakutsk", "consent_biometrics": True},
    )
    assert first.status_code == 200
    assert first.json()["welcome_luchiki_awarded"] == 20
    assert first.json()["user"]["luchiki_balance"] == 20
    assert first.json()["user"]["onboarding_bonus_awarded"] is True

    revoked = await client.delete("/api/v1/users/2/biometrics", headers=user_headers(2))
    assert revoked.status_code == 200
    assert revoked.json()["biometrics_status"] == "none"
    assert revoked.json()["onboarding_completed"] is True

    second = await client.post(
        "/api/v1/users/2/onboarding",
        headers=user_headers(2),
        json={"has_biometry": False, "city_code": "yakutsk", "consent_biometrics": True},
    )
    assert second.status_code == 200
    assert second.json()["welcome_luchiki_awarded"] == 0
    assert second.json()["user"]["luchiki_balance"] == 20

    async with db_session() as session:
        assert await run_reconciliation(session) == []


async def test_family_piggy_random_code_no_idor_and_creator_only_goal(client):
    guess = await client.post(
        "/api/v1/users/2/family-piggy/join",
        headers=user_headers(2),
        json={"invite_code": "SMILE-FAM-001"},
    )
    assert guess.status_code == 404

    piggy1 = await client.get("/api/v1/users/1/family-piggy", headers=user_headers(1))
    assert piggy1.status_code == 200
    code = piggy1.json()["invite_code"]
    assert code.startswith("SMILE-FAM-")
    assert code != "SMILE-FAM-001"

    joined = await client.post(
        "/api/v1/users/2/family-piggy/join",
        headers=user_headers(2),
        json={"invite_code": code},
    )
    assert joined.status_code == 200

    forbidden_goal = await client.patch(
        "/api/v1/users/2/family-piggy/goal",
        headers=user_headers(2),
        json={"goal_title": "Чужая цель", "goal_luchiki": 200},
    )
    assert forbidden_goal.status_code == 403

    allowed_goal = await client.patch(
        "/api/v1/users/1/family-piggy/goal",
        headers=user_headers(1),
        json={"goal_title": "Своя цель", "goal_luchiki": 250},
    )
    assert allowed_goal.status_code == 200


async def test_push_hijack_blocked_and_int32_amount_validation(client):
    endpoint = "https://fcm.googleapis.com/fcm/send/device-owner-1"
    r1 = await client.post(
        "/api/v1/push/subscribe",
        headers=user_headers(1),
        json={"endpoint": endpoint, "keys": {"p256dh": "k1", "auth": "a1"}},
    )
    assert r1.status_code == 200

    hijack = await client.post(
        "/api/v1/push/subscribe",
        headers=user_headers(2),
        json={"endpoint": endpoint, "keys": {"p256dh": "k2", "auth": "a2"}},
    )
    assert hijack.status_code == 409

    tiny = await client.post(
        "/api/v1/transactions/simulate",
        headers=operator_headers(),
        json={"user_id": 1, "terminal_id": 1, "amount": "0.001", "method": "smile"},
    )
    assert tiny.status_code == 422

    overflow = await client.post(
        "/api/v1/charity/funds/99999999999999/select",
        headers=user_headers(1),
        json={"user_id": 1},
    )
    assert overflow.status_code == 422


async def test_keycloak_jit_long_username_and_preferences_persist(client, db_session):
    from app.core.security import resolve_or_provision_user, resolve_user_id

    claims = {
        "sub": "11111111-2222-3333-4444-555555555555",
        "preferred_username": "very-long-keycloak-username-over-20-chars",
        "given_name": "Иван",
        "family_name": "Тестов",
    }
    async with db_session() as session:
        user = await resolve_or_provision_user(session, claims)
        resolved_id = await resolve_user_id(session, claims)
        assert resolved_id == user.id

    patch_pref = await client.patch(
        "/api/v1/users/1/preferences",
        headers=user_headers(1),
        json={"streak_reminder_sunday": False, "selected_card_mask": "СберКарта Travel •• 9034"},
    )
    assert patch_pref.status_code == 200
    get_pref = await client.get("/api/v1/users/1/preferences", headers=user_headers(1))
    assert get_pref.status_code == 200
    assert get_pref.json()["streak_reminder_sunday"] is False
    assert get_pref.json()["selected_card_mask"] == "СберКарта Travel •• 9034"



