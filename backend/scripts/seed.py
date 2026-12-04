import asyncio
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import logging
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.cities import EXTRA_RUSSIAN_CITIES
from app.core.constants import MOSCOW_TZ
from app.db.session import AsyncSessionLocal, engine
from app.models.achievement import Achievement, UserAchievement
from app.models.charity import CharityFund
from app.models.city import CityStat
from app.models.reward import Reward
from app.models.story import Story
from app.models.terminal import Terminal
from app.models.transaction import Transaction
from app.models.user import User

logger = logging.getLogger("sbersmile.seed")

async def _sync_postgres_sequences(session: AsyncSession) -> None:
    bind = session.get_bind()
    if bind.dialect.name != "postgresql":
        return

    tables = [
        "terminals",
        "charity_funds",
        "city_stats",
        "users",
        "transactions",
        "stories",
        "achievements",
        "user_achievements",
        "rewards",
        "user_rewards",
    ]
    for table in tables:
        await session.execute(
            text(
                f"SELECT setval(pg_get_serial_sequence('{table}', 'id'), "
                f"COALESCE((SELECT MAX(id) FROM {table}), 1), true)"
            )
        )

async def _seed_reference_data(session: AsyncSession, *, demo_data: bool) -> None:
    terminals = [
        Terminal(
            id=1,
            name="Кофейня «Снежинка»",
            category="coffee",
            address="пр. Ленина, 24",
            city_code="yakutsk",
            lat=62.0308,
            lng=129.7346,
            bonus_luchiki=10,
            promo_text="+10 Лучиков за утренний кофе",
        ),
        Terminal(
            id=2,
            name="Кофе Тайга",
            category="coffee",
            address="ул. Кирова, 18",
            city_code="yakutsk",
            lat=62.0295,
            lng=129.7289,
            bonus_luchiki=10,
            promo_text="+10 Лучиков к любому капучино",
        ),
        Terminal(
            id=3,
            name="ТРК «Туймаада» — Кофейня Север",
            category="coffee",
            address="ул. Орджоникидзе, 38",
            city_code="yakutsk",
            lat=62.0315,
            lng=129.7378,
            bonus_luchiki=5,
            promo_text="+5 Лучиков на кассе 1 этажа",
        ),
        Terminal(
            id=4,
            name="Азбука Севера",
            category="grocery",
            address="ул. Орджоникидзе, 36",
            city_code="yakutsk",
            lat=62.0322,
            lng=129.7391,
            bonus_luchiki=5,
            promo_text="+5 Лучиков за покупку от 300 ₽",
        ),
        Terminal(
            id=5,
            name="Гастроном «Туймаада»",
            category="grocery",
            address="пр. Ленина, 17",
            city_code="yakutsk",
            lat=62.0289,
            lng=129.7317,
            bonus_luchiki=10,
            promo_text="+10 Лучиков на кассах самообслуживания",
        ),
        Terminal(
            id=6,
            name="Фермерский маркет «Саха»",
            category="grocery",
            address="ул. Петра Алексеева, 15",
            city_code="yakutsk",
            lat=62.0352,
            lng=129.7272,
            bonus_luchiki=5,
            promo_text="+5 Лучиков и двойное доброе округление",
        ),
        Terminal(
            id=7,
            name="Кафе «Чорон»",
            category="cafe",
            address="пр. Ленина, 9",
            city_code="yakutsk",
            lat=62.0276,
            lng=129.7294,
            bonus_luchiki=15,
            promo_text="+15 Лучиков на бизнес-ланчи",
        ),
        Terminal(
            id=8,
            name="Пекарня «Тёплый хлеб»",
            category="cafe",
            address="ул. Ярославского, 19",
            city_code="yakutsk",
            lat=62.0266,
            lng=129.7355,
            bonus_luchiki=5,
            promo_text="+5 Лучиков за свежую выпечку",
        ),
        Terminal(
            id=9,
            name="Бистро «Полярная звезда»",
            category="cafe",
            address="ул. Аммосова, 6",
            city_code="yakutsk",
            lat=62.0274,
            lng=129.7421,
            bonus_luchiki=10,
            promo_text="+10 Лучиков за оплату без карты",
        ),
        Terminal(
            id=10,
            name="Аптека «Сахафарм»",
            category="pharmacy",
            address="пр. Ленина, 31",
            city_code="yakutsk",
            lat=62.0334,
            lng=129.7399,
            bonus_luchiki=5,
            promo_text="+5 Лучиков за витамины и заботу",
        ),
        Terminal(
            id=11,
            name="ЕАПТЕКА — Центр",
            category="pharmacy",
            address="ул. Кирова, 12",
            city_code="yakutsk",
            lat=62.0301,
            lng=129.7261,
            bonus_luchiki=10,
            promo_text="+10 Лучиков за первый заказ улыбкой",
        ),
    ]
    session.add_all(terminals)
    await session.flush()

    funds = [
        CharityFund(
            id=1,
            slug="yakutia-shelter",
            name="Приют для животных Якутии",
            category="Животные и Север",
            description="Утепление вольеров и корма для бездомных собак и кошек в морозы до -45°C.",
            icon_emoji="🐾",
            accent_color="#38BDF8",
            total_collected_rub=Decimal("222000.00") if demo_data else Decimal("0.00"),
            goal_rub=Decimal("300000.00"),
            supporters_count=1840 if demo_data else 0,
        ),
        CharityFund(
            id=2,
            slug="kids-help",
            name="Помощь детям",
            category="Дети и семьи",
            description="Адресная поддержка детских больниц, реабилитационных центров и семей.",
            icon_emoji="🧸",
            accent_color="#2CE651",
            total_collected_rub=Decimal("315000.00") if demo_data else Decimal("0.00"),
            goal_rub=Decimal("500000.00"),
            supporters_count=2650 if demo_data else 0,
        ),
        CharityFund(
            id=3,
            slug="forests-russia",
            name="Леса России",
            category="Экология",
            description="Восстановление таёжных лесов и высадка саженцев сибирского кедра.",
            icon_emoji="🌲",
            accent_color="#21A038",
            total_collected_rub=Decimal("196000.00") if demo_data else Decimal("0.00"),
            goal_rub=Decimal("400000.00"),
            supporters_count=1290 if demo_data else 0,
        ),
    ]
    session.add_all(funds)
    await session.flush()

    cities = [
        CityStat(
            id=1,
            code="yakutsk",
            name="Якутск",
            region_badge="Лидер по улыбкам на 1000",
            total_smiles=52400 if demo_data else 0,
            smiles_per_1000=Decimal("148.50") if demo_data else Decimal("0"),
            total_charity_rub=Decimal("222000.00") if demo_data else Decimal("0.00"),
            active_users_count=11200 if demo_data else 0,
            goal_title="Утепление приюта для животных Якутии",
            goal_progress_pct=Decimal("74.00") if demo_data else Decimal("0.00"),
            goal_smiles=70800,
        ),
        CityStat(
            id=2,
            code="kazan",
            name="Казань",
            region_badge="Татарстан",
            total_smiles=173400 if demo_data else 0,
            smiles_per_1000=Decimal("132.40") if demo_data else Decimal("0"),
            total_charity_rub=Decimal("684500.00") if demo_data else Decimal("0.00"),
            active_users_count=38400 if demo_data else 0,
            goal_title="Инклюзивные площадки для детей",
            goal_progress_pct=Decimal("68.00") if demo_data else Decimal("0.00"),
            goal_smiles=255000,
        ),
        CityStat(
            id=3,
            code="ekaterinburg",
            name="Екатеринбург",
            region_badge="Урал",
            total_smiles=184200 if demo_data else 0,
            smiles_per_1000=Decimal("119.80") if demo_data else Decimal("0"),
            total_charity_rub=Decimal("712300.00") if demo_data else Decimal("0.00"),
            active_users_count=41200 if demo_data else 0,
            goal_title="Посадка уральского леса",
            goal_progress_pct=Decimal("61.00") if demo_data else Decimal("0.00"),
            goal_smiles=302000,
        ),
        CityStat(
            id=4,
            code="novosibirsk",
            name="Новосибирск",
            region_badge="Сибирь",
            total_smiles=176500 if demo_data else 0,
            smiles_per_1000=Decimal("108.20") if demo_data else Decimal("0"),
            total_charity_rub=Decimal("645000.00") if demo_data else Decimal("0.00"),
            active_users_count=39600 if demo_data else 0,
            goal_title="Тёплая зима для приютов Сибири",
            goal_progress_pct=Decimal("55.00") if demo_data else Decimal("0.00"),
            goal_smiles=321000,
        ),
        CityStat(
            id=5,
            code="moscow",
            name="Москва",
            region_badge="Столица",
            total_smiles=1264000 if demo_data else 0,
            smiles_per_1000=Decimal("96.70") if demo_data else Decimal("0"),
            total_charity_rub=Decimal("4920000.00") if demo_data else Decimal("0.00"),
            active_users_count=289000 if demo_data else 0,
            goal_title="Фонд помощи детям и семьям",
            goal_progress_pct=Decimal("52.00") if demo_data else Decimal("0.00"),
            goal_smiles=2430000,
        ),
    ]
    session.add_all(cities)
    await session.flush()


