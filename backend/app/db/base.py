"""Declarative base and the request-scoped database session dependency."""

from __future__ import annotations

from collections.abc import Generator

from sqlalchemy.orm import Session, declarative_base

from app.db.session import SessionLocal

Base = declarative_base()


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency that yields a session and always closes it."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
