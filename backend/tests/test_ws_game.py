import asyncio
import time
import uuid

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.main import app
from app.services.room_store import Room, RoomQuestion, room_store


def _make_questions() -> list[RoomQuestion]:
    return [
        RoomQuestion(
            id="q-1",
            prompt="First question?",
            question_type="mcq",
            image_url=None,
            options=[{"id": 0, "text": "Yes"}, {"id": 1, "text": "No"}],
            correct_option_ids=[0],
            time_limit_seconds=1,
            base_points=1000,
        ),
        RoomQuestion(
            id="q-2",
            prompt="Second question?",
            question_type="mcq",
            image_url=None,
            options=[{"id": 0, "text": "Alpha"}, {"id": 1, "text": "Beta"}],
            correct_option_ids=[1],
            time_limit_seconds=1,
            base_points=1000,
        ),
    ]


def _create_game_room() -> Room:
    return asyncio.run(
        room_store.create_room(
            uuid.uuid4(),
            "Game Quiz",
            questions=_make_questions(),
        )
    )


def _join_host(ws, host_token: str) -> dict:
    ws.send_json(
        {
            "type": "JOIN_ROOM",
            "payload": {"nickname": "Host", "role": "host", "host_token": host_token},
        }
    )
    return ws.receive_json()


def _join_player(ws, nickname: str = "Alice") -> dict:
    ws.send_json({"type": "JOIN_ROOM", "payload": {"nickname": nickname}})
    return ws.receive_json()


def test_start_game_preconditions_and_not_host() -> None:
    room = _create_game_room()

    with (
        TestClient(app) as client,
        client.websocket_connect(f"/ws/rooms/{room.code}") as ws_host,
    ):
        _join_host(ws_host, room.host_token)

        # No players yet
        ws_host.send_json({"type": "START_GAME", "payload": {}})
        err = ws_host.receive_json()
        assert err["type"] == "ERROR"
        assert err["payload"]["code"] == "NO_PLAYERS"

        with client.websocket_connect(f"/ws/rooms/{room.code}") as ws_player:
            _join_player(ws_player, "Alice")
            assert ws_host.receive_json()["type"] == "PLAYER_JOINED"

            ws_player.send_json({"type": "START_GAME", "payload": {}})
            not_host = ws_player.receive_json()
            assert not_host["type"] == "ERROR"
            assert not_host["payload"]["code"] == "NOT_HOST"


def test_question_lifecycle_timer_and_end_game_cancels_timer() -> None:
    room = _create_game_room()

    with (
        TestClient(app) as client,
        client.websocket_connect(f"/ws/rooms/{room.code}") as ws_host,
        client.websocket_connect(f"/ws/rooms/{room.code}") as ws_player,
    ):
        _join_host(ws_host, room.host_token)
        _join_player(ws_player, "Alice")
        assert ws_host.receive_json()["type"] == "PLAYER_JOINED"

        ws_host.send_json({"type": "START_GAME", "payload": {}})

        q_host = ws_host.receive_json()
        q_player = ws_player.receive_json()
        assert q_host["type"] == "QUESTION_STARTED"
        assert q_player["type"] == "QUESTION_STARTED"
        assert q_player["payload"]["question_index"] == 0
        assert q_player["payload"]["total_questions"] == 2
        assert q_player["payload"]["ends_at"] - q_player["payload"]["started_at"] == 1000
        assert "correct_option_ids" not in q_player["payload"]

        # Premature NEXT_QUESTION rejected
        ws_host.send_json({"type": "NEXT_QUESTION", "payload": {}})
        err = ws_host.receive_json()
        assert err["type"] == "ERROR"
        assert err["payload"]["code"] == "INVALID_STATE"

        # Wait ~1s for server timer to fire QUESTION_ENDED
        res_host = ws_host.receive_json()
        res_player = ws_player.receive_json()
        assert res_host["type"] == "QUESTION_ENDED"
        assert res_player["type"] == "QUESTION_ENDED"
        assert res_player["payload"] == {
            "question_index": 0,
            "correct_option_ids": [0],
            "is_last_question": False,
        }

        # Advance to question 2 then immediately END_GAME
        ws_host.send_json({"type": "NEXT_QUESTION", "payload": {}})
        q2_host = ws_host.receive_json()
        q2_player = ws_player.receive_json()
        assert q2_host["payload"]["question_index"] == 1
        assert q2_player["payload"]["question_index"] == 1

        ws_host.send_json({"type": "END_GAME", "payload": {}})
        end_host = ws_host.receive_json()
        end_player = ws_player.receive_json()
        assert end_host == {"type": "GAME_ENDED", "payload": {"reason": "ended_by_host"}}
        assert end_player == {"type": "GAME_ENDED", "payload": {"reason": "ended_by_host"}}

        # Wait longer than the 1s question timer and verify timer was cancelled
        time.sleep(1.2)
        ws_player.send_json({"type": "PING", "payload": {"client_ts": 777}})
        pong = ws_player.receive_json()
        assert pong["type"] == "PONG"
        assert pong["payload"]["client_ts"] == 777


