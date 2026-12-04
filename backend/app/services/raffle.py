import logging
import secrets
from datetime import date, datetime, time, timedelta

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.constants import MOSCOW_TZ
from app.models.raffle_draw import RaffleDraw
from app.models.reward import UserReward
from app.models.user import User

logger = logging.getLogger("sbersmile.raffle")

RAFFLE_DRAW_WEEKDAY = 0
RAFFLE_DRAW_HOUR = 12


def _current_week_start(today: date) -> date:
    days_since_monday = (today.weekday() - RAFFLE_DRAW_WEEKDAY) % 7
    return today - timedelta(days=days_since_monday)


async def run_weekly_draw_if_due(session: AsyncSession) -> tuple[int, str] | None:
    now = datetime.now(MOSCOW_TZ)
    current_week = _current_week_start(now.date())
    draw_open_at = datetime.combine(current_week, time(RAFFLE_DRAW_HOUR, 0), tzinfo=MOSCOW_TZ)
    if now < draw_open_at:
        return None

    draw_week = current_week - timedelta(days=7)

    already = await session.scalar(select(RaffleDraw.id).where(RaffleDraw.week_start == draw_week))
    if already is not None:
        return None

    stmt = select(User.id, User.raffle_tickets).where(User.raffle_tickets > 0).order_by(User.id)
    if session.get_bind().dialect.name == "postgresql":
        stmt = stmt.with_for_update()
    users = (await session.execute(stmt)).all()
    if not users:
        session.add(
            RaffleDraw(
                week_start=draw_week,
                winner_user_id=None,
                tickets_in_pool=0,
                prize_promo=None,
            )
        )
        try:
            await session.commit()
        except IntegrityError:
            await session.rollback()
        return None

    total_tickets = sum(int(tickets) for _, tickets in users)
    roll = secrets.randbelow(total_tickets)
    cumulative = 0
    winner_id, winner_tickets = users[-1]
    for user_id, tickets in users:
        cumulative += int(tickets)
        if roll < cumulative:
            winner_id, winner_tickets = int(user_id), int(tickets)
            break

    prize_promo = f"RAFFLE-{secrets.token_hex(3).upper()}"
    session.add(
        RaffleDraw(
            week_start=draw_week,
            winner_user_id=winner_id,
            tickets_in_pool=total_tickets,
            prize_promo=prize_promo,
        )
    )
    session.add(
        UserReward(
            user_id=winner_id,
            reward_id=None,
            title="Победа в еженедельном розыгрыше",
            reward_type="promocode",
            cost_luchiki=0,
            promo_code=prize_promo,
            status="active",
            metadata_json={"source": "weekly_raffle", "week_start": draw_week.isoformat()},
        )
    )
    for user_id, tickets in users:
        await session.execute(
            update(User)
            .where(User.id == user_id, User.raffle_tickets >= tickets)
            .values(raffle_tickets=User.raffle_tickets - int(tickets))
            .execution_options(synchronize_session=False)
        )
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        return None
    logger.info(
        "Розыгрыш недели %s: победитель user_id=%s (%s из %s билетов), промокод %s",
        draw_week, winner_id, winner_tickets, total_tickets, prize_promo,
    )
    return winner_id, prize_promo
