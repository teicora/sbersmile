from datetime import datetime, timezone
import json
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.rate_limit import check_ip_or_user_rate_limit_factory
from app.core.config import get_settings
from app.core.security import get_request_claims, resolve_user_id
from app.db.session import get_db
from app.services.kafka_producer import send_analytics_event

router = APIRouter(tags=["analytics"])

MAX_ANALYTICS_PAYLOAD_BYTES = 4096


class AnalyticsEventRequest(BaseModel):

    event_id: UUID = Field(default_factory=uuid4)
    session_id: str = Field(min_length=8, max_length=64)
    type: str = Field(pattern="^(page_view|click|onboarding_step|screen_time)$")
    page: str | None = Field(default=None, max_length=64)
    user_id: int | None = None
    payload: dict = Field(default_factory=dict)


class AnalyticsEventAccepted(BaseModel):

    accepted: bool


@router.post(
    "/analytics/events",
    response_model=AnalyticsEventAccepted,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Продуктовое событие из PWA для аналитического контура",
    dependencies=[Depends(check_ip_or_user_rate_limit_factory("analytics"))],
)
async def accept_analytics_event(
    request: Request,
    payload: AnalyticsEventRequest,
    db: AsyncSession = Depends(get_db),
) -> AnalyticsEventAccepted:
    encoded_payload = json.dumps(payload.payload, ensure_ascii=False).encode("utf-8")
    if len(encoded_payload) > MAX_ANALYTICS_PAYLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Размер payload аналитического события превышает допустимый предел",
        )

    settings = get_settings()
    if not settings.ANALYTICS_EVENTS_ENABLED:
        return AnalyticsEventAccepted(accepted=False)
    token_user_id = None
    claims = await get_request_claims(request)
    if claims is not None:
        token_user_id = await resolve_user_id(db, claims)

    event = {
        "event_id": str(payload.event_id),
        "session_id": payload.session_id,
        "type": payload.type,
        "page": payload.page,
        "user_id": token_user_id,
        "payload": payload.payload,
        "occurred_at": datetime.now(timezone.utc).isoformat(),
    }
    accepted = await send_analytics_event(
        settings.ANALYTICS_TOPIC,
        payload.session_id,
        json.dumps(event, ensure_ascii=False).encode("utf-8"),
    )
    return AnalyticsEventAccepted(accepted=accepted)
