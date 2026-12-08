from datetime import UTC, datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator


class WsEnvelope(BaseModel):
    """Typed envelope for every WebSocket message."""

    type: str = Field(min_length=1, max_length=50)
    payload: dict[str, Any] = Field(default_factory=dict)


class JoinRoomPayload(BaseModel):
    """Payload sent as the first WebSocket message to enter a room."""

    nickname: str = Field(min_length=1, max_length=20)
    role: Literal["player", "host"] = "player"
    host_token: str | None = None

    @field_validator("nickname")
    @classmethod
    def strip_nickname(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Nickname cannot be blank.")
        return stripped


def server_message(type_: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
    """Build a JSON-serializable server WebSocket message envelope."""
    return {"type": type_, "payload": payload or {}}


def now_ms() -> int:
    """Return current UTC timestamp in milliseconds."""
    return int(datetime.now(UTC).timestamp() * 1000)
