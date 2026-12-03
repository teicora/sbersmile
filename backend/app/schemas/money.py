from decimal import ROUND_HALF_UP, Decimal
from typing import Annotated

from pydantic import PlainSerializer

KOPECKS = Decimal("0.01")


def _format_rub(value: object) -> str:
    amount = value if isinstance(value, Decimal) else Decimal(str(value))
    return format(amount.quantize(KOPECKS, rounding=ROUND_HALF_UP), "f")


Rub = Annotated[Decimal, PlainSerializer(_format_rub, return_type=str)]
