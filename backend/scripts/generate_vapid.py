from __future__ import annotations

import argparse
import logging
import os
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.core.vapid import ensure_vapid_keys_file, generate_vapid_keypair

logger = logging.getLogger("sbersmile.vapid")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--ensure", nargs="?", const="", default=None)
    args = parser.parse_args(argv)

    if args.ensure is None:
        public_key, private_key = generate_vapid_keypair()
        print("VAPID_PUBLIC_KEY=" + public_key)
        print("VAPID_PRIVATE_KEY=" + private_key)
        return 0

    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")

    env_public = os.environ.get("VAPID_PUBLIC_KEY", "").strip()
    env_private = os.environ.get("VAPID_PRIVATE_KEY", "").strip()
    if env_public and env_private:
        logger.info("VAPID-ключи уже заданы через переменные окружения.")
        return 0

    target = args.ensure or os.environ.get("VAPID_KEYS_FILE", "").strip()
    if not target:
        logger.error("Не указан путь для сохранения VAPID-ключей (аргумент --ensure или VAPID_KEYS_FILE).")
        return 1

    _, created = ensure_vapid_keys_file(target)
    if created:
        logger.info("Сгенерированы новые VAPID-ключи и сохранены в %s.", target)
    else:
        logger.info("Используются существующие VAPID-ключи из %s.", target)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
