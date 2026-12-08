import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.models.quiz import Question, QuestionType, Quiz
from app.schemas.quiz import (
    OptionSchema,
    QuestionCreate,
    QuestionRead,
    QuestionUpdate,
    QuizCreate,
    QuizDetail,
    QuizSummary,
    QuizUpdate,
    validate_question_invariants,
)

router = APIRouter(prefix="/api/quizzes", tags=["quizzes"])
DbSession = Annotated[AsyncSession, Depends(get_db)]


async def _get_quiz_or_404(db: AsyncSession, quiz_id: uuid.UUID) -> Quiz:
    stmt = (
        select(Quiz)
        .options(selectinload(Quiz.questions))
        .where(Quiz.id == quiz_id)
        .execution_options(populate_existing=True)
    )
    quiz = await db.scalar(stmt)
    if quiz is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found.")
    return quiz


async def _get_question_or_404(
    db: AsyncSession,
    quiz_id: uuid.UUID,
    question_id: uuid.UUID,
) -> tuple[Quiz, Question]:
    quiz = await _get_quiz_or_404(db, quiz_id)
    question = next((q for q in quiz.questions if q.id == question_id), None)
    if question is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question not found.")
    return quiz, question


@router.get("", response_model=list[QuizSummary])
async def list_quizzes(db: DbSession) -> list[QuizSummary]:
    """List all quizzes ordered by most recently updated."""
    stmt = select(Quiz).options(selectinload(Quiz.questions)).order_by(Quiz.updated_at.desc())
    quizzes = (await db.scalars(stmt)).all()
    return [
        QuizSummary(
            id=quiz.id,
            title=quiz.title,
            description=quiz.description,
            host_name=quiz.host_name,
            question_count=len(quiz.questions),
            created_at=quiz.created_at,
            updated_at=quiz.updated_at,
        )
        for quiz in quizzes
    ]


@router.post("", response_model=QuizDetail, status_code=status.HTTP_201_CREATED)
async def create_quiz(payload: QuizCreate, db: DbSession) -> QuizDetail:
    """Create a new empty quiz."""
    quiz = Quiz(
        title=payload.title,
        description=payload.description,
        host_name=payload.host_name,
    )
    db.add(quiz)
    await db.commit()
    created = await _get_quiz_or_404(db, quiz.id)
    return QuizDetail.model_validate(created)


@router.get("/{quiz_id}", response_model=QuizDetail)
async def get_quiz(quiz_id: uuid.UUID, db: DbSession) -> QuizDetail:
    """Fetch a single quiz with its ordered questions."""
    quiz = await _get_quiz_or_404(db, quiz_id)
    return QuizDetail.model_validate(quiz)


@router.patch("/{quiz_id}", response_model=QuizDetail)
async def update_quiz(
    quiz_id: uuid.UUID,
    payload: QuizUpdate,
    db: DbSession,
) -> QuizDetail:
    """Update quiz metadata."""
    quiz = await _get_quiz_or_404(db, quiz_id)
    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        setattr(quiz, field, value)
    quiz.updated_at = datetime.now(UTC)

    await db.commit()
    refreshed = await _get_quiz_or_404(db, quiz_id)
    return QuizDetail.model_validate(refreshed)


@router.delete("/{quiz_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_quiz(quiz_id: uuid.UUID, db: DbSession) -> Response:
    """Delete a quiz and cascade delete all of its questions."""
    quiz = await _get_quiz_or_404(db, quiz_id)
    await db.delete(quiz)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{quiz_id}/questions",
    response_model=QuestionRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_question(
    quiz_id: uuid.UUID,
    payload: QuestionCreate,
    db: DbSession,
) -> QuestionRead:
    """Add a new question to an existing quiz."""
    quiz = await _get_quiz_or_404(db, quiz_id)
    order_index = payload.order_index if payload.order_index is not None else len(quiz.questions)

    question = Question(
        quiz_id=quiz.id,
        order_index=order_index,
        question_type=payload.question_type.value,
        prompt=payload.prompt,
        image_url=payload.image_url,
        options=[opt.model_dump() for opt in payload.options],
        correct_option_ids=payload.correct_option_ids,
        time_limit_seconds=payload.time_limit_seconds,
        base_points=payload.base_points,
    )
    quiz.updated_at = datetime.now(UTC)
    db.add(question)
    await db.commit()
    await db.refresh(question)
    return QuestionRead.model_validate(question)


@router.patch("/{quiz_id}/questions/{question_id}", response_model=QuestionRead)
async def update_question(
    quiz_id: uuid.UUID,
    question_id: uuid.UUID,
    payload: QuestionUpdate,
    db: DbSession,
) -> QuestionRead:
    """Update a question while enforcing cross-field invariants against the merged record."""
    quiz, question = await _get_question_or_404(db, quiz_id, question_id)
    updates = payload.model_dump(exclude_unset=True)

    merged_type = QuestionType(updates.get("question_type", question.question_type))
    raw_options = updates.get("options", question.options)
    merged_options = [OptionSchema.model_validate(opt) for opt in raw_options]
    merged_correct_ids = updates.get("correct_option_ids", question.correct_option_ids)

    try:
        validate_question_invariants(merged_type, merged_options, merged_correct_ids)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    if "prompt" in updates:
        question.prompt = updates["prompt"]
    if "question_type" in updates:
        question.question_type = merged_type.value
    if "image_url" in updates:
        question.image_url = updates["image_url"]
    if "options" in updates:
        question.options = [opt.model_dump() for opt in merged_options]
    if "correct_option_ids" in updates:
        question.correct_option_ids = merged_correct_ids
    if "time_limit_seconds" in updates:
        question.time_limit_seconds = updates["time_limit_seconds"]
    if "base_points" in updates:
        question.base_points = updates["base_points"]
    if "order_index" in updates:
        question.order_index = updates["order_index"]

    quiz.updated_at = datetime.now(UTC)
    await db.commit()
    await db.refresh(question)
    return QuestionRead.model_validate(question)


@router.delete("/{quiz_id}/questions/{question_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_question(
    quiz_id: uuid.UUID,
    question_id: uuid.UUID,
    db: DbSession,
) -> Response:
    """Delete a question and compact order_index values for remaining questions."""
    quiz, question = await _get_question_or_404(db, quiz_id, question_id)
    quiz.questions.remove(question)
    await db.delete(question)
    for idx, item in enumerate(quiz.questions):
        item.order_index = idx
    quiz.updated_at = datetime.now(UTC)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
