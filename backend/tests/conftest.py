"""Pytest configuration: a file-based SQLite test database and shared helpers.

The test database is a real file (never in-memory, per spec). Each test starts
from a clean schema, and the dependency chain (engine -> SessionLocal -> get_db)
is exercised end-to-end through the TestClient rather than mocked.
"""

from __future__ import annotations

import os
from datetime import UTC, datetime, timedelta

# Configure the test database BEFORE any app module is imported, so the engine
# in app.db.session binds to the test file. No admin seed during tests; admin
# accounts are created explicitly by fixtures.
os.environ["DATABASE_URL"] = "sqlite:///./test_ticketing.db"
os.environ["JWT_SECRET"] = "test-secret"
os.environ["ACCESS_TOKEN_EXPIRE_MINUTES"] = "60"
os.environ.pop("ADMIN_EMAIL", None)
os.environ.pop("ADMIN_PASSWORD", None)

import pytest
from fastapi.testclient import TestClient

from app.db.base import Base
from app.db.session import SessionLocal, engine
from app.main import app
from app.models import booking, event, user  # noqa: F401 (register models on Base)
from app.services import auth_service


@pytest.fixture(scope="module")
def client():
    """A TestClient whose lifespan creates the tables once for the module."""
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(autouse=True)
def fresh_db():
    """Drop and recreate every table before each test for full isolation."""
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield


@pytest.fixture
def db():
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


# --- Auth / token helpers -------------------------------------------------

def register_user(client, email="user@example.com", password="Password123"):
    response = client.post("/api/auth/register", json={"email": email, "password": password})
    assert response.status_code == 201, response.text
    return response.json()


def login_user(client, email="user@example.com", password="Password123"):
    response = client.post("/api/auth/login", json={"email": email, "password": password})
    assert response.status_code == 200, response.text
    return response.json()["access_token"]


def auth_header(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def user_token(client):
    register_user(client, "user@example.com", "Password123")
    return login_user(client, "user@example.com", "Password123")


@pytest.fixture
def admin_token(client, db):
    auth_service.ensure_admin_user(db, "admin@example.com", "AdminPass123")
    return login_user(client, "admin@example.com", "AdminPass123")


# --- Event payload helpers ------------------------------------------------

def future_iso(days=7):
    return (datetime.now(UTC) + timedelta(days=days)).isoformat()


def past_iso(days=1):
    return (datetime.now(UTC) - timedelta(days=1)).isoformat()


def event_payload(**overrides):
    """A valid future event payload; override any field via kwargs."""
    base = {
        "event_code": "EVT-001",
        "name": "Rock Concert",
        "venue": "Grand Hall",
        "category": "concert",
        "event_datetime": future_iso(7),
        "ticket_price": "50.00",
        "seats_available": 100,
    }
    base.update(overrides)
    return base