def test_late_player_rejected_and_host_reconnect_syncs_active_question() -> None:
    room = _create_game_room()

    with (
        TestClient(app) as client,
        client.websocket_connect(f"/ws/rooms/{room.code}") as ws_player,
    ):
        _join_player(ws_player, "Alice")

        with client.websocket_connect(f"/ws/rooms/{room.code}") as ws_host:
            _join_host(ws_host, room.host_token)
            assert ws_player.receive_json()["type"] == "HOST_STATUS"

            ws_host.send_json({"type": "START_GAME", "payload": {}})
            assert ws_host.receive_json()["type"] == "QUESTION_STARTED"
            assert ws_player.receive_json()["type"] == "QUESTION_STARTED"

        # Host disconnected
        assert ws_player.receive_json() == {"type": "HOST_STATUS", "payload": {"connected": False}}

        # Late player rejected
        with client.websocket_connect(f"/ws/rooms/{room.code}") as ws_late:
            ws_late.send_json({"type": "JOIN_ROOM", "payload": {"nickname": "Bob"}})
            err = ws_late.receive_json()
            assert err["type"] == "ERROR"
            assert err["payload"]["code"] == "GAME_ALREADY_STARTED"
            with pytest.raises(WebSocketDisconnect) as exc_info:
                ws_late.receive_json()
            assert exc_info.value.code == 4009

        # Host reconnects mid-question and receives synced state
        with client.websocket_connect(f"/ws/rooms/{room.code}") as ws_host_rejoin:
            sync = _join_host(ws_host_rejoin, room.host_token)
            assert sync["type"] == "ROOM_STATE_SYNC"
            assert sync["payload"]["status"] == "question_active"
            assert sync["payload"]["current_question"]["question_index"] == 0


def test_completing_last_question_via_next_question_ends_game() -> None:
    room = asyncio.run(
        room_store.create_room(
            uuid.uuid4(),
            "Single Q Quiz",
            questions=[_make_questions()[0]],
        )
    )

    with (
        TestClient(app) as client,
        client.websocket_connect(f"/ws/rooms/{room.code}") as ws_host,
        client.websocket_connect(f"/ws/rooms/{room.code}") as ws_player,
    ):
        _join_host(ws_host, room.host_token)
        _join_player(ws_player, "Alice")
        assert ws_host.receive_json()["type"] == "PLAYER_JOINED"

        ws_host.send_json({"type": "START_GAME", "payload": {}})
        assert ws_host.receive_json()["type"] == "QUESTION_STARTED"
        assert ws_player.receive_json()["type"] == "QUESTION_STARTED"

        res_host = ws_host.receive_json()
        res_player = ws_player.receive_json()
        assert res_host["payload"]["is_last_question"] is True
        assert res_player["payload"]["is_last_question"] is True

        ws_host.send_json({"type": "NEXT_QUESTION", "payload": {}})
        assert ws_host.receive_json() == {"type": "GAME_ENDED", "payload": {"reason": "completed"}}
        assert ws_player.receive_json() == {"type": "GAME_ENDED", "payload": {"reason": "completed"}}
