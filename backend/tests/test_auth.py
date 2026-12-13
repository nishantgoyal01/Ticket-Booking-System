"""Authentication tests: registration, login, and access control."""

from __future__ import annotations

from tests.conftest import auth_header, register_user


def test_register_new_user_returns_user_with_default_role(client):
    response = client.post(
        "/api/auth/register",
        json={"email": "alice@example.com", "password": "Password123"},
    )
    assert response.status_code == 201
    body = response.json()
    assert body["email"] == "alice@example.com"
    assert body["role"] == "user"
    assert "id" in body


def test_register_rejects_duplicate_email(client):
    register_user(client, "dup@example.com", "Password123")
    response = client.post(
        "/api/auth/register",
        json={"email": "dup@example.com", "password": "Password123"},
    )
    assert response.status_code == 409
    assert "already exists" in response.json()["detail"]


def test_login_with_valid_credentials_returns_token(client):
    register_user(client, "login@example.com", "Password123")
    response = client.post(
        "/api/auth/login",
        json={"email": "login@example.com", "password": "Password123"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["role"] == "user"
    assert body["email"] == "login@example.com"
    assert body["access_token"]


def test_login_rejects_wrong_password(client):
    register_user(client, "wrong@example.com", "Password123")
    response = client.post(
        "/api/auth/login",
        json={"email": "wrong@example.com", "password": "NotThePassword"},
    )
    assert response.status_code == 401


def test_login_rejects_unknown_email_with_same_message_as_wrong_password(client):
    register_user(client, "known@example.com", "Password123")
    wrong_pw = client.post(
        "/api/auth/login", json={"email": "known@example.com", "password": "bad"}
    )
    unknown = client.post(
        "/api/auth/login", json={"email": "ghost@example.com", "password": "bad"}
    )
    assert wrong_pw.status_code == 401
    assert unknown.status_code == 401
    # Same generic message so emails cannot be enumerated.
    assert wrong_pw.json()["detail"] == unknown.json()["detail"]


def test_protected_route_blocked_without_token(client):
    response = client.get("/api/bookings/me")
    assert response.status_code == 401


def test_protected_route_blocked_with_garbage_token(client):
    response = client.get("/api/bookings/me", headers=auth_header("not-a-jwt"))
    assert response.status_code == 401


def test_admin_route_blocked_for_unauthenticated_user(client):
    from tests.conftest import event_payload

    response = client.post("/api/events", json=event_payload(event_code="NO-AUTH"))
    assert response.status_code == 401


def test_admin_route_blocked_for_non_admin_user(client, user_token):
    from tests.conftest import event_payload

    response = client.post(
        "/api/events",
        json=event_payload(event_code="SHOULD-NOT-CREATE"),
        headers=auth_header(user_token),
    )
    assert response.status_code == 403
    # The forbidden request must not have created anything.
    assert client.get("/api/events").json() == []


def test_me_returns_profile_for_authenticated_user(client, user_token):
    response = client.get("/api/auth/me", headers=auth_header(user_token))
    assert response.status_code == 200
    body = response.json()
    assert body["email"] == "user@example.com"
    assert body["role"] == "user"
    assert "id" in body


def test_me_blocked_without_token(client):
    response = client.get("/api/auth/me")
    assert response.status_code == 401


def test_me_blocked_with_garbage_token(client):
    response = client.get("/api/auth/me", headers=auth_header("not-a-jwt"))
    assert response.status_code == 401


def test_me_reflects_admin_role(client, admin_token):
    response = client.get("/api/auth/me", headers=auth_header(admin_token))
    assert response.status_code == 200
    assert response.json()["role"] == "admin"