async def _seed_rewards(session: AsyncSession) -> None:
    await _sync_postgres_sequences(session)
    desired_rewards = [
        Reward(
            code="weekly_raffle_ticket",
            title="Билет в розыгрыш 100 000 Спасибо",
            subtitle="Еженедельный розыгрыш 100 000 Спасибо и призов Сбера",
            partner_name="СберУлыбка",
            reward_type="raffle_ticket",
            cost_luchiki=25,
            charity_amount_rub=Decimal("0.00"),
            badge_text="Неделя",
            icon_name="Ticket",
            sort_order=1,
        ),
        Reward(
            code="sberboom_raffle_ticket",
            title="Колонка SberBoom Mini 2",
            subtitle="Билет в розыгрыш умной колонки с ассистентом Салют",
            partner_name="SberDevices",
            reward_type="raffle_ticket",
            cost_luchiki=50,
            charity_amount_rub=Decimal("0.00"),
            badge_text="Розыгрыш",
            icon_name="Trophy",
            sort_order=2,
        ),
        Reward(
            code="sber_merch_raffle",
            title="Зимний мерч СберУлыбки",
            subtitle="Билет на худи и термокружку HACK the ICE (10 призов)",
            partner_name="СберУлыбка",
            reward_type="raffle_ticket",
            cost_luchiki=35,
            charity_amount_rub=Decimal("0.00"),
            badge_text="Мерч",
            icon_name="Gift",
            sort_order=3,
        ),
        Reward(
            code="promo_coffee_100",
            title="Кофе за улыбку −100 ₽",
            subtitle="Скидка в кофейнях «Снежинка» и «Кофе Тайга»",
            partner_name="Кофейни Якутска",
            reward_type="promocode",
            cost_luchiki=60,
            charity_amount_rub=Decimal("0.00"),
            badge_text="Кофе",
            icon_name="Coffee",
            sort_order=4,
        ),
        Reward(
            code="promo_samokat_200",
            title="Промокод Самокат −200 ₽",
            subtitle="Скидка 200 ₽ на быструю доставку продуктов от 1 000 ₽",
            partner_name="Самокат",
            reward_type="promocode",
            cost_luchiki=80,
            charity_amount_rub=Decimal("0.00"),
            badge_text="Хит",
            icon_name="ShoppingBag",
            sort_order=5,
        ),
        Reward(
            code="promo_okko_30",
            title="Okko на 30 дней",
            subtitle="Фильмы и сериалы без рекламы по личному промокоду",
            partner_name="Okko",
            reward_type="promocode",
            cost_luchiki=90,
            charity_amount_rub=Decimal("0.00"),
            badge_text="Кино",
            icon_name="Gift",
            sort_order=6,
        ),
        Reward(
            code="sberprime_1m",
            title="СберПрайм на 1 месяц",
            subtitle="Подписка с повышенным кэшбэком, Okko и Звуком",
            partner_name="СберПрайм",
            reward_type="promocode",
            cost_luchiki=120,
            charity_amount_rub=Decimal("0.00"),
            badge_text="Топ",
            icon_name="Crown",
            sort_order=7,
        ),
        Reward(
            code="charity_boost_50",
            title="Перевод +50 ₽ в фонд",
            subtitle="Сбер направит дополнительные 50 ₽ в ваш выбранный фонд",
            partner_name="СберВместе",
            reward_type="charity_boost",
            cost_luchiki=60,
            charity_amount_rub=Decimal("50.00"),
            badge_text="Добро",
            icon_name="HeartHandshake",
            sort_order=8,
        ),
        Reward(
            code="streak_freeze",
            title="Заморозка стрика ×1",
            subtitle="Сохранит вашу серию улыбок при пропуске недели или оплате картой",
            partner_name="СберУлыбка",
            reward_type="streak_freeze",
            cost_luchiki=40,
            charity_amount_rub=Decimal("0.00"),
            badge_text="Защита",
            icon_name="Snowflake",
            sort_order=9,
        ),
        Reward(
            code="streak_freeze_pack_2",
            title="2 заморозки стрика",
            subtitle="Двойная страховка серии — выгоднее на 10 Лучиков",
            partner_name="СберУлыбка",
            reward_type="streak_freeze",
            cost_luchiki=70,
            charity_amount_rub=Decimal("0.00"),
            badge_text="Выгодно",
            icon_name="Shield",
            sort_order=10,
        ),
    ]
    existing_by_code = {
        r.code: r for r in (await session.scalars(select(Reward))).all()
    }
    for item in desired_rewards:
        existing = existing_by_code.get(item.code)
        if existing is None:
            session.add(item)
        else:
            existing.title = item.title
            existing.subtitle = item.subtitle
            existing.partner_name = item.partner_name
            existing.reward_type = item.reward_type
            existing.cost_luchiki = item.cost_luchiki
            existing.badge_text = item.badge_text
            existing.icon_name = item.icon_name
            existing.sort_order = item.sort_order
    await session.flush()


