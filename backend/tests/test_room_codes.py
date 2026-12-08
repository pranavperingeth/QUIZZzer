import pytest

from app.services import room_codes
from app.services.room_codes import ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, generate_room_code


def test_generate_room_code_format() -> None:
    code = generate_room_code(existing=set())
    assert len(code) == ROOM_CODE_LENGTH
    assert all(ch in ROOM_CODE_ALPHABET for ch in code)


def test_generate_room_code_avoids_collision(monkeypatch: pytest.MonkeyPatch) -> None:
    chars = iter("AAAAAABBBBBB")
    monkeypatch.setattr(room_codes.secrets, "choice", lambda _alphabet: next(chars))

    code = generate_room_code(existing={"AAAAAA"})
    assert code == "BBBBBB"


def test_generate_room_code_exhausted_raises(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(room_codes.secrets, "choice", lambda _alphabet: "A")

    with pytest.raises(RuntimeError, match="unique room code"):
        generate_room_code(existing={"AAAAAA"}, max_attempts=3)
