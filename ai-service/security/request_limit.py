from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse


class RequestSizeLimitMiddleware(BaseHTTPMiddleware):
    """Rejects HTTP requests whose body exceeds max_body_bytes.

    Checks both the Content-Length header (fast path) and the actual body size
    in case Content-Length is missing or spoofed.
    """

    def __init__(self, app, max_body_bytes: int) -> None:
        super().__init__(app)
        self.max_body_bytes = max_body_bytes

    async def dispatch(self, request: Request, call_next):
        content_length = request.headers.get("content-length")
        if content_length is not None:
            try:
                if int(content_length) > self.max_body_bytes:
                    return JSONResponse(
                        status_code=413,
                        content={"error": "Request body too large", "code": "PAYLOAD_TOO_LARGE"},
                    )
            except ValueError:
                return JSONResponse(
                    status_code=400,
                    content={"error": "Invalid Content-Length header", "code": "INVALID_HEADER"},
                )

        body = await request.body()
        if len(body) > self.max_body_bytes:
            return JSONResponse(
                status_code=413,
                content={"error": "Request body too large", "code": "PAYLOAD_TOO_LARGE"},
            )

        return await call_next(request)
