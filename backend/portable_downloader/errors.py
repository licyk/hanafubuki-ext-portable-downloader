"""Domain validation errors, independent of host transport."""

INVALID_PARAMS = -32602


class RpcError(ValueError):
    def __init__(self, code: int, message: str):
        super().__init__(message)
        self.code = code
        self.message = message
