import asyncio
import uuid

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.main import app
from app.services.room_store import room_store


def _create_test_room(title: str = "Test Quiz"):
    return asyncio.run(room_store.create_room(uuid.uuid4(), title))


def test_player_join_and_live_roster_broadcast() -> None:
    room = _create_test_room("WebSocket Quiz")

    with (
        TestClient(app) as client,
        client.websocket_connect(f"/ws/rooms/{room.code.lower()}") as ws_alice,
    ):
        ws_alice.send_json({"type": "JOIN_ROOM", "payload": {"nickname": "Alice"}})
        sync_alice = ws_alice.receive_json()

        assert sync_alice["type"] == "ROOM_STATE_SYNC"
        assert sync_alice["payload"]["room_code"] == room.code
        assert sync_alice["payload"]["you"]["nickname"] == "Alice"
        assert sync_alice["payload"]["you"]["role"] == "player"
        assert len(sync_alice["payload"]["players"]) == 1

        with client.websocket_connect(f"/ws/rooms/{room.code}") as ws_bob:
            ws_bob.send_json({"type": "JOIN_ROOM", "payload": {"nickname": "Bob"}})
            sync_bob = ws_bob.receive_json()
            assert sync_bob["type"] == "ROOM_STATE_SYNC"
            assert len(sync_bob["payload"]["players"]) == 2

            joined_event = ws_alice.receive_json()
            assert joined_event["type"] == "PLAYER_JOINED"
            assert joined_event["payload"]["player"]["nickname"] == "Bob"
            assert joined_event["payload"]["player_count"] == 2

        left_event = ws_alice.receive_json()
        assert left_event["type"] == "PLAYER_LEFT"
        assert left_event["payload"]["nickname"] == "Bob"
        assert left_event["payload"]["player_count"] == 1


def test_concurrent_rooms_are_isolated() -> None:
    room1 = _create_test_room("Room One")
    room2 = _create_test_room("Room Two")

    with (
        TestClient(app) as client, client.websocket_connect(f"/ws/rooms/{room1.code}") as ws1,
        client.websocket_connect(f"/ws/rooms/{room2.code}") as ws2,
    ):
        ws1.send_json({"type": "JOIN_ROOM", "payload": {"nickname": "Alice"}})
        assert ws1.receive_json()["type"] == "ROOM_STATE_SYNC"

        ws2.send_json({"type": "JOIN_ROOM", "payload": {"nickname": "Bob"}})
        assert ws2.receive_json()["type"] == "ROOM_STATE_SYNC"

        ws1.send_json({"type": "PING", "payload": {"client_ts": 12345}})
        pong = ws1.receive_json()
        assert pong["type"] == "PONG"
        assert pong["payload"]["client_ts"] == 12345


def test_unknown_room_returns_error_and_closes_4004() -> None:
    with TestClient(app) as client, client.websocket_connect("/ws/rooms/ZZZZZZ") as ws:
        err = ws.receive_json()
        assert err["type"] == "ERROR"
        assert err["payload"]["code"] == "ROOM_NOT_FOUND"
        with pytest.raises(WebSocketDisconnect) as exc_info:
            ws.receive_json()
        assert exc_info.value.code == 4004


def test_duplicate_nickname_returns_error_and_closes_4009() -> None:
    room = _create_test_room()

    with TestClient(app) as client, client.websocket_connect(f"/ws/rooms/{room.code}") as ws1:
        ws1.send_json({"type": "JOIN_ROOM", "payload": {"nickname": "Alice"}})
        assert ws1.receive_json()["type"] == "ROOM_STATE_SYNC"

        with client.websocket_connect(f"/ws/rooms/{room.code}") as ws2:
            ws2.send_json({"type": "JOIN_ROOM", "payload": {"nickname": "alice"}})
            err = ws2.receive_json()
            assert err["type"] == "ERROR"
            assert err["payload"]["code"] == "NICKNAME_TAKEN"
            with pytest.raises(WebSocketDisconnect) as exc_info:
                ws2.receive_json()
            assert exc_info.value.code == 4009


def test_first_message_must_be_join_room() -> None:
    room = _create_test_room()

    with TestClient(app) as client, client.websocket_connect(f"/ws/rooms/{room.code}") as ws:
        ws.send_json({"type": "PING", "payload": {}})
        err = ws.receive_json()
        assert err["type"] == "ERROR"
        assert err["payload"]["code"] == "NOT_JOINED"
        with pytest.raises(WebSocketDisconnect) as exc_info:
            ws.receive_json()
        assert exc_info.value.code == 4400


def test_host_auth_and_broadcast_status() -> None:
    room = _create_test_room()

    with TestClient(app) as client:
        with client.websocket_connect(f"/ws/rooms/{room.code}") as ws_bad:
            ws_bad.send_json(
                {
                    "type": "JOIN_ROOM",
                    "payload": {"nickname": "Host", "role": "host", "host_token": "wrong"},
                }
            )
            err = ws_bad.receive_json()
            assert err["type"] == "ERROR"
            assert err["payload"]["code"] == "INVALID_HOST_TOKEN"
            with pytest.raises(WebSocketDisconnect) as exc_info:
                ws_bad.receive_json()
            assert exc_info.value.code == 4003

        with client.websocket_connect(f"/ws/rooms/{room.code}") as ws_player:
            ws_player.send_json({"type": "JOIN_ROOM", "payload": {"nickname": "Alice"}})
            assert ws_player.receive_json()["type"] == "ROOM_STATE_SYNC"

            with client.websocket_connect(f"/ws/rooms/{room.code}") as ws_host:
                ws_host.send_json(
                    {
                        "type": "JOIN_ROOM",
                        "payload": {
                            "nickname": "Pranav",
                            "role": "host",
                            "host_token": room.host_token,
                        },
                    }
                )
                host_sync = ws_host.receive_json()
                assert host_sync["type"] == "ROOM_STATE_SYNC"
                assert host_sync["payload"]["you"]["role"] == "host"
                assert host_sync["payload"]["host_connected"] is True

                status_msg = ws_player.receive_json()
                assert status_msg == {"type": "HOST_STATUS", "payload": {"connected": True}}


def test_invalid_json_after_join_stays_connected() -> None:
    room = _create_test_room()

    with TestClient(app) as client, client.websocket_connect(f"/ws/rooms/{room.code}") as ws:
        ws.send_json({"type": "JOIN_ROOM", "payload": {"nickname": "Alice"}})
        assert ws.receive_json()["type"] == "ROOM_STATE_SYNC"

        ws.send_text("not json")
        err = ws.receive_json()
        assert err["type"] == "ERROR"
        assert err["payload"]["code"] == "INVALID_MESSAGE"

        ws.send_json({"type": "PING", "payload": {"client_ts": 99}})
        pong = ws.receive_json()
        assert pong["type"] == "PONG"
        assert pong["payload"]["client_ts"] == 99
