"""Shared route dependencies."""

from __future__ import annotations

import jwt
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.exceptions import AuthError
from app.core.security import decode_access_token
from app.db.base import get_db
from app.models.user import User
from app.repositories import user_repo

# auto_error=False so we can raise our own 401 with a consistent body instead of
# FastAPI's default "Not authenticated" response.
_bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Decode the bearer token and return the active user, or raise 401."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise AuthError("Missing or invalid authorization header")
    try:
        payload = decode_access_token(credentials.credentials)
    except jwt.PyJWTError as exc:
        raise AuthError("Invalid or expired token") from exc
    user_id = payload.get("sub")
    if user_id is None:
        raise AuthError("Invalid token payload")
    user = user_repo.get_by_id(db, int(user_id))
    if user is None:
        raise AuthError("User not found")
    return user
