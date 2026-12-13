"""Authentication service: registration, login, and admin seeding.

Every public function owns its transaction: it flushes via the repositories and
commits here, so callers do not need to know about transaction boundaries.
"""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.core.exceptions import AuthError, ConflictError
from app.core.security import create_access_token, hash_password, verify_password
from app.models.user import User
from app.repositories import user_repo
from app.schemas.auth import TokenResponse


def register(db: Session, email: str, password: str) -> User:
    """Register a new standard user. Duplicate emails are rejected."""
    if user_repo.email_exists(db, email):
        raise ConflictError("A user with this email already exists")
    user = user_repo.create_user(
        db,
        email=email,
        password_hash=hash_password(password),
        role="user",
    )
    db.commit()
    return user


def login(db: Session, email: str, password: str) -> TokenResponse:
    """Verify credentials and return a signed JWT.

    The same generic message is returned for an unknown email and a wrong
    password so an attacker cannot enumerate registered addresses.
    """
    user = user_repo.get_by_email(db, email)
    if user is None or not verify_password(password, user.password_hash):
        raise AuthError("Invalid email or password")
    token = create_access_token(
        subject=str(user.id),
        extra_claims={"role": user.role, "email": user.email},
    )
    return TokenResponse(access_token=token, role=user.role, email=user.email)


def ensure_admin_user(db: Session, email: str, password: str) -> User | None:
    """Idempotently seed an admin account at startup.

    Returns the existing user if the email is already taken (without changing
    its role), otherwise creates a new admin. Used by `main.py` startup when the
    admin credentials are provided through environment variables.
    """
    if user_repo.email_exists(db, email):
        return user_repo.get_by_email(db, email)
    user = user_repo.create_user(
        db,
        email=email,
        password_hash=hash_password(password),
        role="admin",
    )
    db.commit()
    return user