async def _seed_stories(session: AsyncSession, *, demo_data: bool) -> None:
    if await session.scalar(select(Story.id).limit(1)) is not None:
        return
    stories = [
        Story(
            id=1,
            fund_id=1,
            city_code="yakutsk",
            title="Битва городов",
            subtitle="Якутск #1 · 148,5 улыбок на 1 000 жителей",
            badge_text="Лидер рейтинга 🏆",
            body_text="Северная столица обгоняет Казань, Екатеринбург и Москву по вовлечённости в оплату улыбкой. Каждая ваша улыбка на кассе поднимает город в общем рейтинге.",
            impact_metric="148,5 улыбок / 1000 жителей",
            total_raised_rub=Decimal("222000.00"),
            total_smiles=52400 if demo_data else 0,
            base_personal_rub=Decimal("0.00"),
            gradient_theme="amber",
            cover_emoji="🏆",
            is_closed_campaign=False,
            sort_order=1,
        ),
        Story(
            id=2,
            fund_id=1,
            city_code="yakutsk",
            title="Приют Якутии",
            subtitle="Осталось 26% до завершения зимнего сбора",
            badge_text="Идёт сбор · 74%",
            body_text="Благодаря улыбкам жителей Якутска банк уже перевёл 222 000 ₽ на утепление вольеров и корма для приюта в морозы до −45°C.",
            impact_metric="48 тёплых вольеров профинансировано",
            total_raised_rub=Decimal("222000.00"),
            total_smiles=31400,
            base_personal_rub=Decimal("0.00"),
            gradient_theme="ice",
            cover_emoji="🐾",
            is_closed_campaign=False,
            sort_order=2,
        ),
        Story(
            id=3,
            fund_id=2,
            city_code="moscow",
            title="Помощь детям",
            subtitle="Итоги челленджа «СберВместе»",
            badge_text="Сбор закрыт ✓",
            body_text="64 200 оплат улыбкой превратились в 320 тёплых школьных наборов для детей из 14 регионов России.",
            impact_metric="320 наборов уже доставлено",
            total_raised_rub=Decimal("480000.00"),
            total_smiles=64200,
            base_personal_rub=Decimal("12.00"),
            gradient_theme="emerald",
            cover_emoji="🎒",
            is_closed_campaign=True,
            sort_order=3,
        ),
        Story(
            id=4,
            fund_id=3,
            city_code="novosibirsk",
            title="Леса России",
            subtitle="1 200 молодых кедров в Сибири",
            badge_text="Добрые итоги",
            body_text="Каждое доброе округление за счёт Сбера помогло закупить саженцы сибирского кедра и защитить таёжный лес.",
            impact_metric="1 200 саженцев высажено",
            total_raised_rub=Decimal("196000.00"),
            total_smiles=27800,
            base_personal_rub=Decimal("8.00"),
            gradient_theme="aurora",
            cover_emoji="🌲",
            is_closed_campaign=True,
            sort_order=4,
        ),
    ]
    session.add_all(stories)
    await session.flush()


