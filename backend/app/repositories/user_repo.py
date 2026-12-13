"""User repository: persistence-only functions for the User model."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.user import User


def get_by_email(db: Session, email: str) -> User | None:
    stmt = select(User).where(User.email == email)
    return db.scalars(stmt).first()


def get_by_id(db: Session, user_id: int) -> User | None:
    return db.get(User, user_id)


def email_exists(db: Session, email: str) -> bool:
    return get_by_email(db, email) is not None


def create_user(db: Session, email: str, password_hash: str, role: str = "user") -> User:
    user = User(email=email, password_hash=password_hash, role=role)
    db.add(user)
    db.flush()  # populate user.id without committing; caller owns the transaction
    db.refresh(user)
    return user
