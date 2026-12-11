from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.health import router as health_router
from app.api.quizzes import router as quizzes_router
from app.api.rooms import router as rooms_router
from app.core.config import get_settings
from app.core.database import close_db
from app.core.redis import close_redis
from app.ws.question_timers import question_timers
from app.ws.rooms import router as rooms_ws_router


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Manage startup and graceful shutdown of timers, database, and Redis pools."""
    yield
    question_timers.cancel_all()
    await close_redis()
    await close_db()


def create_app() -> FastAPI:
    """Construct and configure the FastAPI application."""
    settings = get_settings()

    application = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    application.include_router(health_router)
    application.include_router(quizzes_router)
    application.include_router(rooms_router)
    application.include_router(rooms_ws_router)
    return application


app = create_app()
