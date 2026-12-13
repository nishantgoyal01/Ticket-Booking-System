"""Booking schemas: create request and response (with an event snapshot)."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.event import EventResponse


class BookingCreate(BaseModel):
    tickets: int = Field(ge=1, description="Number of tickets to book. Must be >= 1.")


class BookingResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    event_id: int
    tickets: int
    total_price: Decimal
    booked_at: datetime
    status: str
    # Event snapshot included so the frontend can render "My Bookings" without a
    # second round-trip per booking.
    event: EventResponse | None = None
