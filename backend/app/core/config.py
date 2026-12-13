"""Application settings loaded from environment variables.

Defaults are tuned for local/test runs against a file-based SQLite database so
the app runs out of the box without provisioning PostgreSQL. Override via a
`.env` file or real environment variables for any non-local deployment.
"""

from __future__ import annotations

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Database. SQLite for local/test, postgresql+psycopg2://... for production.
    database_url: str = "sqlite:///./ticketing.db"

    # JWT.
    jwt_secret: str = "dev-secret-change-me"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60

    # CORS (comma-separated list of allowed frontend origins).
    cors_origins: str = "http://localhost:8000,http://127.0.0.1:8000"

    # Optional admin account seeded at startup. Set both in production/CI to get
    # an admin user without a manual step; leave blank to skip seeding.
    admin_email: str | None = None
    admin_password: str | None = None

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")


settings = Settings()
