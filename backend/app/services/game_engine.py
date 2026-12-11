from typing import Any

from app.services.room_store import Room, RoomQuestion, RoomStatus


class GameError(Exception):
    """Domain error raised when a game state transition is invalid."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def _activate(room: Room, index: int, now_ms: int) -> RoomQuestion:
    question = room.questions[index]
    room.current_question_index = index
    room.status = RoomStatus.QUESTION_ACTIVE
    room.question_started_at_ms = now_ms
    room.question_ends_at_ms = now_ms + (question.time_limit_seconds * 1000)
    return question


def start_game(room: Room, now_ms: int) -> RoomQuestion:
    """Transition a room from LOBBY to the first active question."""
    if room.status != RoomStatus.LOBBY:
        raise GameError("INVALID_STATE", "Game can only be started from the lobby.")
    if not room.questions:
        raise GameError("NO_QUESTIONS", "Cannot start a game with no questions.")
    if len(room.players) < 1:
        raise GameError("NO_PLAYERS", "At least one player is required to start the game.")

    return _activate(room, 0, now_ms)


def end_question(room: Room, expected_index: int) -> bool:
    """Move an active question to QUESTION_RESULTS if expected_index still matches."""
    if room.status != RoomStatus.QUESTION_ACTIVE or room.current_question_index != expected_index:
        return False

    room.status = RoomStatus.QUESTION_RESULTS
    return True


def next_question(room: Room, now_ms: int) -> RoomQuestion | None:
    """Advance from QUESTION_RESULTS to the next question or end the game."""
    if room.status != RoomStatus.QUESTION_RESULTS:
        raise GameError("INVALID_STATE", "Can only advance after the current question ends.")

    next_index = room.current_question_index + 1
    if next_index < len(room.questions):
        return _activate(room, next_index, now_ms)

    room.status = RoomStatus.GAME_OVER
    room.question_started_at_ms = None
    room.question_ends_at_ms = None
    return None


def end_game(room: Room) -> None:
    """Force-end the game from any state other than GAME_OVER."""
    if room.status == RoomStatus.GAME_OVER:
        raise GameError("INVALID_STATE", "Game has already ended.")

    room.status = RoomStatus.GAME_OVER
    room.question_started_at_ms = None
    room.question_ends_at_ms = None


def current_question(room: Room) -> RoomQuestion | None:
    """Return the active or just-finished question, or None if in lobby/game over."""
    if 0 <= room.current_question_index < len(room.questions):
        return room.questions[room.current_question_index]
    return None


def public_question_payload(room: Room, server_now: int) -> dict[str, Any]:
    """Build client-safe question payload without leaking correct_option_ids."""
    question = current_question(room)
    if question is None:
        raise GameError("INVALID_STATE", "No active question in room.")

    return {
        "question_index": room.current_question_index,
        "total_questions": len(room.questions),
        "question_type": question.question_type,
        "prompt": question.prompt,
        "image_url": question.image_url,
        "options": question.options,
        "duration_ms": question.time_limit_seconds * 1000,
        "started_at": room.question_started_at_ms,
        "ends_at": room.question_ends_at_ms,
        "server_now": server_now,
    }


def results_payload(room: Room) -> dict[str, Any]:
    """Build the end-of-question reveal payload."""
    question = current_question(room)
    if question is None:
        raise GameError("INVALID_STATE", "No active question in room.")

    return {
        "question_index": room.current_question_index,
        "correct_option_ids": question.correct_option_ids,
        "is_last_question": room.current_question_index >= len(room.questions) - 1,
    }
