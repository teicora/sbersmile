from datetime import datetime
import logging

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.rate_limit import check_ip_or_user_rate_limit_factory
from app.core.config import get_settings
from app.core.constants import MOSCOW_TZ
from app.core.phone import normalize_phone
from app.core.security import (
    create_dev_token,
    get_current_user,
    get_request_claims,
    is_operator_claims,
    resolve_or_provision_user,
    resolve_user_id,
)
from app.db.session import get_db
from app.models.user import User
from app.schemas.user import UserSummaryOut
from app.services.gamification import build_user_summary
from app.services.iam_admin import create_iam_user, delete_iam_user, login_iam_user
from app.services.security_store import get_security_store

logger = logging.getLogger("sbersmile.auth")
router = APIRouter(tags=["auth"])

class DemoLoginRequest(BaseModel):

    user_id: int = Field(default=1, ge=1, le=2_147_483_647)

class TokenResponse(BaseModel):

    access_token: str
    token_type: str = "bearer"
    user_id: int
    expires_in_seconds: int

class WsTicketResponse(BaseModel):

    ticket: str
    expires_in_seconds: int

class MeResponse(BaseModel):

    user: UserSummaryOut
    is_new: bool

class RegisterRequest(BaseModel):

    phone: str = Field(min_length=10, max_length=20)
    password: str = Field(min_length=8, max_length=72)
    first_name: str = Field(min_length=1, max_length=60)
    last_name: str = Field(default="", max_length=60)

    @field_validator("first_name")
    @classmethod
    def validate_first_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Укажите имя")
        return cleaned

class RegisterResponse(BaseModel):

    user_id: int
    access_token: str | None = None
    refresh_token: str | None = None
    expires_in_seconds: int | None = None

@router.post(
    "/auth/demo-login",
    response_model=TokenResponse,
    summary="Выдать dev-токен демо-профилю (только development; в проде — Keycloak)",
)
async def demo_login(
    payload: DemoLoginRequest,
    db: AsyncSession = Depends(get_db),
) -> TokenResponse:
    settings = get_settings()
    if settings.ENVIRONMENT != "development":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Эндпоинт доступен только в development-окружении",
        )
    user = await db.scalar(select(User).where(User.id == payload.user_id))
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Пользователь с id={payload.user_id} не найден",
        )
    ttl_seconds = settings.ACCESS_TOKEN_TTL_MINUTES * 60
    return TokenResponse(
        access_token=create_dev_token(user.id),
        user_id=user.id,
        expires_in_seconds=ttl_seconds,
    )

@router.post(
    "/auth/register",
    response_model=RegisterResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Регистрация клиента: телефон, имя и пароль; аккаунт активен сразу",
    dependencies=[Depends(check_ip_or_user_rate_limit_factory("register"))],
)
async def register(
    payload: RegisterRequest,
    db: AsyncSession = Depends(get_db),
) -> RegisterResponse:
    settings = get_settings()
    if not settings.KEYCLOAK_URL:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Регистрация временно недоступна, попробуйте позже",
        )
    phone = normalize_phone(payload.phone)
    if phone is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Укажите корректный номер телефона",
        )
    existing = await db.scalar(select(User.id).where(User.phone == phone))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Этот телефон уже зарегистрирован — войдите по нему",
        )

    await create_iam_user(
        phone,
        payload.first_name.strip(),
        payload.last_name.strip(),
        payload.password,
    )

    full_name = f"{payload.first_name.strip()} {payload.last_name.strip()}".strip()
    user = User(
        phone=phone,
        full_name=full_name[:120],
        avatar_initials=(payload.first_name.strip()[:1] or "Н").upper(),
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
        existing_after = await db.scalar(select(User.id).where(User.phone == phone))
        if existing_after is None:
            try:
                await delete_iam_user(phone)
            except Exception as exc:
                logger.warning("Не удалось откатить пользователя IAM (%s): %s", phone, exc)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Пользователь с таким телефоном уже зарегистрирован",
        )
    except Exception:
        await db.rollback()
        try:
            await delete_iam_user(phone)
        except Exception as exc:
            logger.warning("Не удалось откатить пользователя IAM (%s): %s", phone, exc)
        raise
    await db.refresh(user)

    tokens = await login_iam_user(phone, payload.password)
    ttl_seconds = settings.ACCESS_TOKEN_TTL_MINUTES * 60
    return RegisterResponse(
        user_id=user.id,
        access_token=tokens["access_token"] if tokens else None,
        refresh_token=tokens["refresh_token"] if tokens else None,
        expires_in_seconds=ttl_seconds if tokens else None,
    )

@router.get(
    "/auth/me",
    response_model=MeResponse,
    summary="Профиль текущего пользователя по токену (JIT-провижининг при первом входе)",
)
async def read_auth_me(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> MeResponse:
    header = request.headers.get("Authorization")
    if not header or not header.startswith("Bearer "):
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
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Учётная запись оператора не привязана к профилю клиента",
        )
    known_id = await resolve_user_id(db, claims)
    user = await resolve_or_provision_user(db, claims)
    return MeResponse(
        user=await build_user_summary(db, user),
        is_new=known_id is None,
    )

@router.post(
    "/auth/ws-ticket",
    response_model=WsTicketResponse,
    summary="Одноразовый тикет для подключения к WebSocket",
)
async def create_ws_ticket(
    current_user: User = Depends(get_current_user),
) -> WsTicketResponse:
    settings = get_settings()
    store = await get_security_store()
    ticket = await store.put_ticket(current_user.id, settings.WS_TICKET_TTL_SECONDS)
    return WsTicketResponse(ticket=ticket, expires_in_seconds=settings.WS_TICKET_TTL_SECONDS)