async def _seed_achievements(session: AsyncSession) -> None:
    desired_achievements = [
        Achievement(
            id=1,
            code="first_smile",
            title="Первая улыбка",
            description="Совершите первую оплату улыбкой на терминале Сбера.",
            icon_name="Smile",
            category="onboarding",
            target_value=1,
            luchiki_reward=10,
            sort_order=1,
        ),
        Achievement(
            id=2,
            code="frost_smile",
            title="Морозная улыбка (-30°C)",
            description="Совершите 3 оплаты улыбкой в зимнем сезоне HACK the ICE.",
            icon_name="Snowflake",
            category="city",
            target_value=3,
            luchiki_reward=20,
            sort_order=2,
        ),
        Achievement(
            id=3,
            code="streak_5",
            title="Серия 5 недель",
            description="Достигните стрика из 5 недель подряд с оплатой улыбкой.",
            icon_name="Flame",
            category="streak",
            target_value=5,
            luchiki_reward=25,
            sort_order=3,
        ),
        Achievement(
            id=4,
            code="kind_heart",
            title="Доброе сердце",
            description="Соберите 50 ₽ в фонд «СберВместе» через доброе округление банка.",
            icon_name="Heart",
            category="charity",
            target_value=50,
            luchiki_reward=25,
            sort_order=4,
        ),
        Achievement(
            id=5,
            code="coffee_ambassador",
            title="Амбассадор кофе",
            description="Оплатите улыбкой 3 заказа в кофейнях.",
            icon_name="Coffee",
            category="streak",
            target_value=3,
            luchiki_reward=15,
            sort_order=5,
        ),
        Achievement(
            id=6,
            code="city_defender",
            title="Защитник города",
            description="Внесите 10 оплат улыбкой в зачёт «Битвы городов».",
            icon_name="Trophy",
            category="city",
            target_value=10,
            luchiki_reward=30,
            sort_order=6,
        ),
    ]
    existing_by_code = {
        a.code: a for a in (await session.scalars(select(Achievement))).all()
    }
    for item in desired_achievements:
        existing = existing_by_code.get(item.code)
        if existing is None:
            session.add(item)
        else:
            existing.title = item.title
            existing.description = item.description
            existing.icon_name = item.icon_name
            existing.category = item.category
            existing.target_value = item.target_value
            existing.luchiki_reward = item.luchiki_reward
            existing.sort_order = item.sort_order
    await session.flush()


