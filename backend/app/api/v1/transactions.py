from fastapi import APIRouter, Depends, Query
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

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

router = APIRouter(tags=["transactions"])

@router.post(
    "/transactions/simulate",
    response_model=SimulateTransactionResponse,
    summary="Симуляция оплаты на кассе (улыбка или карта) с WS-push в PWA",
)
async def simulate_terminal_transaction(
    payload: SimulateTransactionRequest,
    db: AsyncSession = Depends(get_db),
) -> SimulateTransactionResponse:
    return await simulate_payment(db, payload, ws_manager)

@router.get(
    "/transactions",
    response_model=list[TransactionOut],
    summary="История операций пользователя",
)
async def list_transactions(
    user_id: int = Query(default=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
) -> list[TransactionOut]:
    await get_user_or_404(db, user_id)
    rows = list(
        await db.scalars(
            select(Transaction)
            .where(Transaction.user_id == user_id)
            .order_by(desc(Transaction.created_at), desc(Transaction.id))
            .limit(limit)
        )
    )
    return [serialize_transaction(tx) for tx in rows]
