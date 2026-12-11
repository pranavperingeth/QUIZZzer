import re
import uuid

import pytest
from httpx import AsyncClient

from app.services.room_store import room_store

ROOM_CODE_PATTERN = re.compile(r"^[A-HJ-NP-Z2-9]{6}$")


@pytest.mark.asyncio
async def test_create_and_lookup_room(client: AsyncClient) -> None:
    quiz_resp = await client.post(
        "/api/quizzes",
        json={"title": "Live Science Quiz", "description": "", "host_name": "Host"},
    )
    quiz_id = quiz_resp.json()["id"]

    await client.post(
        f"/api/quizzes/{quiz_id}/questions",
        json={
            "prompt": "What is H2O?",
            "options": [
                {"id": 0, "text": "Water"},
                {"id": 1, "text": "Helium"},
            ],
            "correct_option_ids": [0],
        },
    )

    room_resp = await client.post("/api/rooms", json={"quiz_id": quiz_id})
    assert room_resp.status_code == 201
    created = room_resp.json()
    assert ROOM_CODE_PATTERN.match(created["room_code"])
    assert created["host_token"]
    assert created["quiz_id"] == quiz_id
    assert created["quiz_title"] == "Live Science Quiz"

    lookup_resp = await client.get(f"/api/rooms/{created['room_code'].lower()}")
    assert lookup_resp.status_code == 200
    info = lookup_resp.json()
    assert info["room_code"] == created["room_code"]
    assert info["quiz_title"] == "Live Science Quiz"
    assert info["status"] == "lobby"
    assert info["player_count"] == 0
    assert info["host_connected"] is False
    assert "host_token" not in info

    stored_room = await room_store.get_room(created["room_code"])
    assert stored_room is not None
    assert len(stored_room.questions) == 1
    assert stored_room.questions[0].prompt == "What is H2O?"
    assert stored_room.questions[0].correct_option_ids == [0]


@pytest.mark.asyncio
async def test_create_room_validation_and_not_found(client: AsyncClient) -> None:
    missing_quiz = await client.post("/api/rooms", json={"quiz_id": str(uuid.uuid4())})
    assert missing_quiz.status_code == 404

    empty_quiz = await client.post(
        "/api/quizzes",
        json={"title": "Empty Quiz", "description": "", "host_name": "Host"},
    )
    empty_id = empty_quiz.json()["id"]

    no_questions = await client.post("/api/rooms", json={"quiz_id": empty_id})
    assert no_questions.status_code == 422

    missing_room = await client.get("/api/rooms/ZZZZZZ")
    assert missing_room.status_code == 404
