import secrets
from collections.abc import Container

ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # Excludes ambiguous 0/O/1/I
ROOM_CODE_LENGTH = 6


def generate_room_code(existing: Container[str], max_attempts: int = 20) -> str:
    """Generate a unique uppercase room code avoiding collisions with existing rooms."""
    for _ in range(max_attempts):
        code = "".join(secrets.choice(ROOM_CODE_ALPHABET) for _ in range(ROOM_CODE_LENGTH))
        if code not in existing:
            return code
    raise RuntimeError(f"Unable to generate a unique room code after {max_attempts} attempts.")
