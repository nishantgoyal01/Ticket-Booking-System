"""Booking tests: booking, price snapshot, seat math, ownership, and cancellation."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from tests.conftest import auth_header, event_payload, login_user, past_iso, register_user


def _create_event(client, token, **overrides):
    response = client.post(
        "/api/events", json=event_payload(**overrides), headers=auth_header(token)
    )
    assert response.status_code == 201, response.text
    return response.json()


def _book(client, token, event_id, tickets):
    return client.post(
        f"/api/events/{event_id}/book",
        json={"tickets": tickets},
        headers=auth_header(token),
    )


# --- Happy path ------------------------------------------------------------

def test_book_deducts_seats_and_locks_total_price(client, admin_token, user_token):
    event = _create_event(client, admin_token, event_code="B1", ticket_price="50.00", seats_available=10)
    response = _book(client, user_token, event["id"], 2)
    assert response.status_code == 201
    body = response.json()
    assert body["tickets"] == 2
    assert body["total_price"] == "100.00"  # 50.00 * 2, locked at booking time
    assert body["status"] == "confirmed"

    # Remaining seats dropped by exactly the booked amount.
    fresh = client.get("/api/events").json()
    assert fresh[0]["seats_available"] == 8


def test_total_price_locked_against_later_price_change(client, admin_token, user_token):
    event = _create_event(client, admin_token, event_code="B2", ticket_price="40.00", seats_available=5)
    _book(client, user_token, event["id"], 1)

    # Admin raises the ticket price after the booking was made.
    client.put(
        f"/api/events/{event['id']}",
        json={"ticket_price": "999.00"},
        headers=auth_header(admin_token),
    )

    bookings = client.get("/api/bookings/me", headers=auth_header(user_token)).json()
    assert bookings[0]["total_price"] == "40.00"  # snapshot unchanged


# --- Ticket-count validation ----------------------------------------------

def test_book_rejects_zero_or_negative_tickets(client, admin_token, user_token):
    event = _create_event(client, admin_token, event_code="B3", seats_available=10)
    for bad in (0, -3):
        response = _book(client, user_token, event["id"], bad)
        assert response.status_code == 422
    # No seats were deducted by the rejected requests.
    assert client.get("/api/events").json()[0]["seats_available"] == 10


def test_book_rejects_exceeding_available_seats_without_mutating(client, admin_token, user_token):
    event = _create_event(client, admin_token, event_code="B4", seats_available=3)
    response = _book(client, user_token, event["id"], 5)
    assert response.status_code == 409
    assert client.get("/api/events").json()[0]["seats_available"] == 3


# --- Past events -----------------------------------------------------------

def test_book_rejects_past_event_without_mutating_seats(client, admin_token, user_token, db):
    from app.models.event import Event

    event = _create_event(
        client, admin_token, event_code="B5", event_datetime=past_iso(1), seats_available=10
    )
    response = _book(client, user_token, event["id"], 2)
    assert response.status_code == 409
    # Read seats straight from the DB; the rejected booking must not have mutated them.
    assert db.get(Event, event["id"]).seats_available == 10


# --- Ownership / listing ---------------------------------------------------

def test_list_my_bookings_returns_only_current_user_bookings(client, admin_token):
    register_user(client, "a@example.com", "Password123")
    register_user(client, "b@example.com", "Password123")
    token_a = login_user(client, "a@example.com", "Password123")
    token_b = login_user(client, "b@example.com", "Password123")

    event = _create_event(client, admin_token, event_code="B6", seats_available=10)
    _book(client, token_a, event["id"], 1)
    _book(client, token_b, event["id"], 2)

    mine_a = client.get("/api/bookings/me", headers=auth_header(token_a)).json()
    mine_b = client.get("/api/bookings/me", headers=auth_header(token_b)).json()
    assert len(mine_a) == 1 and mine_a[0]["tickets"] == 1
    assert len(mine_b) == 1 and mine_b[0]["tickets"] == 2


def test_book_requires_authentication(client, admin_token):
    event = _create_event(client, admin_token, event_code="B7", seats_available=10)
    response = client.post(f"/api/events/{event['id']}/book", json={"tickets": 1})
    assert response.status_code == 401


# --- Cancellation ----------------------------------------------------------

def test_cancel_restores_seats_and_sets_status(client, admin_token, user_token):
    event = _create_event(client, admin_token, event_code="C1", seats_available=10)
    booking = _book(client, user_token, event["id"], 3).json()

    response = client.post(
        f"/api/bookings/{booking['id']}/cancel", headers=auth_header(user_token)
    )
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "cancelled"

    # Seats restored to the original count.
    fresh = client.get("/api/events").json()
    assert fresh[0]["seats_available"] == 10


def test_cancel_rejects_other_users_booking(client, admin_token):
    register_user(client, "owner@example.com", "Password123")
    register_user(client, "intruder@example.com", "Password123")
    owner = login_user(client, "owner@example.com", "Password123")
    intruder = login_user(client, "intruder@example.com", "Password123")

    event = _create_event(client, admin_token, event_code="C2", seats_available=10)
    booking = _book(client, owner, event["id"], 2).json()

    response = client.post(
        f"/api/bookings/{booking['id']}/cancel", headers=auth_header(intruder)
    )
    assert response.status_code == 403
    # Booking is still confirmed and seats still deducted.
    mine = client.get("/api/bookings/me", headers=auth_header(owner)).json()
    assert mine[0]["status"] == "confirmed"


def test_cancel_rejects_double_cancellation(client, admin_token, user_token):
    event = _create_event(client, admin_token, event_code="C3", seats_available=10)
    booking = _book(client, user_token, event["id"], 1).json()
    first = client.post(f"/api/bookings/{booking['id']}/cancel", headers=auth_header(user_token))
    assert first.status_code == 200
    second = client.post(f"/api/bookings/{booking['id']}/cancel", headers=auth_header(user_token))
    assert second.status_code == 409


def test_cancel_rejects_cancellation_after_event_start(client, admin_token, user_token, db):
    from app.models.event import Event

    # Create a future event, book, then move the event into the past and try cancel.
    event = _create_event(client, admin_token, event_code="C4", seats_available=10)
    booking = _book(client, user_token, event["id"], 1).json()

    past = (datetime.now(UTC) - timedelta(days=2)).isoformat()
    client.put(
        f"/api/events/{event['id']}",
        json={"event_datetime": past},
        headers=auth_header(admin_token),
    )

    response = client.post(f"/api/bookings/{booking['id']}/cancel", headers=auth_header(user_token))
    assert response.status_code == 409
    # Seats were NOT restored: 10 - 1 booked = 9, still deducted.
    assert db.get(Event, event["id"]).seats_available == 9
