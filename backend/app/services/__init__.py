"""Service layer: business rules live here, one module per aggregate."""

from app.services.auth_service import ensure_admin_user, login, register
from app.services.booking_service import book_tickets, cancel_booking, list_my_bookings
from app.services.event_service import (
    add_seats,
    create_event,
    delete_event,
    list_upcoming,
    search_events,
    update_event,
)

__all__ = [
    "add_seats",
    "book_tickets",
    "cancel_booking",
    "create_event",
    "delete_event",
    "ensure_admin_user",
    "list_my_bookings",
    "list_upcoming",
    "login",
    "register",
    "search_events",
    "update_event",
]