def _reset_demo_progress(*users: User) -> None:
    for user in users:
        user.streak_count = 0
        user.max_streak = 0
        user.streak_at_risk = False
        user.luchiki_balance = 0
        user.total_luchiki_earned = 0
        user.xp = 0
        user.level = 1
        user.raffle_tickets = 0
        user.total_smiles_count = 0
        user.total_transactions_count = 0
        user.coffee_smiles_count = 0
        user.charity_monthly_spent = Decimal("0.00")
        user.total_charity_contributed = Decimal("0.00")
        user.last_smile_at = None
        user.last_smile_date = None


async def _seed_extra_cities(session: AsyncSession, *, demo_data: bool) -> None:
    existing_codes = set((await session.scalars(select(CityStat.code))).all())
    added = False
    for item in EXTRA_RUSSIAN_CITIES:
        if item["code"] in existing_codes:
            continue
        session.add(
            CityStat(
                code=item["code"],
                name=item["name"],
                region_badge=item["region_badge"],
                total_smiles=item["total_smiles"] if demo_data else 0,
                smiles_per_1000=item["smiles_per_1000"] if demo_data else Decimal("0"),
                total_charity_rub=item["total_charity_rub"] if demo_data else Decimal("0.00"),
                active_users_count=item["active_users_count"] if demo_data else 0,
                goal_title=item["goal_title"],
                goal_progress_pct=item["goal_progress_pct"] if demo_data else Decimal("0.00"),
                goal_smiles=item["goal_smiles"],
            )
        )
        added = True
    if added:
        await session.flush()


