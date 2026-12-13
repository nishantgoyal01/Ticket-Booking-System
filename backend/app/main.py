"""FastAPI application entrypoint.

Wires together routers, CORS, the domain-error handler, and startup table
creation + optional admin seeding. Run with:

    uvicorn app.main:app --reload
"""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import auth_router, bookings_router, events_router
from app.core.config import settings
from app.core.exceptions import DomainError
from app.db.session import SessionLocal, create_all_tables
from app.services import auth_service


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Ensure tables exist (SQLite file DB is created on first run).
    create_all_tables()
    # Optional admin seed so the app is usable immediately after deploy.
    if settings.admin_email and settings.admin_password:
        with SessionLocal() as db:
            auth_service.ensure_admin_user(db, settings.admin_email, settings.admin_password)
    yield


app = FastAPI(
    title="Event Ticket Booking System",
    description="Incubyte assessment backend: events, bookings, and auth.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(events_router)
app.include_router(bookings_router)


@app.exception_handler(DomainError)
def handle_domain_error(_: object, exc: DomainError) -> JSONResponse:
    """Map every business-rule violation to a JSON {detail: ...} response."""
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})


@app.get("/health", tags=["meta"])
def health() -> dict[str, str]:
    return {"status": "ok"}
