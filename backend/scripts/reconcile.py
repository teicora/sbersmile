import asyncio
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.db.session import engine
from app.services.reconciliation import run_reconciliation


async def main() -> None:
    issues = await run_reconciliation()
    if issues:
        print("Найдены расхождения:")
        for issue in issues:
            print(f"  - {issue}")
        raise SystemExit(1)
    print("Сверка пройдена: агрегаты и леджер сходятся с транзакциями.")


if __name__ == "__main__":
    try:
        asyncio.run(main())
    finally:
        asyncio.run(engine.dispose())
