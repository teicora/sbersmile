import asyncio
import base64
import hashlib
import hmac
import json
import threading
import time
from datetime import datetime, timezone
from uuid import uuid4

import jwt
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.constants import MOSCOW_TZ
from app.db.session import get_db
from app.models.user import User
from app.services.gamification import get_user_or_404

_jwk_client = None
_jwk_lock = threading.Lock()
_unknown_kid_cooldown: dict[str, float] = {}
UNKNOWN_KID_TTL_SECONDS = 60.0

OPERATOR_CLIENT_ID = "terminal-emulator"
OPERATOR_ROLE = "operator"
ALLOWED_KEYCLOAK_CLIENTS = {"pwa", OPERATOR_CLIENT_ID}


def _get_jwk_client():
    global _jwk_client
    if _jwk_client is None:
        with _jwk_lock:
            if _jwk_client is None:
                settings = get_settings()
                jwks_url = (
                    f"{settings.KEYCLOAK_URL}/realms/{settings.KEYCLOAK_REALM}"
                    "/protocol/openid-connect/certs"
                )
                _jwk_client = jwt.PyJWKClient(jwks_url, cache_keys=True, lifespan=300)
    return _jwk_client


def _validate_keycloak_claims(claims: dict) -> None:
    settings = get_settings()
    azp = claims.get("azp")
    if not isinstance(azp, str) or azp not in ALLOWED_KEYCLOAK_CLIENTS:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Токен выдан неизвестному клиенту",
        )
    iss = claims.get("iss")
    if not isinstance(iss, str) or not iss.strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Некорректный издатель токена",
        )
    if settings.KEYCLOAK_ISSUER:
        expected_iss = settings.KEYCLOAK_ISSUER.rstrip("/")
        if iss.rstrip("/") != expected_iss:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Некорректный издатель токена",
            )
    else:
        expected_suffix = f"/realms/{settings.KEYCLOAK_REALM}"
        if not iss.rstrip("/").endswith(expected_suffix):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Некорректный издатель токена",
            )


def _decode_keycloak_token(token: str) -> dict:
    try:
        header = jwt.get_unverified_header(token)
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Токен Keycloak недействителен или истёк",
        )
    kid = header.get("kid")
    now = time.monotonic()
    if isinstance(kid, str):
        with _jwk_lock:
            blocked_until = _unknown_kid_cooldown.get(kid, 0.0)
            if blocked_until > now:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Токен Keycloak недействителен или истёк",
                )
    try:
        signing_key = _get_jwk_client().get_signing_key_from_jwt(token)
        claims = jwt.decode(
            token,
            key=signing_key.key,
            algorithms=["RS256"],
            options={"require": ["exp"], "verify_aud": False},
        )
    except jwt.PyJWKClientError:
        if isinstance(kid, str):
            with _jwk_lock:
                if len(_unknown_kid_cooldown) > 512:
                    _unknown_kid_cooldown.clear()
                _unknown_kid_cooldown[kid] = now + UNKNOWN_KID_TTL_SECONDS
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Токен Keycloak недействителен или истёк",
        )
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Токен Keycloak недействителен или истёк",
        )
    _validate_keycloak_claims(claims)
    return claims


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def _sign(payload_b64: str, header_b64: str) -> str:
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    secret_value = get_settings().JWT_SECRET
    if not secret_value:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="JWT_SECRET не задан: подпись dev-токенов недоступна",
        )
    secret = secret_value.encode("utf-8")
    return _b64url_encode(hmac.new(secret, signing_input, hashlib.sha256).digest())


def create_dev_token(user_id: int, *, extra_claims: dict | None = None) -> str:
    settings = get_settings()
    now = int(time.time())
    header_b64 = _b64url_encode(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode())
    payload: dict = {
        "sub": str(user_id),
        "app_user_id": str(user_id),
        "preferred_username": f"dev-user-{user_id}",
        "azp": "pwa",
        "iat": now,
        "exp": now + settings.ACCESS_TOKEN_TTL_MINUTES * 60,
        "jti": uuid4().hex,
    }
    if extra_claims:
        payload.update(extra_claims)
    payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode())
    return f"{header_b64}.{payload_b64}.{_sign(payload_b64, header_b64)}"


