from fastapi.testclient import TestClient

from app.api import health as health_module
from app.main import app


def test_health_all_dependencies_up(monkeypatch) -> None:
    async def mock_pg_up(timeout_seconds: float = 1.5) -> tuple[bool, str | None]:
        return True, None

    async def mock_redis_up(timeout_seconds: float = 1.5) -> tuple[bool, str | None]:
        return True, None

    monkeypatch.setattr(health_module, "check_postgres", mock_pg_up)
    monkeypatch.setattr(health_module, "check_redis", mock_redis_up)

    with TestClient(app) as client:
        for path in ("/health", "/api/health"):
            response = client.get(path)
            assert response.status_code == 200
            data = response.json()
            assert data["status"] == "ok"
            assert data["dependencies"]["postgres"] == {"status": "up", "error": None}
            assert data["dependencies"]["redis"] == {"status": "up", "error": None}


def test_health_degraded_when_postgres_down(monkeypatch) -> None:
    async def mock_pg_down(timeout_seconds: float = 1.5) -> tuple[bool, str | None]:
        return False, "connection refused"

    async def mock_redis_up(timeout_seconds: float = 1.5) -> tuple[bool, str | None]:
        return True, None

    monkeypatch.setattr(health_module, "check_postgres", mock_pg_down)
    monkeypatch.setattr(health_module, "check_redis", mock_redis_up)

    with TestClient(app) as client:
        response = client.get("/api/health")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "degraded"
        assert data["dependencies"]["postgres"]["status"] == "down"
        assert data["dependencies"]["postgres"]["error"] == "connection refused"
        assert data["dependencies"]["redis"]["status"] == "up"


def test_health_degraded_when_both_down(monkeypatch) -> None:
    async def mock_pg_down(timeout_seconds: float = 1.5) -> tuple[bool, str | None]:
        return False, "pg unreachable"

    async def mock_redis_down(timeout_seconds: float = 1.5) -> tuple[bool, str | None]:
        return False, "redis unreachable"

    monkeypatch.setattr(health_module, "check_postgres", mock_pg_down)
    monkeypatch.setattr(health_module, "check_redis", mock_redis_down)

    with TestClient(app) as client:
        response = client.get("/health")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "degraded"
        assert data["dependencies"]["postgres"]["status"] == "down"
        assert data["dependencies"]["redis"]["status"] == "down"
        assert data["dependencies"]["postgres"]["error"]
        assert data["dependencies"]["redis"]["error"]
