"""Engine and session factory.

The engine is configured once at import time from the current settings. SQLite
file databases (local/test) need `check_same_thread=False` because the ASGI
server calls into the DB across threads; PostgreSQL does not.
"""

from __future__ import annotations

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.config import settings

_connect_args = {"check_same_thread": False} if settings.is_sqlite else {}

engine = create_engine(
    settings.database_url,
    connect_args=_connect_args,
    pool_pre_ping=True,
    future=True,
)

SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)


def create_all_tables() -> None:
    """Create all tables. Importing the models here ensures they are registered
    on the Base.metadata before create_all runs."""
    from app.db.base import Base
    from app.models import booking, event, user  # noqa: F401

    Base.metadata.create_all(bind=engine)