def _decode_legacy_hs256(token: str) -> dict:
    parts = token.split(".")
    if len(parts) != 3:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Токен недействителен",
        )
    header_b64, payload_b64, signature = parts
    if not hmac.compare_digest(signature, _sign(payload_b64, header_b64)):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Токен недействителен или истёк",
        )
    try:
        payload = json.loads(_b64url_decode(payload_b64))
    except (ValueError, json.JSONDecodeError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Токен недействителен",
        )
    exp = payload.get("exp")
    if not isinstance(exp, (int, float)) or exp < time.time():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Токен недействителен или истёк",
        )
    return payload


def decode_token_claims(token: str) -> dict | None:
    settings = get_settings()
    try:
        if settings.KEYCLOAK_URL:
            return _decode_keycloak_token(token)
        return _decode_legacy_hs256(token)
    except HTTPException:
        return None


async def decode_token_claims_async(token: str) -> dict | None:
    settings = get_settings()
    try:
        if settings.KEYCLOAK_URL:
            return await asyncio.to_thread(_decode_keycloak_token, token)
        return _decode_legacy_hs256(token)
    except HTTPException:
        return None


def is_operator_claims(claims: dict) -> bool:
    realm_access = claims.get("realm_access")
    if isinstance(realm_access, dict):
        roles = realm_access.get("roles")
        if isinstance(roles, list) and OPERATOR_ROLE in roles:
            return True
    settings = get_settings()
    return (
        claims.get("azp") == OPERATOR_CLIENT_ID
        and claims.get("preferred_username") == settings.OPERATOR_USERNAME
    )


def _numeric_claim(claims: dict, *names: str) -> int | None:
    for name in names:
        raw = claims.get(name)
        if raw is None or isinstance(raw, bool):
            continue
        try:
            return int(str(raw))
        except (TypeError, ValueError):
            continue
    return None


def token_identity(claims: dict) -> str | None:
    numeric = _numeric_claim(claims, "app_user_id")
    if numeric is not None:
        return str(numeric)
    username = claims.get("preferred_username")
    if isinstance(username, str) and username:
        return username
    sub = claims.get("sub")
    return sub if isinstance(sub, str) and sub else None


async def resolve_user_id(db: AsyncSession, claims: dict) -> int | None:
    numeric = _numeric_claim(claims, "app_user_id")
    if numeric is not None and numeric > 0:
        return numeric
    sub = claims.get("sub")
    if isinstance(sub, str) and sub.isdigit() and int(sub) > 0:
        return int(sub)
    if isinstance(sub, str) and sub:
        by_sub = await db.scalar(select(User.id).where(User.keycloak_sub == sub[:64]))
        if by_sub is not None:
            return int(by_sub)
    username = claims.get("preferred_username")
    if isinstance(username, str) and username:
        user_id = await db.scalar(select(User.id).where(User.phone == username[:20]))
        if user_id is not None:
            return int(user_id)
    return None


