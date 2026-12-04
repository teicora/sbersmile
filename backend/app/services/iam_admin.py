import asyncio
import json
import logging
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

from fastapi import HTTPException, status

from app.core.config import get_settings

logger = logging.getLogger("sbersmile.iam")

_admin_token_lock = threading.Lock()
_cached_admin_token: str | None = None
_cached_admin_token_expires_at: float = 0.0


def _request(
    method: str,
    url: str,
    *,
    form: dict | None = None,
    json_body: dict | None = None,
    token: str | None = None,
) -> tuple[int, dict | str]:
    headers = {}
    data = None
    if form is not None:
        data = urllib.parse.urlencode(form).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    if json_body is not None:
        data = json.dumps(json_body).encode()
        headers["Content-Type"] = "application/json"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            raw = response.read()
            return response.status, json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        raw = exc.read()
        try:
            return exc.code, json.loads(raw) if raw else {}
        except (ValueError, UnicodeDecodeError):
            return exc.code, raw.decode(errors="replace")
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        logger.warning("Сетевая ошибка при обращении к IAM: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Сервис регистрации временно недоступен, попробуйте позже",
        )


def _admin_token(*, force_refresh: bool = False) -> str:
    global _cached_admin_token, _cached_admin_token_expires_at
    now = time.monotonic()
    with _admin_token_lock:
        if not force_refresh and _cached_admin_token and now < _cached_admin_token_expires_at:
            return _cached_admin_token
    settings = get_settings()
    status_code, payload = _request(
        "POST",
        f"{settings.KEYCLOAK_URL}/realms/master/protocol/openid-connect/token",
        form={
            "grant_type": "password",
            "client_id": "admin-cli",
            "username": settings.KEYCLOAK_ADMIN_USERNAME,
            "password": settings.KEYCLOAK_ADMIN_PASSWORD,
        },
    )
    if status_code != 200 or not isinstance(payload, dict) or "access_token" not in payload:
        logger.warning("Не удалось получить admin-токен IAM: %s %s", status_code, payload)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Сервис регистрации временно недоступен, попробуйте позже",
        )
    token = str(payload["access_token"])
    ttl = max(10, int(payload.get("expires_in", 60)) - 10)
    with _admin_token_lock:
        _cached_admin_token = token
        _cached_admin_token_expires_at = time.monotonic() + ttl
    return token


def _find_user_by_username(token: str, username: str) -> tuple[dict | None, str]:
    settings = get_settings()
    query = urllib.parse.quote(username)
    url = f"{settings.KEYCLOAK_URL}/admin/realms/{settings.KEYCLOAK_REALM}/users?username={query}&exact=true"
    status_code, payload = _request("GET", url, token=token)
    if status_code == 401:
        token = _admin_token(force_refresh=True)
        status_code, payload = _request("GET", url, token=token)
    if status_code != 200:
        return None, token
    return (payload[0] if isinstance(payload, list) and payload else None), token


def _create_user_sync(phone: str, first_name: str, last_name: str, password: str) -> None:
    settings = get_settings()
    token = _admin_token()
    existing_user, token = _find_user_by_username(token, phone)
    if existing_user is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Пользователь с таким телефоном уже зарегистрирован",
        )
    body = {
        "username": phone,
        "email": f"{phone.replace('+', '')}@sbersmile.demo",
        "enabled": True,
        "firstName": first_name,
        "lastName": last_name,
        "emailVerified": True,
        "credentials": [{"type": "password", "value": password, "temporary": False}],
    }
    url = f"{settings.KEYCLOAK_URL}/admin/realms/{settings.KEYCLOAK_REALM}/users"
    status_code, payload = _request("POST", url, token=token, json_body=body)
    if status_code == 401:
        token = _admin_token(force_refresh=True)
        status_code, payload = _request("POST", url, token=token, json_body=body)
    if status_code == 409 or (status_code == 400 and "already exists" in str(payload)):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Пользователь с таким телефоном уже зарегистрирован",
        )
    if status_code not in (201, 200):
        logger.warning("IAM не создал пользователя: %s %s", status_code, str(payload)[:200])
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Сервис регистрации временно недоступен, попробуйте позже",
        )


def _delete_user_sync(phone: str) -> None:
    settings = get_settings()
    token = _admin_token()
    user, token = _find_user_by_username(token, phone)
    if user is None:
        return
    url = f"{settings.KEYCLOAK_URL}/admin/realms/{settings.KEYCLOAK_REALM}/users/{user['id']}"
    status_code, _ = _request("DELETE", url, token=token)
    if status_code == 401:
        token = _admin_token(force_refresh=True)
        _request("DELETE", url, token=token)


def _password_token_sync(phone: str, password: str) -> dict | None:
    settings = get_settings()
    try:
        status_code, payload = _request(
            "POST",
            f"{settings.KEYCLOAK_URL}/realms/{settings.KEYCLOAK_REALM}/protocol/openid-connect/token",
            form={
                "grant_type": "password",
                "client_id": "pwa",
                "username": phone,
                "password": password,
                "scope": "openid",
            },
        )
    except HTTPException:
        return None
    if status_code != 200 or not isinstance(payload, dict):
        return None
    return payload


async def create_iam_user(phone: str, first_name: str, last_name: str, password: str) -> None:
    await asyncio.to_thread(_create_user_sync, phone, first_name, last_name, password)


async def delete_iam_user(phone: str) -> None:
    await asyncio.to_thread(_delete_user_sync, phone)


async def login_iam_user(phone: str, password: str) -> dict | None:
    return await asyncio.to_thread(_password_token_sync, phone, password)
