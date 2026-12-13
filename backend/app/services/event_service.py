"""Event service: CRUD, search, the unique-event-code rule, and seat additions.

Admin-only operations check the actor's role here (defense in depth) rather than
only at the route, so the service stays safe to call from tests or other code.
"""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.core.exceptions import ConflictError, ForbiddenError, NotFoundError
from app.core.time_utils import as_aware_utc, utc_now
from app.models.event import Event
from app.models.user import User
from app.repositories import event_repo
from app.schemas.event import EventCreate, EventSearch, EventUpdate


def _require_admin(actor: User) -> None:
    if not actor.is_admin:
        raise ForbiddenError("Admin access required")


def list_upcoming(db: Session) -> list[Event]:
    return event_repo.list_upcoming(db, utc_now())


def search_events(db: Session, filters: EventSearch) -> list[Event]:
    return event_repo.search(db, utc_now(), filters)


def create_event(db: Session, data: EventCreate, actor: User) -> Event:
    _require_admin(actor)
    if event_repo.get_by_event_code(db, data.event_code) is not None:
        raise ConflictError(f"Event code '{data.event_code}' already exists")
    fields = data.model_dump()
    fields["event_datetime"] = as_aware_utc(data.event_datetime)
    event = event_repo.create_event(db, fields)
    db.commit()
    return event


def update_event(db: Session, event_id: int, data: EventUpdate, actor: User) -> Event:
    _require_admin(actor)
    event = event_repo.get_by_id(db, event_id)
    if event is None:
        raise NotFoundError("Event not found")
    # Reject a duplicate event_code only when it actually changes and belongs to
    # a different event.
    if data.event_code and data.event_code != event.event_code:
        existing = event_repo.get_by_event_code(db, data.event_code)
        if existing is not None and existing.id != event.id:
            raise ConflictError(f"Event code '{data.event_code}' already exists")
    fields = data.model_dump(exclude_unset=True)
    if fields.get("event_datetime") is not None:
        fields["event_datetime"] = as_aware_utc(fields["event_datetime"])
    event = event_repo.apply_update(db, event, fields)
    db.commit()
    return event


def delete_event(db: Session, event_id: int, actor: User) -> None:
    _require_admin(actor)
    event = event_repo.get_by_id(db, event_id)
    if event is None:
        raise NotFoundError("Event not found")
    event_repo.delete_event(db, event)
    db.commit()


def add_seats(db: Session, event_id: int, seats: int, actor: User) -> Event:
    _require_admin(actor)
    if seats < 1:
        raise ForbiddenError("Seat count must be a positive integer")
    # Lock the row so a concurrent booking cannot race the increment.
    event = event_repo.get_by_id_for_update(db, event_id)
    if event is None:
        raise NotFoundError("Event not found")
    event.seats_available += seats
    db.flush()
    db.refresh(event)
    db.commit()
    return event
