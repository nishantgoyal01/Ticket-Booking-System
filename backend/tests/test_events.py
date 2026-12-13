"""Event tests: listing, search filters, CRUD, the unique-code rule, and seats."""

from __future__ import annotations

from tests.conftest import auth_header, event_payload, future_iso, past_iso


def _create(client, token, **overrides):
    response = client.post("/api/events", json=event_payload(**overrides), headers=auth_header(token))
    assert response.status_code == 201, response.text
    return response.json()


# --- Listing ---------------------------------------------------------------

def test_list_returns_only_upcoming_events(client, admin_token):
    _create(client, admin_token, event_code="FUTURE-1")
    # A past event is created directly (admin allows past datetimes) but must
    # not appear in the upcoming listing.
    _create(client, admin_token, event_code="PAST-1", event_datetime=past_iso(1))

    body = client.get("/api/events").json()
    codes = [e["event_code"] for e in body]
    assert "FUTURE-1" in codes
    assert "PAST-1" not in codes


def test_list_is_ordered_by_event_datetime_ascending(client, admin_token):
    later = _create(client, admin_token, event_code="LATE", event_datetime=future_iso(20))
    sooner = _create(client, admin_token, event_code="EARLY", event_datetime=future_iso(2))
    body = client.get("/api/events").json()
    assert body[0]["event_code"] == sooner["event_code"]
    assert body[1]["event_code"] == later["event_code"]


# --- Search filters --------------------------------------------------------

def test_search_by_name_substring(client, admin_token):
    _create(client, admin_token, event_code="C1", name="Jazz Night")
    _create(client, admin_token, event_code="C2", name="Rock Festival")
    body = client.get("/api/events/search", params={"name": "jazz"}).json()
    assert [e["event_code"] for e in body] == ["C1"]


def test_search_by_venue(client, admin_token):
    _create(client, admin_token, event_code="V1", venue="Apollo Theater")
    _create(client, admin_token, event_code="V2", venue="O2 Arena")
    body = client.get("/api/events/search", params={"venue": "apollo"}).json()
    assert [e["event_code"] for e in body] == ["V1"]


def test_search_by_category(client, admin_token):
    _create(client, admin_token, event_code="S1", category="sports")
    _create(client, admin_token, event_code="S2", category="concert")
    body = client.get("/api/events/search", params={"category": "sports"}).json()
    assert [e["event_code"] for e in body] == ["S1"]


def test_search_by_date_range(client, admin_token):
    _create(client, admin_token, event_code="D1", event_datetime=future_iso(3))
    _create(client, admin_token, event_code="D2", event_datetime=future_iso(40))
    body = client.get(
        "/api/events/search",
        params={"date_from": future_iso(1), "date_to": future_iso(10)},
    ).json()
    assert [e["event_code"] for e in body] == ["D1"]


def test_search_by_price_range(client, admin_token):
    _create(client, admin_token, event_code="P1", ticket_price="25.00")
    _create(client, admin_token, event_code="P2", ticket_price="250.00")
    body = client.get(
        "/api/events/search", params={"price_min": "10", "price_max": "100"}
    ).json()
    assert [e["event_code"] for e in body] == ["P1"]


def test_search_combines_multiple_filters(client, admin_token):
    _create(client, admin_token, event_code="X1", category="concert", venue="Hall A", ticket_price="30.00")
    _create(client, admin_token, event_code="X2", category="concert", venue="Hall B", ticket_price="30.00")
    _create(client, admin_token, event_code="X3", category="theatre", venue="Hall A", ticket_price="30.00")
    body = client.get(
        "/api/events/search", params={"category": "concert", "venue": "Hall A"}
    ).json()
    assert [e["event_code"] for e in body] == ["X1"]


# --- Create / unique code --------------------------------------------------

def test_create_event_as_admin(client, admin_token):
    body = _create(client, admin_token, event_code="NEW-1", seats_available=50)
    assert body["event_code"] == "NEW-1"
    assert body["seats_available"] == 50
    assert body["id"]


def test_create_rejects_duplicate_event_code(client, admin_token):
    _create(client, admin_token, event_code="DUP-CODE")
    response = client.post(
        "/api/events",
        json=event_payload(event_code="DUP-CODE"),
        headers=auth_header(admin_token),
    )
    assert response.status_code == 409
    assert "DUP-CODE" in response.json()["detail"]


# --- Update ----------------------------------------------------------------

def test_update_event_as_admin(client, admin_token):
    event = _create(client, admin_token, event_code="UP-1")
    response = client.put(
        f"/api/events/{event['id']}",
        json={"name": "Renamed Event", "venue": "New Venue"},
        headers=auth_header(admin_token),
    )
    assert response.status_code == 200
    body = response.json()
    assert body["name"] == "Renamed Event"
    assert body["venue"] == "New Venue"
    assert body["event_code"] == "UP-1"  # unchanged


def test_update_rejects_duplicate_event_code(client, admin_token):
    _create(client, admin_token, event_code="TAKEN")
    event = _create(client, admin_token, event_code="FREE")
    response = client.put(
        f"/api/events/{event['id']}",
        json={"event_code": "TAKEN"},
        headers=auth_header(admin_token),
    )
    assert response.status_code == 409
    assert "TAKEN" in response.json()["detail"]


def test_update_nonexistent_event_returns_404(client, admin_token):
    response = client.put(
        "/api/events/9999",
        json={"name": "Nope"},
        headers=auth_header(admin_token),
    )
    assert response.status_code == 404


# --- Delete ----------------------------------------------------------------

def test_delete_event_as_admin(client, admin_token):
    event = _create(client, admin_token, event_code="DEL-1")
    response = client.delete(f"/api/events/{event['id']}", headers=auth_header(admin_token))
    assert response.status_code == 204
    assert client.get("/api/events").json() == []


def test_delete_nonexistent_event_returns_404(client, admin_token):
    response = client.delete("/api/events/9999", headers=auth_header(admin_token))
    assert response.status_code == 404


# --- Add seats -------------------------------------------------------------

def test_add_seats_increases_available(client, admin_token):
    event = _create(client, admin_token, event_code="SEAT-1", seats_available=10)
    response = client.post(
        f"/api/events/{event['id']}/add-seats",
        json={"seats": 50},
        headers=auth_header(admin_token),
    )
    assert response.status_code == 200
    assert response.json()["seats_available"] == 60


def test_add_seats_rejects_non_positive_count(client, admin_token):
    event = _create(client, admin_token, event_code="SEAT-2")
    for bad in (0, -5):
        response = client.post(
            f"/api/events/{event['id']}/add-seats",
            json={"seats": bad},
            headers=auth_header(admin_token),
        )
        assert response.status_code == 422
