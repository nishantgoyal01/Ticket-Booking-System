"""Event routes: list, search, CRUD (admin), add-seats (admin), and book.

Booking lives under /api/events/{id}/book per the spec even though it creates a
booking; it delegates to the booking service.
"""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.base import get_db
from app.models.user import User
from app.schemas.booking import BookingCreate, BookingResponse
from app.schemas.event import EventCreate, EventResponse, EventSearch, EventUpdate, SeatAddRequest
from app.services import booking_service, event_service

router = APIRouter(prefix="/api/events", tags=["events"])


@router.get("", response_model=list[EventResponse])
def list_events(db: Session = Depends(get_db)) -> list[EventResponse]:
    return [EventResponse.model_validate(e) for e in event_service.list_upcoming(db)]


@router.get("/search", response_model=list[EventResponse])
def search_events(
    db: Session = Depends(get_db),
    name: str | None = Query(None),
    venue: str | None = Query(None),
    category: str | None = Query(None),
    date_from: datetime | None = Query(None),
    date_to: datetime | None = Query(None),
    price_min: Decimal | None = Query(None),
    price_max: Decimal | None = Query(None),
) -> list[EventResponse]:
    filters = EventSearch(
        name=name,
        venue=venue,
        category=category,
        date_from=date_from,
        date_to=date_to,
        price_min=price_min,
        price_max=price_max,
    )
    return [EventResponse.model_validate(e) for e in event_service.search_events(db, filters)]


@router.post("", response_model=EventResponse, status_code=status.HTTP_201_CREATED)
def create_event(
    payload: EventCreate,
    db: Session = Depends(get_db),
    actor: User = Depends(get_current_user),
) -> EventResponse:
    return EventResponse.model_validate(event_service.create_event(db, payload, actor))


@router.put("/{event_id}", response_model=EventResponse)
def update_event(
    event_id: int,
    payload: EventUpdate,
    db: Session = Depends(get_db),
    actor: User = Depends(get_current_user),
) -> EventResponse:
    return EventResponse.model_validate(event_service.update_event(db, event_id, payload, actor))


@router.delete("/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_event(
    event_id: int,
    db: Session = Depends(get_db),
    actor: User = Depends(get_current_user),
):
    event_service.delete_event(db, event_id, actor)


@router.post("/{event_id}/add-seats", response_model=EventResponse)
def add_seats(
    event_id: int,
    payload: SeatAddRequest,
    db: Session = Depends(get_db),
    actor: User = Depends(get_current_user),
) -> EventResponse:
    return EventResponse.model_validate(event_service.add_seats(db, event_id, payload.seats, actor))


@router.post(
    "/{event_id}/book", response_model=BookingResponse, status_code=status.HTTP_201_CREATED
)
def book_event(
    event_id: int,
    payload: BookingCreate,
    db: Session = Depends(get_db),
    actor: User = Depends(get_current_user),
) -> BookingResponse:
    return BookingResponse.model_validate(
        booking_service.book_tickets(db, event_id, payload.tickets, actor)
    )