async def seed_database(session: AsyncSession, *, demo_data: bool = True) -> None:
    now = datetime.now(timezone.utc)
    period = now.astimezone(MOSCOW_TZ).strftime("%Y-%m")

    if await session.scalar(select(Terminal.id).limit(1)) is None:
        await _seed_reference_data(session, demo_data=demo_data)
    await _sync_postgres_sequences(session)
    await _seed_extra_cities(session, demo_data=demo_data)
    await _seed_rewards(session)
    await _seed_achievements(session)
    await _seed_stories(session, demo_data=demo_data)
    await session.flush()

    existing_user = await session.scalar(select(User.id).limit(1))
    if existing_user is not None:
        await _sync_postgres_sequences(session)
        await session.commit()
        logger.info("Справочники, сторис и каталог наград синхронизированы.")
        return

    alexey = User(
        id=1,
        phone="+79140000001",
        full_name="Алексей",
        avatar_initials="АЛ",
        city_code="yakutsk",
        has_biometry=True,
        biometrics_status="active",
        onboarding_branch="existing_bio",
        onboarding_completed=True,
        onboarding_bonus_awarded=True,
        step_gosuslugi_biometry=True,
        step_sbol_linked=True,
        step_first_payment=True,
        streak_count=4,
        max_streak=4,
        streak_freezes=1,
        streak_at_risk=False,
        luchiki_balance=85,
        total_luchiki_earned=115,
        xp=120,
        level=2,
        raffle_tickets=1,
        total_smiles_count=4,
        total_transactions_count=5,
        coffee_smiles_count=2,
        charity_rounding_enabled=True,
        charity_cashback_percent=20,
        charity_monthly_spent=Decimal("34.00"),
        charity_monthly_limit=Decimal("100.00"),
        charity_monthly_period=period,
        total_charity_contributed=Decimal("34.00"),
        selected_fund_id=1,
        pinless_limit_rub=1000,
        a11y_large_font=False,
        shield_notifications_enabled=True,
        shield_anti_spoofing_enabled=True,
        last_smile_at=now - timedelta(days=7),
        last_smile_date=(now - timedelta(days=7)).astimezone(MOSCOW_TZ).date(),
    )
    elena = User(
        id=2,
        phone="+79160000002",
        full_name="Елена",
        avatar_initials="ЕЛ",
        city_code="yakutsk",
        has_biometry=False,
        biometrics_status="none",
        onboarding_branch=None,
        onboarding_completed=False,
        step_gosuslugi_biometry=False,
        step_sbol_linked=False,
        step_first_payment=False,
        streak_count=0,
        max_streak=0,
        streak_freezes=1,
        streak_at_risk=False,
        luchiki_balance=0,
        total_luchiki_earned=0,
        xp=0,
        level=1,
        raffle_tickets=0,
        total_smiles_count=0,
        total_transactions_count=0,
        charity_rounding_enabled=False,
        charity_cashback_percent=0,
        charity_monthly_spent=Decimal("0.00"),
        charity_monthly_limit=Decimal("100.00"),
        charity_monthly_period=period,
        total_charity_contributed=Decimal("0.00"),
        selected_fund_id=None,
        pinless_limit_rub=1000,
        a11y_large_font=False,
    )
    if not demo_data:
        _reset_demo_progress(alexey, elena)

    session.add_all([alexey, elena])
    await session.flush()

    if not demo_data:
        await _sync_postgres_sequences(session)
        await session.commit()
        logger.info(
            "Справочники и профили засеяны (демо-транзакции и стартовые показатели пропущены: не development)."
        )
        return

    past_txs = [
        Transaction(
            user_id=1,
            terminal_id=8,
            fund_id=1,
            merchant_name="Пекарня «Тёплый хлеб»",
            merchant_category="cafe",
            city_code="yakutsk",
            amount=Decimal("145.00"),
            method="card",
            has_smile_terminal=True,
            luchiki_earned=0,
            bonus_luchiki=0,
            missed_luchiki=15,
            streak_before=0,
            streak_after=0,
            multiplier_applied=Decimal("1.0"),
            charity_rounding_rub=Decimal("0.00"),
            missed_charity_rub=Decimal("5.00"),
            streak_status="unchanged",
            created_at=now - timedelta(days=29),
        ),
        Transaction(
            user_id=1,
            terminal_id=1,
            fund_id=1,
            merchant_name="Кофейня «Снежинка»",
            merchant_category="coffee",
            city_code="yakutsk",
            amount=Decimal("211.00"),
            method="smile",
            has_smile_terminal=True,
            luchiki_earned=20,
            bonus_luchiki=10,
            missed_luchiki=0,
            streak_before=0,
            streak_after=1,
            multiplier_applied=Decimal("1.0"),
            charity_rounding_rub=Decimal("9.00"),
            missed_charity_rub=Decimal("0.00"),
            streak_status="incremented",
            created_at=now - timedelta(days=28),
        ),
        Transaction(
            user_id=1,
            terminal_id=4,
            fund_id=1,
            merchant_name="Азбука Севера",
            merchant_category="grocery",
            city_code="yakutsk",
            amount=Decimal("353.00"),
            method="smile",
            has_smile_terminal=True,
            luchiki_earned=15,
            bonus_luchiki=5,
            missed_luchiki=0,
            streak_before=1,
            streak_after=2,
            multiplier_applied=Decimal("1.0"),
            charity_rounding_rub=Decimal("7.00"),
            missed_charity_rub=Decimal("0.00"),
            streak_status="incremented",
            created_at=now - timedelta(days=21),
        ),
        Transaction(
            user_id=1,
            terminal_id=5,
            fund_id=1,
            merchant_name="Гастроном «Туймаада»",
            merchant_category="grocery",
            city_code="yakutsk",
            amount=Decimal("421.00"),
            method="smile",
            has_smile_terminal=True,
            luchiki_earned=25,
            bonus_luchiki=10,
            missed_luchiki=0,
            streak_before=2,
            streak_after=3,
            multiplier_applied=Decimal("1.5"),
            charity_rounding_rub=Decimal("9.00"),
            missed_charity_rub=Decimal("0.00"),
            streak_status="incremented",
            created_at=now - timedelta(days=14),
        ),
        Transaction(
            user_id=1,
            terminal_id=2,
            fund_id=1,
            merchant_name="Кофе Тайга",
            merchant_category="coffee",
            city_code="yakutsk",
            amount=Decimal("191.00"),
            method="smile",
            has_smile_terminal=True,
            luchiki_earned=25,
            bonus_luchiki=10,
            missed_luchiki=0,
            streak_before=3,
            streak_after=4,
            multiplier_applied=Decimal("1.5"),
            charity_rounding_rub=Decimal("9.00"),
            missed_charity_rub=Decimal("0.00"),
            streak_status="incremented",
            created_at=now - timedelta(days=7),
        ),
    ]
    session.add_all(past_txs)

    await session.flush()

    user_achievements = [
        UserAchievement(
            user_id=1,
            achievement_id=1,
            progress_value=1,
            unlocked=True,
            unlocked_at=now - timedelta(days=4),
        ),
        UserAchievement(
            user_id=1,
            achievement_id=2,
            progress_value=3,
            unlocked=True,
            unlocked_at=now - timedelta(days=14),
        ),
        UserAchievement(user_id=1, achievement_id=3, progress_value=4, unlocked=False),
        UserAchievement(user_id=1, achievement_id=4, progress_value=34, unlocked=False),
        UserAchievement(user_id=1, achievement_id=5, progress_value=2, unlocked=False),
        UserAchievement(user_id=1, achievement_id=6, progress_value=4, unlocked=False),
    ]
    session.add_all(user_achievements)


    await _sync_postgres_sequences(session)
    await session.commit()
    logger.info(
        "Демо-данные засеяны: 11 терминалов Якутска, Алексей id=1, 3 фонда, 5 городов, 4 сторис, 6 бейджей, 5 наград."
    )


async def main() -> None:
    from app.core.config import get_settings

    demo_data = get_settings().ENVIRONMENT == "development" or get_settings().SEED_DEMO_DATA
    async with AsyncSessionLocal() as session:
        if engine.dialect.name == "postgresql":
            await session.execute(text("SELECT pg_advisory_lock(hashtext('sbersmile_seed'))"))
            try:
                await seed_database(session, demo_data=demo_data)
            finally:
                await session.execute(text("SELECT pg_advisory_unlock(hashtext('sbersmile_seed'))"))
        else:
            await seed_database(session, demo_data=demo_data)
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
