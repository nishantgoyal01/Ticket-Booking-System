"""Event repository: persistence + query building for the Event model.

The search/list functions always restrict to upcoming events (event_datetime in
the future) because that is what the public dashboard is for.
"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.event import Event
from app.schemas.event import EventSearch


def get_by_id(db: Session, event_id: int) -> Event | None:
    return db.get(Event, event_id)


def get_by_id_for_update(db: Session, event_id: int) -> Event | None:
    """Fetch an event and lock its row for the current transaction.

    `with_for_update` issues `SELECT ... FOR UPDATE` on PostgreSQL, which
    serialises concurrent bookings on the same event and prevents overselling.
    It is a no-op on SQLite, so tests still pass (SQLite serialises writes via
    its database-level lock anyway).
    """
    stmt = select(Event).where(Event.id == event_id).with_for_update()
    return db.scalars(stmt).first()


def get_by_event_code(db: Session, event_code: str) -> Event | None:
    stmt = select(Event).where(Event.event_code == event_code)
    return db.scalars(stmt).first()


def list_upcoming(db: Session, now: datetime) -> list[Event]:
    stmt = (
        select(Event)
        .where(Event.event_datetime > now)
        .order_by(Event.event_datetime.asc())
    )
    return list(db.scalars(stmt).all())


def search(db: Session, now: datetime, filters: EventSearch) -> list[Event]:
    """Upcoming events filtered by the given criteria. Filters are AND-ed."""
    stmt = select(Event).where(Event.event_datetime > now)

    if filters.name:
        stmt = stmt.where(Event.name.ilike(f"%{filters.name}%"))
    if filters.venue:
        stmt = stmt.where(Event.venue.ilike(f"%{filters.venue}%"))
    if filters.category:
        stmt = stmt.where(Event.category == filters.category)
    if filters.date_from:
        stmt = stmt.where(Event.event_datetime >= filters.date_from)
    if filters.date_to:
        stmt = stmt.where(Event.event_datetime <= filters.date_to)
    if filters.price_min is not None:
        stmt = stmt.where(Event.ticket_price >= filters.price_min)
    if filters.price_max is not None:
        stmt = stmt.where(Event.ticket_price <= filters.price_max)

    stmt = stmt.order_by(Event.event_datetime.asc())
    return list(db.scalars(stmt).all())


def create_event(db: Session, fields: dict) -> Event:
    event = Event(**fields)
    db.add(event)
    db.flush()
    db.refresh(event)
    return event


def apply_update(db: Session, event: Event, fields: dict) -> Event:
    for key, value in fields.items():
        if value is not None:
            setattr(event, key, value)
    db.flush()
    db.refresh(event)
    return event


def delete_event(db: Session, event: Event) -> None:
    db.delete(event)
    db.flush()
