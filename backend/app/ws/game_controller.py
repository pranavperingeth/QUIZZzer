from app.schemas.ws import now_ms, server_message
from app.services.game_engine import (
    GameError,
    end_game,
    end_question,
    next_question,
    public_question_payload,
    results_payload,
    start_game,
)
from app.services.room_store import Room, room_store
from app.ws.connection_manager import manager
from app.ws.question_timers import question_timers


async def _get_room_or_raise(room_code: str) -> Room:
    room = await room_store.get_room(room_code)
    if room is None:
        raise GameError("ROOM_NOT_FOUND", f"Room '{room_code.upper()}' not found.")
    return room


async def _on_question_timeout(room_code: str, expected_index: int) -> None:
    room = await room_store.get_room(room_code)
    if room is not None and end_question(room, expected_index):
        await manager.broadcast(
            room_code,
            server_message("QUESTION_ENDED", results_payload(room)),
        )


async def _broadcast_question_and_schedule_timer(room: Room, started_ms: int) -> None:
    await manager.broadcast(
        room.code,
        server_message("QUESTION_STARTED", public_question_payload(room, started_ms)),
    )
    delay_seconds = max(0.0, ((room.question_ends_at_ms or started_ms) - now_ms()) / 1000.0)
    expected_idx = room.current_question_index

    async def _timeout_callback() -> None:
        await _on_question_timeout(room.code, expected_idx)

    question_timers.schedule(room.code, delay_seconds, _timeout_callback)


async def handle_start_game(room_code: str) -> None:
    """Start the quiz in a room and schedule the first question countdown."""
    room = await _get_room_or_raise(room_code)
    current_ms = now_ms()
    start_game(room, current_ms)
    await _broadcast_question_and_schedule_timer(room, current_ms)


async def handle_next_question(room_code: str) -> None:
    """Advance to the next question or finish the game if none remain."""
    room = await _get_room_or_raise(room_code)
    current_ms = now_ms()
    next_q = next_question(room, current_ms)
    if next_q is None:
        question_timers.cancel(room.code)
        await manager.broadcast(
            room.code,
            server_message("GAME_ENDED", {"reason": "completed"}),
        )
        return
    await _broadcast_question_and_schedule_timer(room, current_ms)


async def handle_end_game(room_code: str) -> None:
    """Force-end the game immediately and cancel any active question timer."""
    room = await _get_room_or_raise(room_code)
    end_game(room)
    question_timers.cancel(room.code)
    await manager.broadcast(
        room.code,
        server_message("GAME_ENDED", {"reason": "ended_by_host"}),
    )
