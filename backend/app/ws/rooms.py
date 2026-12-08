import asyncio
import contextlib
import secrets

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from pydantic import ValidationError

from app.schemas.ws import JoinRoomPayload, WsEnvelope, now_ms, server_message
from app.services.room_store import (
    NicknameTakenError,
    Participant,
    RoomFullError,
    RoomNotFoundError,
    room_store,
)
from app.ws.connection_manager import HOST_CONNECTION_ID, manager

router = APIRouter()
JOIN_TIMEOUT_SECONDS = 10


async def _reject(websocket: WebSocket, error_code: str, message: str, close_code: int) -> None:
    """Send an ERROR envelope and close the WebSocket with an application close code."""
    with contextlib.suppress(Exception):
        await websocket.send_json(server_message("ERROR", {"code": error_code, "message": message}))
        await websocket.close(code=close_code)


@router.websocket("/ws/rooms/{room_code}")
async def room_websocket(websocket: WebSocket, room_code: str) -> None:
    """Handle real-time lobby presence for a quiz room."""
    await websocket.accept()
    code = room_code.upper()

    room = await room_store.get_room(code)
    if room is None:
        await _reject(websocket, "ROOM_NOT_FOUND", f"Room '{code}' not found.", 4004)
        return

    try:
        raw_join = await asyncio.wait_for(websocket.receive_text(), timeout=JOIN_TIMEOUT_SECONDS)
    except TimeoutError:
        await _reject(websocket, "JOIN_TIMEOUT", "Timed out waiting for JOIN_ROOM.", 4008)
        return
    except WebSocketDisconnect:
        return

    try:
        join_envelope = WsEnvelope.model_validate_json(raw_join)
    except ValidationError:
        await _reject(websocket, "NOT_JOINED", "First message must be JOIN_ROOM.", 4400)
        return

    if join_envelope.type != "JOIN_ROOM":
        await _reject(websocket, "NOT_JOINED", "First message must be JOIN_ROOM.", 4400)
        return

    try:
        join_payload = JoinRoomPayload.model_validate(join_envelope.payload)
    except ValidationError as exc:
        first_error = exc.errors()[0]["msg"] if exc.errors() else "Invalid JOIN_ROOM payload."
        await _reject(websocket, "INVALID_PAYLOAD", first_error, 4400)
        return

    participant: Participant | None = None
    if join_payload.role == "host":
        if not secrets.compare_digest(join_payload.host_token or "", room.host_token):
            await _reject(websocket, "INVALID_HOST_TOKEN", "Invalid host token.", 4003)
            return
        if manager.is_connected(code, HOST_CONNECTION_ID):
            await _reject(
                websocket,
                "HOST_ALREADY_CONNECTED",
                "A host is already connected to this room.",
                4009,
            )
            return
        connection_id = HOST_CONNECTION_ID
        await room_store.set_host_connected(code, True)
        you = {
            "player_id": HOST_CONNECTION_ID,
            "nickname": join_payload.nickname,
            "role": "host",
        }
    else:
        try:
            participant = await room_store.add_player(code, join_payload.nickname)
        except NicknameTakenError as exc:
            await _reject(websocket, "NICKNAME_TAKEN", str(exc), 4009)
            return
        except RoomFullError as exc:
            await _reject(websocket, "ROOM_FULL", str(exc), 4013)
            return
        except RoomNotFoundError as exc:
            await _reject(websocket, "ROOM_NOT_FOUND", str(exc), 4004)
            return
        connection_id = participant.player_id
        you = {
            "player_id": participant.player_id,
            "nickname": participant.nickname,
            "role": "player",
        }

    manager.connect(code, connection_id, websocket)

    try:
        current_room = await room_store.get_room(code)
        if current_room is None:
            await _reject(websocket, "ROOM_NOT_FOUND", f"Room '{code}' not found.", 4004)
            return

        await manager.send_to(
            code,
            connection_id,
            server_message(
                "ROOM_STATE_SYNC",
                {
                    "room_code": current_room.code,
                    "quiz_title": current_room.quiz_title,
                    "status": current_room.status,
                    "host_connected": current_room.host_connected,
                    "you": you,
                    "players": [p.to_public() for p in current_room.players.values()],
                    "server_now": now_ms(),
                },
            ),
        )

        if join_payload.role == "host":
            await manager.broadcast(
                code,
                server_message("HOST_STATUS", {"connected": True}),
                exclude={connection_id},
            )
        elif participant is not None:
            await manager.broadcast(
                code,
                server_message(
                    "PLAYER_JOINED",
                    {
                        "player": participant.to_public(),
                        "player_count": len(current_room.players),
                    },
                ),
                exclude={connection_id},
            )

        while True:
            raw_message = await websocket.receive_text()
            try:
                envelope = WsEnvelope.model_validate_json(raw_message)
            except ValidationError:
                await manager.send_to(
                    code,
                    connection_id,
                    server_message(
                        "ERROR",
                        {"code": "INVALID_MESSAGE", "message": "Invalid JSON message envelope."},
                    ),
                )
                continue

            if envelope.type == "PING":
                await manager.send_to(
                    code,
                    connection_id,
                    server_message(
                        "PONG",
                        {
                            "client_ts": envelope.payload.get("client_ts"),
                            "server_now": now_ms(),
                        },
                    ),
                )
            elif envelope.type == "JOIN_ROOM":
                await manager.send_to(
                    code,
                    connection_id,
                    server_message(
                        "ERROR",
                        {"code": "ALREADY_JOINED", "message": "Already joined this room."},
                    ),
                )
            else:
                await manager.send_to(
                    code,
                    connection_id,
                    server_message(
                        "ERROR",
                        {
                            "code": "UNKNOWN_EVENT",
                            "message": f"Unsupported event '{envelope.type}'.",
                        },
                    ),
                )
    except WebSocketDisconnect:
        pass
    finally:
        manager.disconnect(code, connection_id)
        try:
            if join_payload.role == "host":
                await room_store.set_host_connected(code, False)
                await manager.broadcast(
                    code,
                    server_message("HOST_STATUS", {"connected": False}),
                )
            else:
                removed = await room_store.remove_player(code, connection_id)
                if removed is not None:
                    updated_room = await room_store.get_room(code)
                    await manager.broadcast(
                        code,
                        server_message(
                            "PLAYER_LEFT",
                            {
                                "player_id": removed.player_id,
                                "nickname": removed.nickname,
                                "player_count": len(updated_room.players) if updated_room else 0,
                            },
                        ),
                    )
        except RoomNotFoundError:
            pass
