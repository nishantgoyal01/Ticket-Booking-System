"""API routes: auth, events, bookings."""

from app.api.routes.auth import router as auth_router
from app.api.routes.bookings import router as bookings_router
from app.api.routes.events import router as events_router

__all__ = ["auth_router", "bookings_router", "events_router"]
