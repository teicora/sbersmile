from app.db.session import AsyncSessionLocal as SessionLocal, engine


async def dispose() -> None:
    await engine.dispose()
