import asyncio
import logging
from collections.abc import Awaitable, Callable

logger = logging.getLogger(__name__)


class QuestionTimerRegistry:
    """Manages one cancellable background countdown task per active room."""

    def __init__(self) -> None:
        self._tasks: dict[str, asyncio.Task[None]] = {}

    def schedule(
        self,
        room_code: str,
        delay_seconds: float,
        callback: Callable[[], Awaitable[None]],
    ) -> None:
        """Schedule a room callback after delay_seconds, replacing any prior timer."""
        code = room_code.upper()
        self.cancel(code)

        task = asyncio.create_task(self._run(code, delay_seconds, callback))
        self._tasks[code] = task

        def _cleanup(finished_task: asyncio.Task[None]) -> None:
            if self._tasks.get(code) is finished_task:
                self._tasks.pop(code, None)

        task.add_done_callback(_cleanup)

    async def _run(
        self,
        room_code: str,
        delay_seconds: float,
        callback: Callable[[], Awaitable[None]],
    ) -> None:
        try:
            await asyncio.sleep(max(0.0, delay_seconds))
            await callback()
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Unhandled error inside question timer for room %s", room_code)

    def cancel(self, room_code: str) -> None:
        """Cancel and remove the active timer for a room if present."""
        task = self._tasks.pop(room_code.upper(), None)
        if task is not None and not task.done():
            task.cancel()

    def cancel_all(self) -> None:
        """Cancel all active timers across every room (used on app shutdown)."""
        for task in list(self._tasks.values()):
            if not task.done():
                task.cancel()
        self._tasks.clear()

    def is_scheduled(self, room_code: str) -> bool:
        """Return True if a pending timer task is currently active for the room."""
        task = self._tasks.get(room_code.upper())
        return task is not None and not task.done()


question_timers = QuestionTimerRegistry()
