"""Booking repository: persistence-only functions for the Booking model."""

from __future__ import annotations

from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.booking import Booking


def create_booking(
    db: Session,
    user_id: int,
    event_id: int,
    tickets: int,
    total_price: Decimal,
) -> Booking:
    booking = Booking(
        user_id=user_id,
        event_id=event_id,
        tickets=tickets,
        total_price=total_price,
        status="confirmed",
    )
    db.add(booking)
    db.flush()
    db.refresh(booking)
    return booking


def get_by_id(db: Session, booking_id: int) -> Booking | None:
    return db.get(Booking, booking_id)


def list_for_user(db: Session, user_id: int) -> list[Booking]:
    stmt = (
        select(Booking)
        .where(Booking.user_id == user_id)
        .order_by(Booking.booked_at.desc())
    )
    return list(db.scalars(stmt).all())


def set_status(db: Session, booking: Booking, status: str) -> Booking:
    booking.status = status
    db.flush()
    db.refresh(booking)
    return booking
