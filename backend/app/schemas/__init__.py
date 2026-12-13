"""Pydantic v2 schemas (request/response DTOs) for the API."""

from app.schemas.auth import TokenResponse, UserLogin, UserRegister, UserResponse
from app.schemas.booking import BookingCreate, BookingResponse
from app.schemas.event import (
    EventCreate,
    EventResponse,
    EventSearch,
    EventUpdate,
    SeatAddRequest,
)

__all__ = [
    "BookingCreate",
    "BookingResponse",
    "EventCreate",
    "EventResponse",
    "EventSearch",
    "EventUpdate",
    "SeatAddRequest",
    "TokenResponse",
    "UserLogin",
    "UserRegister",
    "UserResponse",
]
