class ApiError(Exception):
    """Expected, client-visible failure. Serialised as {code, message, fields?}."""

    def __init__(self, status: int, code: str, message: str, fields: dict[str, str] | None = None) -> None:
        super().__init__(message)
        self.status, self.code, self.message, self.fields = status, code, message, fields
