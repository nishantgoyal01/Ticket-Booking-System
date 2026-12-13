"""Domain-level error raised by services for expected business-rule failures.

Services raise this instead of Starlette/FastAPI exceptions so the service layer
stays decoupled from the web framework. `main.py` installs a handler that maps
each instance to an HTTP response with the matching status code and detail.
"""


class DomainError(Exception):
    def __init__(self, detail: str, status_code: int = 400) -> None:
        self.detail = detail
        self.status_code = status_code
        super().__init__(detail)


class NotFoundError(DomainError):
    def __init__(self, detail: str = "Resource not found") -> None:
        super().__init__(detail=detail, status_code=404)


class ConflictError(DomainError):
    def __init__(self, detail: str = "Conflict") -> None:
        super().__init__(detail=detail, status_code=409)


class AuthError(DomainError):
    def __init__(self, detail: str = "Authentication required") -> None:
        super().__init__(detail=detail, status_code=401)


class ForbiddenError(DomainError):
    def __init__(self, detail: str = "Forbidden") -> None:
        super().__init__(detail=detail, status_code=403)
