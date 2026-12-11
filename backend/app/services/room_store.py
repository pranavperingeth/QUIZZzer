import secrets
import uuid
from abc import ABC, abstractmethod
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime
from enum import StrEnum
from typing import Any

from app.services.room_codes import generate_room_code


class RoomStatus(StrEnum):
    """Lifecycle states for a live quiz room."""

    LOBBY = "lobby"
    QUESTION_ACTIVE = "question_active"
    QUESTION_RESULTS = "question_results"
    GAME_OVER = "game_over"


@dataclass(frozen=True)
class RoomQuestion:
    """Immutable question snapshot stored inside a live room."""

    id: str
    prompt: str
    question_type: str
    image_url: str | None
    options: list[dict[str, Any]]
    correct_option_ids: list[int]
    time_limit_seconds: int
    base_points: int


class RoomNotFoundError(Exception):
    """Raised when a room code does not exist."""


class NicknameTakenError(Exception):
    """Raised when a player attempts to join with a nickname already in use."""


class RoomFullError(Exception):
    """Raised when a room has reached its player capacity."""


@dataclass
class Participant:
    """Player state inside a live quiz room."""

    player_id: str
    nickname: str
    connected: bool = True
    joined_at: datetime = field(default_factory=lambda: datetime.now(UTC))

    def to_public(self) -> dict[str, Any]:
        return {
            "player_id": self.player_id,
            "nickname": self.nickname,
            "connected": self.connected,
        }


@dataclass
class Room:
    """Ephemeral state for an active quiz room.

    Note: The MVP game engine mutates this Room instance directly; a future
    RedisRoomStore will need an explicit save/persist step after mutations.
    """

    code: str
    quiz_id: uuid.UUID
    quiz_title: str
    host_token: str
    status: RoomStatus = RoomStatus.LOBBY
    host_connected: bool = False
    players: dict[str, Participant] = field(default_factory=dict)
    questions: list[RoomQuestion] = field(default_factory=list)
    current_question_index: int = -1
    question_started_at_ms: int | None = None
    question_ends_at_ms: int | None = None
    created_at: datetime = field(default_factory=lambda: datetime.now(UTC))


class RoomStore(ABC):
    """Abstract room state store so MVP in-memory storage can swap cleanly to Redis later."""

    @abstractmethod
    async def create_room(
        self,
        quiz_id: uuid.UUID,
        quiz_title: str,
        questions: Sequence[RoomQuestion] = (),
    ) -> Room:
        """Create a new room and return its initial state."""

    @abstractmethod
    async def get_room(self, code: str) -> Room | None:
        """Return a room by code (case-insensitive) or None if missing."""

    @abstractmethod
    async def add_player(self, code: str, nickname: str) -> Participant:
        """Add a player to an existing room or raise a domain error."""

    @abstractmethod
    async def remove_player(self, code: str, player_id: str) -> Participant | None:
        """Remove a player from a room and return them, or None if absent."""

    @abstractmethod
    async def set_host_connected(self, code: str, connected: bool) -> None:
        """Update the host connection status for a room."""


class InMemoryRoomStore(RoomStore):
    """Process-local RoomStore for single-instance MVP development.

    Methods are `async def` to match the future RedisRoomStore interface, but
    contain no `await` points internally—so on a single asyncio event loop each
    method executes atomically without needing an `asyncio.Lock`.
    """

    def __init__(self, max_players: int = 50) -> None:
        self._max_players = max_players
        self._rooms: dict[str, Room] = {}

    async def create_room(
        self,
        quiz_id: uuid.UUID,
        quiz_title: str,
        questions: Sequence[RoomQuestion] = (),
    ) -> Room:
        code = generate_room_code(self._rooms)
        room = Room(
            code=code,
            quiz_id=quiz_id,
            quiz_title=quiz_title,
            host_token=secrets.token_urlsafe(24),
            questions=list(questions),
        )
        self._rooms[code] = room
        return room

    async def get_room(self, code: str) -> Room | None:
        return self._rooms.get(code.upper())

    async def add_player(self, code: str, nickname: str) -> Participant:
        room = self._rooms.get(code.upper())
        if room is None:
            raise RoomNotFoundError(f"Room '{code}' not found.")

        if len(room.players) >= self._max_players:
            raise RoomFullError("Room has reached maximum capacity.")

        normalized_target = nickname.casefold()
        if any(p.nickname.casefold() == normalized_target for p in room.players.values()):
            raise NicknameTakenError(f"Nickname '{nickname}' is already taken in this room.")

        player_id = secrets.token_urlsafe(8)
        while player_id in room.players:
            player_id = secrets.token_urlsafe(8)

        participant = Participant(player_id=player_id, nickname=nickname)
        room.players[player_id] = participant
        return participant

    async def remove_player(self, code: str, player_id: str) -> Participant | None:
        room = self._rooms.get(code.upper())
        if room is None:
            raise RoomNotFoundError(f"Room '{code}' not found.")
        return room.players.pop(player_id, None)

    async def set_host_connected(self, code: str, connected: bool) -> None:
        room = self._rooms.get(code.upper())
        if room is None:
            raise RoomNotFoundError(f"Room '{code}' not found.")
        room.host_connected = connected

    def reset(self) -> None:
        """Clear all rooms (for test isolation)."""
        self._rooms.clear()


room_store = InMemoryRoomStore()


def get_room_store() -> RoomStore:
    """FastAPI dependency returning the active RoomStore."""
    return room_store
