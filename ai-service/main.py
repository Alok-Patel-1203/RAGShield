import logging

import uvicorn
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from config import get_settings
from routes.internal import router as internal_router
from security.request_limit import RequestSizeLimitMiddleware

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
logger = logging.getLogger("ragshield-ai-service")


def create_app() -> FastAPI:
    """Create and configure the internal-only FastAPI application.

    IMPORTANT:
    - This service does NOT manage users or connect to MongoDB.
    - Every endpoint under /internal requires a short-lived signed service token
      issued by the Express backend.
    - Do NOT expose this port publicly.
    """
    settings = get_settings()
    is_prod = settings.app_env == "production"

    app = FastAPI(
        title="RAGShield Internal AI Service",
        version="0.1.0",
        docs_url=None if is_prod else "/docs",
        redoc_url=None if is_prod else "/redoc",
        openapi_url=None if is_prod else "/openapi.json",
    )

    # Enforce strict request body size limit before routing.
    app.add_middleware(
        RequestSizeLimitMiddleware,
        max_body_bytes=settings.max_request_body_bytes,
    )

    # Safe HTTP error handler (never leaks secrets or tracebacks).
    @app.exception_handler(HTTPException)
    async def http_exception_handler(_request: Request, exc: HTTPException):
        return JSONResponse(
            status_code=exc.status_code,
            content={"error": str(exc.detail), "code": "INTERNAL_REQUEST_ERROR"},
        )

    # Safe Pydantic validation error handler.
    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(_request: Request, exc: RequestValidationError):
        return JSONResponse(
            status_code=422,
            content={
                "error": "Invalid internal request payload",
                "code": "VALIDATION_ERROR",
                "details": [
                    {
                        "field": ".".join(str(p) for p in err.get("loc", [])),
                        "message": err.get("msg", "Invalid value"),
                    }
                    for err in exc.errors()
                ],
            },
        )

    # Catch-all handler so internal stack traces are never sent over HTTP.
    @app.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, exc: Exception):
        logger.error("Unhandled internal error: %s", exc.__class__.__name__)
        return JSONResponse(
            status_code=500,
            content={"error": "Internal AI service error", "code": "INTERNAL_ERROR"},
        )

    app.include_router(internal_router)
    return app


app = create_app()

if __name__ == "__main__":
    settings = get_settings()
    # Bind strictly to localhost during local development (settings.host = "127.0.0.1").
    uvicorn.run(
        "main:app",
        host=settings.host,
        port=settings.port,
        reload=settings.app_env == "development",
    )
