"""Application-level exceptions that routes translate into JSON responses."""


class ApiError(Exception):
    """An error that is safe to show to the API client."""

    def __init__(self, message, status=400, field=None):
        super().__init__(message)
        self.message = message
        self.status = status
        self.field = field


def not_found(what="Item"):
    return ApiError(f"{what} not found", 404)
