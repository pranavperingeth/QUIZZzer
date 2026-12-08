from typing import Any

from fastapi import WebSocket

HOST_CONNECTION_ID = "host"


class ConnectionManager:
    """Tracks live process-local WebSocket connections grouped by room code."""

    def __init__(self) -> None:
        self._rooms: dict[str, dict[str, WebSocket]] = {}

    def connect(self, room_code: str, connection_id: str, websocket: WebSocket) -> None:
        """Register an already-accepted WebSocket under a room."""
        code = room_code.upper()
        self._rooms.setdefault(code, {})[connection_id] = websocket

    def disconnect(self, room_code: str, connection_id: str) -> None:
        """Remove a WebSocket and prune the room entry if no connections remain."""
        code = room_code.upper()
        sockets = self._rooms.get(code)
        if not sockets:
            return
        sockets.pop(connection_id, None)
        if not sockets:
            self._rooms.pop(code, None)

    def is_connected(self, room_code: str, connection_id: str) -> bool:
        """Return True if a connection_id is currently active in the room."""
        return connection_id in self._rooms.get(room_code.upper(), {})

    def connection_count(self, room_code: str) -> int:
        """Return the number of active WebSockets in a room."""
        return len(self._rooms.get(room_code.upper(), {}))

    async def send_to(self, room_code: str, connection_id: str, message: dict[str, Any]) -> None:
        """Send a JSON message to a single connection, pruning it if sending fails."""
        code = room_code.upper()
        websocket = self._rooms.get(code, {}).get(connection_id)
        if websocket is None:
            return
        try:
            await websocket.send_json(message)
        except Exception:  # noqa: BLE001
            self.disconnect(code, connection_id)

    async def broadcast(
        self,
        room_code: str,
        message: dict[str, Any],
        exclude: set[str] | None = None,
    ) -> None:
        """Send a JSON message to every connection in a room except excluded IDs."""
        code = room_code.upper()
        sockets = self._rooms.get(code)
        if not sockets:
            return

        excluded = exclude or set()
        dead_ids: list[str] = []

        for connection_id, websocket in list(sockets.items()):
            if connection_id in excluded:
                continue
            try:
                await websocket.send_json(message)
            except Exception:  # noqa: BLE001
                dead_ids.append(connection_id)

        for connection_id in dead_ids:
            self.disconnect(code, connection_id)


manager = ConnectionManager()
