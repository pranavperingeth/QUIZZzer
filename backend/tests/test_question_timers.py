import asyncio

import pytest

from app.ws.question_timers import QuestionTimerRegistry


@pytest.mark.asyncio
async def test_timer_fires_and_clears_registration() -> None:
    registry = QuestionTimerRegistry()
    fired = False

    async def on_timeout() -> None:
        nonlocal fired
        fired = True

    registry.schedule("ABCD23", 0.04, on_timeout)
    assert registry.is_scheduled("abcd23") is True

    await asyncio.sleep(0.08)
    assert fired is True
    assert registry.is_scheduled("ABCD23") is False


@pytest.mark.asyncio
async def test_cancel_prevents_callback_execution() -> None:
    registry = QuestionTimerRegistry()
    fired = False

    async def on_timeout() -> None:
        nonlocal fired
        fired = True

    registry.schedule("ABCD23", 0.05, on_timeout)
    registry.cancel("ABCD23")
    assert registry.is_scheduled("ABCD23") is False

    await asyncio.sleep(0.08)
    assert fired is False


@pytest.mark.asyncio
async def test_reschedule_replaces_previous_timer() -> None:
    registry = QuestionTimerRegistry()
    calls: list[str] = []

    async def first() -> None:
        calls.append("first")

    async def second() -> None:
        calls.append("second")

    registry.schedule("ROOM01", 0.04, first)
    registry.schedule("ROOM01", 0.05, second)

    await asyncio.sleep(0.09)
    assert calls == ["second"]
    assert registry.is_scheduled("ROOM01") is False
