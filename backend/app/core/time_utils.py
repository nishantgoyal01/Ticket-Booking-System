"""Small time helpers so datetime comparisons are correct on every backend.

SQLite stores timezone-aware datetimes as naive UTC text (it drops the tzinfo on
write and returns naive values on read). PostgreSQL stores them natively. To
keep "is this event in the past?" working on both, every value read from the
database is normalized back to timezone-aware UTC before it is compared, and
every value written is converted to UTC first.
"""

from __future__ import annotations

from datetime import UTC, datetime


def as_aware_utc(dt: datetime) -> datetime:
    """Normalize a datetime to timezone-aware UTC.

    Naive values are assumed to already be UTC, which matches our storage
    convention; aware values are converted to UTC.
    """
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def utc_now() -> datetime:
    return datetime.now(UTC)
