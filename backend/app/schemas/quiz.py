import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.quiz import QuestionType


class OptionSchema(BaseModel):
    """Single answer option for a quiz question."""

    id: int = Field(ge=0)
    text: str = Field(min_length=1, max_length=300)

    @field_validator("text")
    @classmethod
    def strip_text(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Option text cannot be blank.")
        return stripped


def validate_question_invariants(
    question_type: QuestionType,
    options: list[OptionSchema],
    correct_option_ids: list[int],
) -> None:
    """Validate structural invariants shared by question creation and updates."""
    if not (2 <= len(options) <= 6):
        raise ValueError("Questions must have between 2 and 6 options.")

    option_ids = [opt.id for opt in options]
    if len(set(option_ids)) != len(option_ids):
        raise ValueError("Option IDs must be unique.")

    if not correct_option_ids:
        raise ValueError("At least one correct option must be selected.")

    if len(set(correct_option_ids)) != len(correct_option_ids):
        raise ValueError("Correct option IDs must be unique.")

    option_id_set = set(option_ids)
    missing_ids = [opt_id for opt_id in correct_option_ids if opt_id not in option_id_set]
    if missing_ids:
        raise ValueError(f"Correct option IDs {missing_ids} do not match any option.")

    if (
        question_type in (QuestionType.MCQ, QuestionType.TRUE_FALSE, QuestionType.IMAGE_MCQ)
        and len(correct_option_ids) != 1
    ):
        raise ValueError(f"Question type '{question_type.value}' requires exactly 1 correct option.")


class QuestionCreate(BaseModel):
    """Payload to add a question to a quiz."""

    prompt: str = Field(min_length=1, max_length=1000)
    question_type: QuestionType = QuestionType.MCQ
    image_url: str | None = Field(default=None, max_length=2000)
    options: list[OptionSchema]
    correct_option_ids: list[int]
    time_limit_seconds: int = Field(default=20, ge=5, le=120)
    base_points: int = Field(default=1000, ge=100, le=5000)
    order_index: int | None = Field(default=None, ge=0)

    @field_validator("prompt")
    @classmethod
    def strip_prompt(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Question prompt cannot be blank.")
        return stripped

    @field_validator("image_url")
    @classmethod
    def normalize_image_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None

    @model_validator(mode="after")
    def check_invariants(self) -> "QuestionCreate":
        validate_question_invariants(self.question_type, self.options, self.correct_option_ids)
        return self


class QuestionUpdate(BaseModel):
    """Partial update payload for an existing question."""

    prompt: str | None = Field(default=None, min_length=1, max_length=1000)
    question_type: QuestionType | None = None
    image_url: str | None = Field(default=None, max_length=2000)
    options: list[OptionSchema] | None = None
    correct_option_ids: list[int] | None = None
    time_limit_seconds: int | None = Field(default=None, ge=5, le=120)
    base_points: int | None = Field(default=None, ge=100, le=5000)
    order_index: int | None = Field(default=None, ge=0)

    @field_validator(
        "prompt",
        "question_type",
        "options",
        "correct_option_ids",
        "time_limit_seconds",
        "base_points",
        "order_index",
        mode="before",
    )
    @classmethod
    def reject_explicit_null(cls, value: Any) -> Any:
        if value is None:
            raise ValueError("This field may be omitted, but cannot be null.")
        return value

    @field_validator("prompt")
    @classmethod
    def strip_prompt(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        if not stripped:
            raise ValueError("Question prompt cannot be blank.")
        return stripped

    @field_validator("image_url")
    @classmethod
    def normalize_image_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None

    @model_validator(mode="after")
    def check_partial_invariants(self) -> "QuestionUpdate":
        if self.options is not None:
            if not (2 <= len(self.options) <= 6):
                raise ValueError("Questions must have between 2 and 6 options.")
            option_ids = [opt.id for opt in self.options]
            if len(set(option_ids)) != len(option_ids):
                raise ValueError("Option IDs must be unique.")

        if self.correct_option_ids is not None:
            if not self.correct_option_ids:
                raise ValueError("At least one correct option must be selected.")
            if len(set(self.correct_option_ids)) != len(self.correct_option_ids):
                raise ValueError("Correct option IDs must be unique.")

        if self.question_type is not None and self.options is not None and self.correct_option_ids is not None:
            validate_question_invariants(self.question_type, self.options, self.correct_option_ids)
        return self


class QuestionRead(BaseModel):
    """Serialized question returned by API endpoints."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    quiz_id: uuid.UUID
    order_index: int
    question_type: QuestionType
    prompt: str
    image_url: str | None
    options: list[OptionSchema]
    correct_option_ids: list[int]
    time_limit_seconds: int
    base_points: int
    created_at: datetime


class QuizCreate(BaseModel):
    """Payload to create a new quiz."""

    title: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=1000)
    host_name: str = Field(min_length=1, max_length=100)

    @field_validator("title", "host_name")
    @classmethod
    def strip_required(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Field cannot be blank.")
        return stripped

    @field_validator("description")
    @classmethod
    def strip_description(cls, value: str) -> str:
        return value.strip()


class QuizUpdate(BaseModel):
    """Partial update payload for quiz metadata."""

    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=1000)
    host_name: str | None = Field(default=None, min_length=1, max_length=100)

    @field_validator("title", "host_name", "description", mode="before")
    @classmethod
    def reject_explicit_null(cls, value: Any) -> Any:
        if value is None:
            raise ValueError("This field may be omitted, but cannot be null.")
        return value

    @field_validator("title", "host_name")
    @classmethod
    def strip_optional_required(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        if not stripped:
            raise ValueError("Field cannot be blank.")
        return stripped

    @field_validator("description")
    @classmethod
    def strip_description(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None


class QuizSummary(BaseModel):
    """Lightweight quiz summary for list views."""

    id: uuid.UUID
    title: str
    description: str
    host_name: str
    question_count: int
    created_at: datetime
    updated_at: datetime


class QuizDetail(BaseModel):
    """Full quiz payload including ordered questions."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    description: str
    host_name: str
    questions: list[QuestionRead]
    created_at: datetime
    updated_at: datetime
