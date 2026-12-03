import base64
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.rate_limit import check_rate_limit_factory
from app.core.security import require_staff, user_id_from_token_or_path
from app.db.session import get_db
from app.models.transaction import Transaction
from app.schemas.transaction import (
    SimulateTransactionRequest,
    SimulateTransactionResponse,
    TransactionOut,
)
from app.services.gamification import (
    get_user_or_404,
    serialize_transaction,
    simulate_payment,
)
from app.services.ws_manager import ws_manager

MAX_PG_INT32 = 2_147_483_647


class TransactionPage(BaseModel):

    items: list[TransactionOut]
    next_cursor: str | None = None


def _encode_cursor(created_at: datetime, tx_id: int) -> str:
    raw = f"{created_at.isoformat()}|{tx_id}"
    return base64.urlsafe_b64encode(raw.encode()).decode()


def _decode_cursor(cursor: str) -> tuple[datetime, int] | None:
    try:
        raw = base64.urlsafe_b64decode(cursor.encode()).decode()
        created_raw, id_raw = raw.rsplit("|", 1)
        created_at = datetime.fromisoformat(created_raw)
        if created_at.tzinfo is None:
            created_at = created_at.replace(tzinfo=timezone.utc)
        tx_id = int(id_raw)
        if not 1 <= tx_id <= MAX_PG_INT32:
            return None
        return created_at, tx_id
    except (ValueError, UnicodeDecodeError):
        return None

router = APIRouter(tags=["transactions"])

@router.post(
    "/transactions/simulate",
    response_model=SimulateTransactionResponse,
    summary="Симуляция оплаты на кассе (улыбка или карта) с WS-push в PWA",
    dependencies=[Depends(require_staff), Depends(check_rate_limit_factory("simulate"))],
)
async def simulate_terminal_transaction(
    payload: SimulateTransactionRequest,
    db: AsyncSession = Depends(get_db),
) -> SimulateTransactionResponse:
    return await simulate_payment(db, payload, ws_manager)

@router.get(
    "/transactions",
    response_model=TransactionPage,
    summary="История операций пользователя (курсорная пагинация)",
)
async def list_transactions(
    request: Request,
    user_id: int = Query(default=1),
    limit: int = Query(default=20, ge=1, le=100),
    cursor: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> TransactionPage:
    user_id = await user_id_from_token_or_path(db, request, user_id)
    await get_user_or_404(db, user_id)

    stmt = select(Transaction).where(Transaction.user_id == user_id)
    if cursor:
        decoded = _decode_cursor(cursor)
        if decoded is None:
            cursor = None
        else:
            cursor_created, cursor_id = decoded
            stmt = stmt.where(
                (Transaction.created_at < cursor_created)
                | ((Transaction.created_at == cursor_created) & (Transaction.id < cursor_id))
            )
    stmt = stmt.order_by(desc(Transaction.created_at), desc(Transaction.id)).limit(limit + 1)

    rows = list(await db.scalars(stmt))
    has_more = len(rows) > limit
    rows = rows[:limit]

    next_cursor = (
        _encode_cursor(rows[-1].created_at, rows[-1].id) if has_more and rows else None
    )
    return TransactionPage(
        items=[serialize_transaction(tx) for tx in rows],
        next_cursor=next_cursor,
    )
