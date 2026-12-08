import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.quiz import Question


def _sample_question(prompt: str, correct_id: int = 0, time_limit: int = 20) -> dict:
    return {
        "prompt": prompt,
        "question_type": "mcq",
        "options": [
            {"id": 0, "text": "Option A"},
            {"id": 1, "text": "Option B"},
            {"id": 2, "text": "Option C"},
            {"id": 3, "text": "Option D"},
        ],
        "correct_option_ids": [correct_id],
        "time_limit_seconds": time_limit,
        "base_points": 1000,
    }


@pytest.mark.asyncio
async def test_quiz_crud_lifecycle(client: AsyncClient) -> None:
    create_resp = await client.post(
        "/api/quizzes",
        json={
            "title": "  Systems Design 101  ",
            "description": "Concurrency and caching",
            "host_name": "Pranav",
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    quiz_id = created["id"]
    assert created["title"] == "Systems Design 101"
    assert created["questions"] == []

    list_resp = await client.get("/api/quizzes")
    assert list_resp.status_code == 200
    summaries = list_resp.json()
    assert len(summaries) == 1
    assert summaries[0]["id"] == quiz_id
    assert summaries[0]["question_count"] == 0

    get_resp = await client.get(f"/api/quizzes/{quiz_id}")
    assert get_resp.status_code == 200
    assert get_resp.json()["host_name"] == "Pranav"

    patch_resp = await client.patch(
        f"/api/quizzes/{quiz_id}",
        json={"title": "Distributed Systems 101"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["title"] == "Distributed Systems 101"

    delete_resp = await client.delete(f"/api/quizzes/{quiz_id}")
    assert delete_resp.status_code == 204

    missing_resp = await client.get(f"/api/quizzes/{quiz_id}")
    assert missing_resp.status_code == 404


@pytest.mark.asyncio
async def test_question_crud_and_reindexing(client: AsyncClient) -> None:
    quiz_resp = await client.post(
        "/api/quizzes",
        json={"title": "WebSockets Trivia", "description": "", "host_name": "Host"},
    )
    quiz_id = quiz_resp.json()["id"]

    q_ids: list[str] = []
    for idx in range(3):
        resp = await client.post(
            f"/api/quizzes/{quiz_id}/questions",
            json=_sample_question(f"Question {idx + 1}", correct_id=idx),
        )
        assert resp.status_code == 201
        data = resp.json()
        assert data["order_index"] == idx
        q_ids.append(data["id"])

    patch_resp = await client.patch(
        f"/api/quizzes/{quiz_id}/questions/{q_ids[1]}",
        json={
            "prompt": "Updated Question 2",
            "time_limit_seconds": 35,
            "correct_option_ids": [3],
        },
    )
    assert patch_resp.status_code == 200
    patched = patch_resp.json()
    assert patched["prompt"] == "Updated Question 2"
    assert patched["time_limit_seconds"] == 35
    assert patched["correct_option_ids"] == [3]

    del_resp = await client.delete(f"/api/quizzes/{quiz_id}/questions/{q_ids[1]}")
    assert del_resp.status_code == 204

    detail_resp = await client.get(f"/api/quizzes/{quiz_id}")
    assert detail_resp.status_code == 200
    remaining = detail_resp.json()["questions"]
    assert [q["id"] for q in remaining] == [q_ids[0], q_ids[2]]
    assert [q["order_index"] for q in remaining] == [0, 1]

    list_resp = await client.get("/api/quizzes")
    assert list_resp.json()[0]["question_count"] == 2


@pytest.mark.asyncio
async def test_question_validation_errors(client: AsyncClient) -> None:
    quiz_resp = await client.post(
        "/api/quizzes",
        json={"title": "Validation Quiz", "description": "", "host_name": "Host"},
    )
    quiz_id = quiz_resp.json()["id"]

    # Correct option ID does not exist
    bad_correct = _sample_question("Bad correct ID", correct_id=9)
    assert (await client.post(f"/api/quizzes/{quiz_id}/questions", json=bad_correct)).status_code == 422

    # Multiple correct options on single-choice MCQ
    multi_mcq = _sample_question("Multiple correct")
    multi_mcq["correct_option_ids"] = [0, 1]
    assert (await client.post(f"/api/quizzes/{quiz_id}/questions", json=multi_mcq)).status_code == 422

    # Fewer than 2 options
    too_few = {
        "prompt": "Only one option",
        "options": [{"id": 0, "text": "Only one"}],
        "correct_option_ids": [0],
    }
    assert (await client.post(f"/api/quizzes/{quiz_id}/questions", json=too_few)).status_code == 422

    # Timer out of bounds
    bad_timer = _sample_question("Too fast", time_limit=2)
    assert (await client.post(f"/api/quizzes/{quiz_id}/questions", json=bad_timer)).status_code == 422

    # Partial PATCH creating invalid merged state (removing option referenced by correct_option_ids)
    valid_resp = await client.post(
        f"/api/quizzes/{quiz_id}/questions",
        json=_sample_question("Valid question", correct_id=3),
    )
    assert valid_resp.status_code == 201
    q_id = valid_resp.json()["id"]

    bad_patch = await client.patch(
        f"/api/quizzes/{quiz_id}/questions/{q_id}",
        json={
            "options": [
                {"id": 0, "text": "Option A"},
                {"id": 1, "text": "Option B"},
            ]
        },
    )
    assert bad_patch.status_code == 422


@pytest.mark.asyncio
async def test_delete_quiz_cascades_questions(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    quiz_resp = await client.post(
        "/api/quizzes",
        json={"title": "Cascade Quiz", "description": "", "host_name": "Host"},
    )
    quiz_id = quiz_resp.json()["id"]

    await client.post(
        f"/api/quizzes/{quiz_id}/questions",
        json=_sample_question("Will cascade"),
    )

    del_resp = await client.delete(f"/api/quizzes/{quiz_id}")
    assert del_resp.status_code == 204

    remaining_questions = (
        await db_session.scalars(select(Question).where(Question.quiz_id == uuid.UUID(quiz_id)))
    ).all()
    assert remaining_questions == []


@pytest.mark.asyncio
async def test_patch_explicit_null_rejected(client: AsyncClient) -> None:
    quiz_resp = await client.post(
        "/api/quizzes",
        json={"title": "Null Guard Quiz", "description": "desc", "host_name": "Host"},
    )
    assert quiz_resp.status_code == 201
    quiz_id = quiz_resp.json()["id"]

    q_payload = _sample_question("Has image")
    q_payload["image_url"] = "https://example.com/img.png"
    q_resp = await client.post(f"/api/quizzes/{quiz_id}/questions", json=q_payload)
    assert q_resp.status_code == 201
    q_id = q_resp.json()["id"]

    assert (
        await client.patch(f"/api/quizzes/{quiz_id}/questions/{q_id}", json={"prompt": None})
    ).status_code == 422
    assert (
        await client.patch(f"/api/quizzes/{quiz_id}/questions/{q_id}", json={"options": None})
    ).status_code == 422

    clear_img = await client.patch(
        f"/api/quizzes/{quiz_id}/questions/{q_id}",
        json={"image_url": None},
    )
    assert clear_img.status_code == 200
    assert clear_img.json()["image_url"] is None

    assert (
        await client.patch(f"/api/quizzes/{quiz_id}", json={"title": None})
    ).status_code == 422
