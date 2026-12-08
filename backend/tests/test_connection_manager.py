from typing import Any

import pytest

from app.ws.connection_manager import ConnectionManager


class FakeWebSocket:
    def __init__(self) -> None:
        self.sent: list[dict[str, Any]] = []

    async def send_json(self, message: dict[str, Any]) -> None:
        self.sent.append(message)


class BrokenWebSocket:
    async def send_json(self, _message: dict[str, Any]) -> None:
        raise RuntimeError("socket closed")


@pytest.mark.asyncio
async def test_broadcast_reaches_room_except_excluded_and_isolates_rooms() -> None:
    cm = ConnectionManager()
    ws_a = FakeWebSocket()
    ws_b = FakeWebSocket()
    ws_other = FakeWebSocket()

    cm.connect("ABCD23", "p1", ws_a)  # type: ignore[arg-type]
    cm.connect("ABCD23", "p2", ws_b)  # type: ignore[arg-type]
    cm.connect("XYZ789", "p3", ws_other)  # type: ignore[arg-type]

    msg = {"type": "PING", "payload": {}}
    await cm.broadcast("abcd23", msg, exclude={"p1"})

    assert ws_a.sent == []
    assert ws_b.sent == [msg]
    assert ws_other.sent == []


@pytest.mark.asyncio
async def test_broken_socket_pruned_on_broadcast_and_empty_room_removed() -> None:
    cm = ConnectionManager()
    good_ws = FakeWebSocket()
    bad_ws = BrokenWebSocket()

    cm.connect("ROOM01", "good", good_ws)  # type: ignore[arg-type]
    cm.connect("ROOM01", "bad", bad_ws)  # type: ignore[arg-type]
    assert cm.connection_count("ROOM01") == 2

    msg = {"type": "TEST", "payload": {"n": 1}}
    await cm.broadcast("ROOM01", msg)

    assert good_ws.sent == [msg]
    assert not cm.is_connected("ROOM01", "bad")
    assert cm.connection_count("ROOM01") == 1

    cm.disconnect("ROOM01", "good")
    assert cm.connection_count("ROOM01") == 0
    assert "ROOM01" not in cm._rooms
