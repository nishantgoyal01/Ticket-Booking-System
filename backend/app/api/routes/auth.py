"""Authentication routes: /api/auth/register, /api/auth/login, /api/auth/me."""

from __future__ import annotations

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.base import get_db
from app.models.user import User
from app.schemas.auth import TokenResponse, UserLogin, UserRegister, UserResponse
from app.services import auth_service

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def register(payload: UserRegister, db: Session = Depends(get_db)) -> UserResponse:
    user = auth_service.register(db, payload.email, payload.password)
    return UserResponse.model_validate(user)


@router.post("/login", response_model=TokenResponse)
def login(payload: UserLogin, db: Session = Depends(get_db)) -> TokenResponse:
    return auth_service.login(db, payload.email, payload.password)


@router.get("/me", response_model=UserResponse)
def me(actor: User = Depends(get_current_user)) -> UserResponse:
    """Return the authenticated user's profile.

    Used by the frontend on page load to validate a stored token and refresh the
    cached role (so a role change server-side is reflected without re-login).
    """
    return UserResponse.model_validate(actor)

