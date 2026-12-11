from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.models.quiz import Quiz
from app.schemas.room import RoomCreate, RoomCreated, RoomInfo
from app.services.room_store import RoomQuestion, RoomStore, get_room_store

router = APIRouter(prefix="/api/rooms", tags=["rooms"])
DbSession = Annotated[AsyncSession, Depends(get_db)]
StoreDep = Annotated[RoomStore, Depends(get_room_store)]


@router.post("", response_model=RoomCreated, status_code=status.HTTP_201_CREATED)
async def create_room(payload: RoomCreate, db: DbSession, store: StoreDep) -> RoomCreated:
    """Create a live room for an existing quiz with at least one question."""
    stmt = select(Quiz).options(selectinload(Quiz.questions)).where(Quiz.id == payload.quiz_id)
    quiz = await db.scalar(stmt)
    if quiz is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found.")

    if not quiz.questions:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Add at least one question before launching a room.",
        )

    ordered_questions = sorted(quiz.questions, key=lambda q: q.order_index)
    question_snapshots = [
        RoomQuestion(
            id=str(q.id),
            prompt=q.prompt,
            question_type=q.question_type,
            image_url=q.image_url,
            options=[dict(opt) for opt in q.options],
            correct_option_ids=list(q.correct_option_ids),
            time_limit_seconds=q.time_limit_seconds,
            base_points=q.base_points,
        )
        for q in ordered_questions
    ]

    room = await store.create_room(
        quiz_id=quiz.id,
        quiz_title=quiz.title,
        questions=question_snapshots,
    )
    return RoomCreated(
        room_code=room.code,
        host_token=room.host_token,
        quiz_id=room.quiz_id,
        quiz_title=room.quiz_title,
    )


@router.get("/{room_code}", response_model=RoomInfo)
async def get_room(room_code: str, store: StoreDep) -> RoomInfo:
    """Return public metadata for an active room without exposing host_token."""
    room = await store.get_room(room_code)
    if room is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found.")

    return RoomInfo(
        room_code=room.code,
        quiz_title=room.quiz_title,
        status=room.status,
        player_count=len(room.players),
        host_connected=room.host_connected,
    )
