import uuid

from pydantic import BaseModel


class RoomCreate(BaseModel):
    """Payload to open a new live quiz room."""

    quiz_id: uuid.UUID


class RoomCreated(BaseModel):
    """Response returned to the host when a room is created."""

    room_code: str
    host_token: str
    quiz_id: uuid.UUID
    quiz_title: str


class RoomInfo(BaseModel):
    """Public room summary returned when looking up a room code."""

    room_code: str
    quiz_title: str
    status: str
    player_count: int
    host_connected: bool
