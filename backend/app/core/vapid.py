from __future__ import annotations

import base64
import json
import logging
import os
from pathlib import Path
import tempfile

from cryptography.hazmat.primitives.asymmetric import ec

logger = logging.getLogger("sbersmile.vapid")


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def generate_vapid_keypair() -> tuple[str, str]:
    private_key = ec.generate_private_key(ec.SECP256R1())
    private_value = private_key.private_numbers().private_value
    public_point = private_key.public_key().public_numbers()

    public_key_b64 = _b64(
        b"\x04" + public_point.x.to_bytes(32, "big") + public_point.y.to_bytes(32, "big")
    )
    private_key_b64 = _b64(private_value.to_bytes(32, "big"))
    return public_key_b64, private_key_b64


def load_vapid_keys_file(path: str | Path) -> tuple[str, str] | None:
    target = Path(path)
    if not target.is_file():
        return None
    try:
        data = json.loads(target.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        logger.warning("Не удалось прочитать файл VAPID-ключей %s: %s", target, exc)
        return None
    if not isinstance(data, dict):
        return None
    public_key = data.get("VAPID_PUBLIC_KEY")
    private_key = data.get("VAPID_PRIVATE_KEY")
    if isinstance(public_key, str) and isinstance(private_key, str):
        public_key = public_key.strip()
        private_key = private_key.strip()
        if public_key and private_key:
            return public_key, private_key
    return None


def ensure_vapid_keys_file(path: str | Path) -> tuple[tuple[str, str], bool]:
    existing = load_vapid_keys_file(path)
    if existing is not None:
        return existing, False

    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    public_key, private_key = generate_vapid_keypair()
    payload = json.dumps(
        {
            "VAPID_PUBLIC_KEY": public_key,
            "VAPID_PRIVATE_KEY": private_key,
        },
        indent=2,
    )

    tmp_path: str | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=target.parent,
            prefix=".vapid-",
            suffix=".tmp",
            delete=False,
        ) as handle:
            tmp_path = handle.name
            handle.write(payload)
            handle.write("\n")
        if os.name == "posix":
            os.chmod(tmp_path, 0o600)
        os.replace(tmp_path, target)
    except Exception:
        if tmp_path is not None:
            try:
                os.unlink(tmp_path)
            except OSError:
                pass
        raise

    return (public_key, private_key), True
