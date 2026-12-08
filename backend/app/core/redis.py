import asyncio

from redis.asyncio import Redis, from_url

from app.core.config import get_settings

_redis_client: Redis | None = None


def get_redis_client() -> Redis:
    """Return a lazily initialized async Redis client."""
    global _redis_client
    if _redis_client is None:
        settings = get_settings()
        _redis_client = from_url(
            settings.redis_url,
            decode_responses=True,
            socket_connect_timeout=1.5,
            socket_timeout=1.5,
        )
    return _redis_client


async def check_redis(timeout_seconds: float = 1.5) -> tuple[bool, str | None]:
    """Verify Redis connectivity within a bounded timeout."""
    try:
        client = get_redis_client()
        await asyncio.wait_for(client.ping(), timeout=timeout_seconds)
        return True, None
    except Exception as exc:  # noqa: BLE001
        return False, str(exc)


async def close_redis() -> None:
    """Close the async Redis client if it was initialized."""
    global _redis_client
    if _redis_client is not None:
        await _redis_client.aclose()
        _redis_client = None
