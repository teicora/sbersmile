from datetime import datetime
from typing import Any
from pydantic import BaseModel

class WSEventEnvelope(BaseModel):

    event: str
    event_id: str
    timestamp: datetime
    user_id: int
    payload: dict[str, Any]
