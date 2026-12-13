"""Event schemas: create, update, search filters, seat-add, and response."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field


class EventCreate(BaseModel):
    event_code: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=255)
    venue: str = Field(min_length=1, max_length=255)
    category: str = Field(min_length=1, max_length=64)
    event_datetime: datetime
    ticket_price: Decimal = Field(ge=0, max_digits=10, decimal_places=2)
    seats_available: int = Field(ge=0)


class EventUpdate(BaseModel):
    event_code: str | None = Field(default=None, min_length=1, max_length=64)
    name: str | None = Field(default=None, min_length=1, max_length=255)
    venue: str | None = Field(default=None, min_length=1, max_length=255)
    category: str | None = Field(default=None, min_length=1, max_length=64)
    event_datetime: datetime | None = None
    ticket_price: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=2)
    seats_available: int | None = Field(default=None, ge=0)


class SeatAddRequest(BaseModel):
    seats: int = Field(ge=1, description="Number of seats to add. Must be a positive integer.")


class EventSearch(BaseModel):
    """Filter parameters for the upcoming-events search. All optional."""

    name: str | None = None
    venue: str | None = None
    category: str | None = None
    date_from: datetime | None = None
    date_to: datetime | None = None
    price_min: Decimal | None = None
    price_max: Decimal | None = None


class EventResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_code: str
    name: str
    venue: str
    category: str
    event_datetime: datetime
    ticket_price: Decimal
    seats_available: int
    created_at: datetime
