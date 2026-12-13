"""Booking service: booking, listing, and cancellation with concurrency safety.

Booking deducts seats atomically: the event row is locked (`SELECT ... FOR
UPDATE` on PostgreSQL) for the duration of the transaction, so two concurrent
bookings on the same event cannot oversell. Cancellation restores seats under
the same lock. All validation runs before any mutation, so a failed booking
leaves `seats_available` untouched.
"""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.core.exceptions import ConflictError, DomainError, ForbiddenError, NotFoundError
from app.core.time_utils import as_aware_utc, utc_now
from app.models.booking import Booking
from app.models.user import User
from app.repositories import booking_repo, event_repo


def book_tickets(db: Session, event_id: int, tickets: int, actor: User) -> Booking:
    # Row lock prevents overselling under concurrent bookings.
    event = event_repo.get_by_id_for_update(db, event_id)
    if event is None:
        raise NotFoundError("Event not found")

    if tickets < 1:
        raise DomainError("Ticket count must be at least 1", status_code=400)

    if as_aware_utc(event.event_datetime) <= utc_now():
        raise ConflictError("Cannot book a past event")

    if tickets > event.seats_available:
        raise ConflictError("Not enough seats available")

    # Price is locked to the current ticket price at booking time.
    total_price = event.ticket_price * tickets
    event.seats_available -= tickets
    booking = booking_repo.create_booking(
        db,
        user_id=actor.id,
        event_id=event.id,
        tickets=tickets,
        total_price=total_price,
    )
    db.commit()
    return booking


def list_my_bookings(db: Session, actor: User) -> list[Booking]:
    return booking_repo.list_for_user(db, actor.id)


def cancel_booking(db: Session, booking_id: int, actor: User) -> Booking:
    booking = booking_repo.get_by_id(db, booking_id)
    if booking is None:
        raise NotFoundError("Booking not found")
    if booking.user_id != actor.id:
        raise ForbiddenError("You can only cancel your own bookings")
    if booking.status == "cancelled":
        raise ConflictError("Booking is already cancelled")

    event = event_repo.get_by_id_for_update(db, booking.event_id)
    if event is None:
        raise NotFoundError("Event not found")
    if as_aware_utc(event.event_datetime) <= utc_now():
        raise ConflictError("Cannot cancel a booking after the event has started")

    booking_repo.set_status(db, booking, "cancelled")
    event.seats_available += booking.tickets
    db.commit()
    return booking
