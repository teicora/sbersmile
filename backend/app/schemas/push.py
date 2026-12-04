from datetime import datetime
import ipaddress
import socket
from urllib.parse import urlparse

from pydantic import BaseModel, Field, field_validator


_BLOCKED_HOST_SUFFIXES = (".local", ".internal", ".localhost", ".lan", ".home")


def is_valid_push_endpoint_syntax(endpoint: str) -> bool:
    parsed = urlparse(endpoint)
    if parsed.scheme != "https" or not parsed.hostname:
        return False
    if parsed.username or parsed.password:
        return False
    if parsed.port not in (None, 443):
        return False
    host = parsed.hostname.strip().lower().rstrip(".")
    if not host or host == "localhost" or host.endswith(_BLOCKED_HOST_SUFFIXES):
        return False
    try:
        ip = ipaddress.ip_address(host)
        return ip.is_global
    except ValueError:
        pass
    return "." in host


def is_safe_push_endpoint(endpoint: str, *, require_dns: bool = False) -> bool:
    if not is_valid_push_endpoint_syntax(endpoint):
        return False
    parsed = urlparse(endpoint)
    host = (parsed.hostname or "").strip().lower().rstrip(".")
    try:
        ip = ipaddress.ip_address(host)
        return ip.is_global
    except ValueError:
        pass
    try:
        infos = socket.getaddrinfo(host, parsed.port or 443, type=socket.SOCK_STREAM)
    except OSError:
        return not require_dns
    if not infos:
        return not require_dns
    for info in infos:
        sockaddr = info[4]
        try:
            ip = ipaddress.ip_address(sockaddr[0])
        except ValueError:
            return False
        if not ip.is_global:
            return False
    return True


class PushSubscriptionKeys(BaseModel):

    p256dh: str = Field(..., min_length=1, max_length=200)
    auth: str = Field(..., min_length=1, max_length=100)


class PushSubscribeRequest(BaseModel):

    endpoint: str = Field(..., min_length=8, max_length=500)
    keys: PushSubscriptionKeys

    @field_validator("endpoint")
    @classmethod
    def validate_endpoint(cls, value: str) -> str:
        if not is_valid_push_endpoint_syntax(value):
            raise ValueError("Недопустимый адрес push-подписки: требуется публичный HTTPS URL")
        return value


class PushSubscribeResponse(BaseModel):

    subscribed: bool
    user_id: int
    subscriptions: int


class VapidKeyResponse(BaseModel):

    public_key: str
    enabled: bool


class PushSendRequest(BaseModel):

    user_id: int | None = Field(default=None, ge=1, le=2_147_483_647)
    title: str = Field(..., min_length=1, max_length=80)
    body: str = Field(..., min_length=1, max_length=240)
    url: str | None = Field(default=None, max_length=200)


class PushSendResponse(BaseModel):

    sent: int
    failed: int
    subscriptions: int


class PushStatRow(BaseModel):

    user_id: int
    full_name: str
    phone: str
    active: int
    total: int
    last_success_at: datetime | None = None


class BiometricStateResponse(BaseModel):

    user_id: int
    status: str
    has_biometry: bool
    requested_at: datetime | None = None
    seconds_left: int
    verification_delay_seconds: int
    step_gosuslugi_biometry: bool
    step_sbol_linked: bool
    pinless_limit_rub: int = 1000
    charity_cashback_percent: int = 0


class AdminUserRow(BaseModel):

    id: int
    phone: str
    full_name: str
    city_name: str
    luchiki_balance: int
    streak_count: int
    biometrics_status: str
    has_biometry: bool
    push_subscriptions: int
    pinless_limit_rub: int = 1000
    charity_cashback_percent: int = 0
