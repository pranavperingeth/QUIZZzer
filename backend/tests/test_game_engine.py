import uuid

import pytest

from app.services.game_engine import (
    GameError,
    current_question,
    end_game,
    end_question,
    next_question,
    public_question_payload,
    results_payload,
    start_game,
)
from app.services.room_store import Participant, Room, RoomQuestion, RoomStatus


def _make_question(idx: int, limit: int = 20) -> RoomQuestion:
    return RoomQuestion(
        id=f"q-{idx}",
        prompt=f"Question {idx + 1}",
        question_type="mcq",
        image_url=None,
        options=[{"id": 0, "text": "A"}, {"id": 1, "text": "B"}],
        correct_option_ids=[idx % 2],
        time_limit_seconds=limit,
        base_points=1000,
    )


def _make_room(num_questions: int = 2, with_player: bool = True) -> Room:
    players = {"p1": Participant(player_id="p1", nickname="Alice")} if with_player else {}
    return Room(
        code="ABCD23",
        quiz_id=uuid.uuid4(),
        quiz_title="Engine Quiz",
        host_token="secret",
        players=players,
        questions=[_make_question(i, limit=15) for i in range(num_questions)],
    )


def test_start_game_preconditions() -> None:
    with pytest.raises(GameError) as no_players:
        start_game(_make_room(num_questions=1, with_player=False), now_ms=1000)
    assert no_players.value.code == "NO_PLAYERS"

    with pytest.raises(GameError) as no_questions:
        start_game(_make_room(num_questions=0, with_player=True), now_ms=1000)
    assert no_questions.value.code == "NO_QUESTIONS"

    room = _make_room()
    room.status = RoomStatus.QUESTION_ACTIVE
    with pytest.raises(GameError) as bad_state:
        start_game(room, now_ms=1000)
    assert bad_state.value.code == "INVALID_STATE"


def test_question_lifecycle_and_stale_timer_guard() -> None:
    room = _make_room(num_questions=2)
    q0 = start_game(room, now_ms=10_000)

    assert q0.id == "q-0"
    assert room.status == RoomStatus.QUESTION_ACTIVE
    assert room.current_question_index == 0
    assert room.question_started_at_ms == 10_000
    assert room.question_ends_at_ms == 25_000
    assert current_question(room) == q0

    payload = public_question_payload(room, server_now=10_050)
    assert "correct_option_ids" not in payload
    assert payload["question_index"] == 0
    assert payload["total_questions"] == 2
    assert payload["duration_ms"] == 15_000
    assert payload["ends_at"] == 25_000

    with pytest.raises(GameError) as premature_next:
        next_question(room, now_ms=11_000)
    assert premature_next.value.code == "INVALID_STATE"

    # Stale index guard
    assert end_question(room, expected_index=99) is False
    assert room.status == RoomStatus.QUESTION_ACTIVE

    assert end_question(room, expected_index=0) is True
    assert room.status == RoomStatus.QUESTION_RESULTS
    assert end_question(room, expected_index=0) is False

    res0 = results_payload(room)
    assert res0 == {"question_index": 0, "correct_option_ids": [0], "is_last_question": False}

    q1 = next_question(room, now_ms=30_000)
    assert q1 is not None and q1.id == "q-1"
    assert room.status == RoomStatus.QUESTION_ACTIVE
    assert room.current_question_index == 1

    assert end_question(room, expected_index=1) is True
    res1 = results_payload(room)
    assert res1["is_last_question"] is True

    assert next_question(room, now_ms=50_000) is None
    assert room.status == RoomStatus.GAME_OVER
    assert room.question_started_at_ms is None
    assert room.question_ends_at_ms is None


def test_end_game_transitions_and_double_end_rejected() -> None:
    room = _make_room(num_questions=2)
    start_game(room, now_ms=1_000)

    end_game(room)
    assert room.status == RoomStatus.GAME_OVER
    assert room.question_started_at_ms is None
    assert room.question_ends_at_ms is None

    with pytest.raises(GameError) as already_over:
        end_game(room)
    assert already_over.value.code == "INVALID_STATE"
