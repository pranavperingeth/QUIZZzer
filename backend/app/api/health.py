import asyncio
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel

from app.core.config import get_settings
from app.core.database import check_postgres
from app.core.redis import check_redis

router = APIRouter(tags=["health"])


class DependencyStatus(BaseModel):
    """Connectivity status for an external backing service."""

    status: Literal["up", "down"]
    error: str | None = None


class HealthResponse(BaseModel):
    """Aggregate health check payload."""

    status: Literal["ok", "degraded"]
    service: str
    environment: str
    dependencies: dict[str, DependencyStatus]


async def _build_health_response() -> HealthResponse:
    settings = get_settings()
    (pg_ok, pg_error), (redis_ok, redis_error) = await asyncio.gather(
        check_postgres(),
        check_redis(),
    )

    overall_status: Literal["ok", "degraded"] = "ok" if (pg_ok and redis_ok) else "degraded"

    return HealthResponse(
        status=overall_status,
        service=settings.app_name,
        environment=settings.app_env,
        dependencies={
            "postgres": DependencyStatus(
                status="up" if pg_ok else "down",
                error=pg_error,
            ),
            "redis": DependencyStatus(
                status="up" if redis_ok else "down",
                error=redis_error,
            ),
        },
    )


@router.get("/health", response_model=HealthResponse)
async def health_check() -> HealthResponse:
    """Return service and backing dependency health at `/health`."""
    return await _build_health_response()


@router.get("/api/health", response_model=HealthResponse)
async def api_health_check() -> HealthResponse:
    """Return service and backing dependency health at `/api/health`."""
    return await _build_health_response()
