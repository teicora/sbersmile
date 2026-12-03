from __future__ import annotations

import base64

from cryptography.hazmat.primitives.asymmetric import ec


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def main() -> None:
    private_key = ec.generate_private_key(ec.SECP256R1())
    private_value = private_key.private_numbers().private_value
    public_point = private_key.public_key().public_numbers()

    print("VAPID_PUBLIC_KEY=" + _b64(b"\x04" + public_point.x.to_bytes(32, "big") + public_point.y.to_bytes(32, "big")))
    print("VAPID_PRIVATE_KEY=" + _b64(private_value.to_bytes(32, "big")))


if __name__ == "__main__":
    main()
