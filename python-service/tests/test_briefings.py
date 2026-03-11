from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.db.session import get_db
from app.main import app

# Import all models so Base.metadata knows about them
from app.models import SampleItem  # noqa: F401
from app.models.briefing import Briefing, BriefingMetric, BriefingPoint  # noqa: F401

VALID_PAYLOAD = {
    "companyName": "Acme Holdings",
    "ticker": "acme",
    "sector": "Industrial Technology",
    "analystName": "Jane Doe",
    "summary": "Acme is benefiting from strong enterprise demand.",
    "recommendation": "Monitor for margin expansion before increasing exposure.",
    "keyPoints": [
        "Revenue grew 18% year-over-year.",
        "Management raised full-year guidance.",
    ],
    "risks": [
        "Top two customers account for 41% of total revenue.",
    ],
    "metrics": [
        {"name": "Revenue Growth", "value": "18%"},
        {"name": "Operating Margin", "value": "22.4%"},
    ],
}


@pytest.fixture()
def client() -> Generator[TestClient, None, None]:
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    testing_session_local = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)
    Base.metadata.create_all(bind=engine)

    def override_get_db() -> Generator[Session, None, None]:
        db = testing_session_local()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


# ── Creation ──────────────────────────────────────────────────────────────────

def test_create_briefing_returns_201(client: TestClient) -> None:
    response = client.post("/briefings", json=VALID_PAYLOAD)
    assert response.status_code == 201
    data = response.json()
    assert data["ticker"] == "ACME"  # normalised to uppercase
    assert data["company_name"] == "Acme Holdings"
    assert data["is_generated"] is False
    assert len([p for p in data["points"] if p["point_type"] == "key_point"]) == 2
    assert len([p for p in data["points"] if p["point_type"] == "risk"]) == 1
    assert len(data["metrics"]) == 2


def test_create_briefing_normalises_ticker(client: TestClient) -> None:
    payload = {**VALID_PAYLOAD, "ticker": "  acme  "}
    response = client.post("/briefings", json=payload)
    assert response.status_code == 201
    assert response.json()["ticker"] == "ACME"


def test_create_briefing_without_metrics(client: TestClient) -> None:
    payload = {**VALID_PAYLOAD, "metrics": None}
    response = client.post("/briefings", json=payload)
    assert response.status_code == 201
    assert response.json()["metrics"] == []


# ── Validation ────────────────────────────────────────────────────────────────

def test_create_briefing_missing_company_name(client: TestClient) -> None:
    payload = {**VALID_PAYLOAD}
    del payload["companyName"]
    response = client.post("/briefings", json=payload)
    assert response.status_code == 422


def test_create_briefing_too_few_key_points(client: TestClient) -> None:
    payload = {**VALID_PAYLOAD, "keyPoints": ["Only one point"]}
    response = client.post("/briefings", json=payload)
    assert response.status_code == 422


def test_create_briefing_no_risks(client: TestClient) -> None:
    payload = {**VALID_PAYLOAD, "risks": []}
    response = client.post("/briefings", json=payload)
    assert response.status_code == 422


def test_create_briefing_duplicate_metric_names(client: TestClient) -> None:
    payload = {
        **VALID_PAYLOAD,
        "metrics": [
            {"name": "Revenue Growth", "value": "18%"},
            {"name": "Revenue Growth", "value": "20%"},
        ],
    }
    response = client.post("/briefings", json=payload)
    assert response.status_code == 422


# ── Retrieval ─────────────────────────────────────────────────────────────────

def test_get_briefing(client: TestClient) -> None:
    create_resp = client.post("/briefings", json=VALID_PAYLOAD)
    briefing_id = create_resp.json()["id"]

    response = client.get(f"/briefings/{briefing_id}")
    assert response.status_code == 200
    assert response.json()["id"] == briefing_id


def test_get_briefing_not_found(client: TestClient) -> None:
    response = client.get("/briefings/99999")
    assert response.status_code == 404


# ── Generate ──────────────────────────────────────────────────────────────────

def test_generate_report(client: TestClient) -> None:
    briefing_id = client.post("/briefings", json=VALID_PAYLOAD).json()["id"]

    response = client.post(f"/briefings/{briefing_id}/generate")
    assert response.status_code == 200
    data = response.json()
    assert data["is_generated"] is True
    assert data["generated_at"] is not None


def test_generate_report_not_found(client: TestClient) -> None:
    response = client.post("/briefings/99999/generate")
    assert response.status_code == 404


# ── HTML ──────────────────────────────────────────────────────────────────────

def test_get_html_before_generate_returns_409(client: TestClient) -> None:
    briefing_id = client.post("/briefings", json=VALID_PAYLOAD).json()["id"]
    response = client.get(f"/briefings/{briefing_id}/html")
    assert response.status_code == 409


def test_get_html_after_generate(client: TestClient) -> None:
    briefing_id = client.post("/briefings", json=VALID_PAYLOAD).json()["id"]
    client.post(f"/briefings/{briefing_id}/generate")

    response = client.get(f"/briefings/{briefing_id}/html")
    assert response.status_code == 200
    assert "text/html" in response.headers["content-type"]
    assert "Acme Holdings" in response.text
    assert "ACME" in response.text
    assert "Revenue grew 18%" in response.text
    assert "Revenue Growth" in response.text  # metric present


def test_get_html_not_found(client: TestClient) -> None:
    response = client.get("/briefings/99999/html")
    assert response.status_code == 404


def test_get_html_without_metrics(client: TestClient) -> None:
    payload = {**VALID_PAYLOAD, "metrics": None}
    briefing_id = client.post("/briefings", json=payload).json()["id"]
    client.post(f"/briefings/{briefing_id}/generate")

    response = client.get(f"/briefings/{briefing_id}/html")
    assert response.status_code == 200
    # Metrics section should not appear
    assert "Metrics" not in response.text
