import uuid

import pytest

from app.services.room_store import (
    InMemoryRoomStore,
    NicknameTakenError,
    RoomFullError,
    RoomNotFoundError,
    RoomStatus,
)


@pytest.mark.asyncio
async def test_create_and_get_room_case_insensitive() -> None:
    store = InMemoryRoomStore(max_players=2)
    quiz_id = uuid.uuid4()
    room = await store.create_room(quiz_id=quiz_id, quiz_title="Networking Basics")

    assert len(room.code) == 6
    assert room.quiz_title == "Networking Basics"
    assert room.status == RoomStatus.LOBBY
    assert room.current_question_index == -1
    assert room.host_token

    fetched = await store.get_room(room.code.lower())
    assert fetched is room
    assert await store.get_room("ZZZZZZ") is None


@pytest.mark.asyncio
async def test_add_and_remove_players_enforces_uniqueness_and_capacity() -> None:
    store = InMemoryRoomStore(max_players=2)
    room = await store.create_room(quiz_id=uuid.uuid4(), quiz_title="Quiz")

    alice = await store.add_player(room.code, "Alice")
    assert alice.nickname == "Alice"
    assert alice.to_public() == {
        "player_id": alice.player_id,
        "nickname": "Alice",
        "connected": True,
    }

    with pytest.raises(NicknameTakenError):
        await store.add_player(room.code, "alice")

    bob = await store.add_player(room.code, "Bob")
    assert len(room.players) == 2

    with pytest.raises(RoomFullError):
        await store.add_player(room.code, "Charlie")

    removed = await store.remove_player(room.code, alice.player_id)
    assert removed is alice
    assert await store.remove_player(room.code, "missing") is None
    assert list(room.players.keys()) == [bob.player_id]


@pytest.mark.asyncio
async def test_unknown_room_errors() -> None:
    store = InMemoryRoomStore(max_players=2)

    with pytest.raises(RoomNotFoundError):
        await store.add_player("NOPE99", "Alice")

    with pytest.raises(RoomNotFoundError):
        await store.remove_player("NOPE99", "p1")

    with pytest.raises(RoomNotFoundError):
        await store.set_host_connected("NOPE99", True)