async def resolve_or_provision_user(db: AsyncSession, claims: dict) -> User:
    sub_raw = claims.get("sub")
    keycloak_sub = sub_raw[:64] if isinstance(sub_raw, str) and sub_raw and not sub_raw.isdigit() else None

    user_id = await resolve_user_id(db, claims)
    if user_id is not None:
        user = await db.get(User, user_id)
        if user is not None:
            if keycloak_sub and user.keycloak_sub is None:
                user.keycloak_sub = keycloak_sub
                try:
                    await db.commit()
                except IntegrityError:
                    await db.rollback()
            return user

    raw_username = str(claims.get("preferred_username") or claims.get("sub") or "").strip()
    phone_key = raw_username[:20]
    if keycloak_sub:
        existing = await db.scalar(select(User).where(User.keycloak_sub == keycloak_sub))
        if existing is not None:
            return existing
    existing = await db.scalar(select(User).where(User.phone == phone_key))
    if existing is not None:
        if keycloak_sub and existing.keycloak_sub is None:
            existing.keycloak_sub = keycloak_sub
            try:
                await db.commit()
            except IntegrityError:
                await db.rollback()
        return existing

    full_name = " ".join(
        part
        for part in (claims.get("given_name"), claims.get("family_name"))
        if isinstance(part, str) and part
    ) or raw_username

    user = User(
        phone=phone_key,
        keycloak_sub=keycloak_sub,
        full_name=full_name[:120],
        avatar_initials=(full_name[:1] or "Н").upper(),
        city_code="yakutsk",
        biometrics_status="none",
        charity_rounding_enabled=False,
        charity_cashback_percent=0,
        selected_fund_id=None,
        charity_monthly_period=datetime.now(MOSCOW_TZ).strftime("%Y-%m"),
    )
    db.add(user)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        if keycloak_sub:
            existing = await db.scalar(select(User).where(User.keycloak_sub == keycloak_sub))
            if existing is not None:
                return existing
        existing = await db.scalar(select(User).where(User.phone == phone_key))
        if existing is None:
            raise
        return existing
    await db.refresh(user)
    return user


def decode_access_token(token: str) -> int | None:
    claims = decode_token_claims(token)
    if claims is None:
        return None
    return _numeric_claim(claims, "app_user_id", "sub")


def _bearer_token(request: Request) -> str | None:
    header = request.headers.get("Authorization")
    if not header or not header.startswith("Bearer "):
        return None
    return header[len("Bearer "):].strip()


async def get_request_claims(request: Request) -> dict | None:
    token = _bearer_token(request)
    if token is None:
        return None
    cached_token = getattr(request.state, "_jwt_token", None)
    if cached_token == token:
        return getattr(request.state, "_jwt_claims", None)
    claims = await decode_token_claims_async(token)
    request.state._jwt_token = token
    request.state._jwt_claims = claims
    return claims


async def _token_user_id(db: AsyncSession, request: Request) -> int:
    claims = await get_request_claims(request)
    if claims is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Токен недействителен или истёк",
        )
    user_id = await resolve_user_id(db, claims)
    if user_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Токен не привязан к профилю СберУлыбки",
        )
    return user_id


async def get_current_user(request: Request, db: AsyncSession = Depends(get_db)) -> User:
    token = _bearer_token(request)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Требуется авторизация: передайте access token в заголовке Authorization",
        )
    user_id = await _token_user_id(db, request)
    return await get_user_or_404(db, user_id)


async def validate_optional_bearer(request: Request) -> None:
    token = _bearer_token(request)
    if token is None:
        return
    if await get_request_claims(request) is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Токен недействителен или истёк",
        )


async def require_staff(request: Request) -> None:
    token = _bearer_token(request)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Требуется авторизация: передайте access token в заголовке Authorization",
        )
    claims = await get_request_claims(request)
    if claims is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Токен недействителен или истёк",
        )
    if not is_operator_claims(claims):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Раздел доступен только оператору стенда",
        )


async def user_id_from_token_or_path(
    db: AsyncSession, request: Request, path_user_id: int
) -> int:
    token = _bearer_token(request)
    if token is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Требуется авторизация: передайте access token в заголовке Authorization",
        )
    claims = await get_request_claims(request)
    if claims is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Токен недействителен или истёк",
        )
    if is_operator_claims(claims):
        return path_user_id
    token_user_id = await resolve_user_id(db, claims)
    if token_user_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Токен не привязан к профилю СберУлыбки",
        )
    if token_user_id != path_user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Токен принадлежит другому пользователю",
        )
    return path_user_id
