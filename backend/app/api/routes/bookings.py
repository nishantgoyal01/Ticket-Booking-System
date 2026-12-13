"""Booking routes: list the current user's bookings and cancel one."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.base import get_db
from app.models.user import User
from app.schemas.booking import BookingResponse
from app.services import booking_service

router = APIRouter(prefix="/api/bookings", tags=["bookings"])


@router.get("/me", response_model=list[BookingResponse])
def my_bookings(
    db: Session = Depends(get_db),
    actor: User = Depends(get_current_user),
) -> list[BookingResponse]:
    return [BookingResponse.model_validate(b) for b in booking_service.list_my_bookings(db, actor)]


@router.post("/{booking_id}/cancel", response_model=BookingResponse)
def cancel_booking(
    booking_id: int,
    db: Session = Depends(get_db),
    actor: User = Depends(get_current_user),
) -> BookingResponse:
    return BookingResponse.model_validate(
        booking_service.cancel_booking(db, booking_id, actor)
    )
