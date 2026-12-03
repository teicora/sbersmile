import re

_DIGITS_ONLY = re.compile(r"\D+")


def normalize_phone(raw: str | None) -> str | None:
    digits = _DIGITS_ONLY.sub("", raw or "")
    if not digits:
        return None
    if len(digits) == 11 and digits[0] == "8":
        digits = "7" + digits[1:]
    elif len(digits) == 10:
        digits = "7" + digits
    if not 10 <= len(digits) <= 15:
        return None
    return "+" + digits
