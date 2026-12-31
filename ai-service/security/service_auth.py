import hashlib
import json
import threading
import time
from typing import Any, Optional

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from config import get_settings

# Pin allowed JWT algorithm explicitly to block "alg: none" and key confusion.
SERVICE_JWT_ALGORITHM = "HS256"

# Valid operation scopes accepted by internal endpoints.
ALLOWED_SCOPES = {
    "health:read",
    "documents:process",
    "rag:query",
    "documents:delete",
    "evaluations:run",
}

bearer_scheme = HTTPBearer(auto_error=False)


class ReplayProtectionStore:
    """Simple thread-safe in-memory store for seen service-token IDs (jti).

    For single-instance local dev / portfolio use, this prevents a captured
    signed token from being replayed on sensitive operations within its TTL.
    For multi-instance production deployments, replace with Redis SETNX + TTL.
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._seen: dict[str, float] = {}

    def check_and_record(self, jti: str, expires_at: float) -> bool:
        """Return True if jti is fresh (and record it); False if it was replayed."""
        now = time.time()
        with self._lock:
            # Clean up expired entries to keep memory bounded.
            expired = [key for key, exp in self._seen.items() if exp <= now]
            for key in expired:
                del self._seen[key]

            if jti in self._seen:
                return False

            self._seen[jti] = expires_at
            return True

    def clear(self) -> None:
        """Helper used by tests to reset replay state."""
        with self._lock:
            self._seen.clear()


replay_store = ReplayProtectionStore()


def compute_request_hash(method: str, path: str, body: bytes) -> str:
    """Compute a deterministic SHA-256 digest binding the token to this request.

    Express computes the exact same hash over (METHOD, PATH, BODY) and places
    it in the token's `req_hash` claim. If anyone modifies the target path or
    JSON payload in transit, verification fails immediately.
    """
    hasher = hashlib.sha256()
    hasher.update(method.upper().encode("utf-8"))
    hasher.update(b"\n")
    hasher.update(path.encode("utf-8"))
    hasher.update(b"\n")
    hasher.update(body)
    return hasher.hexdigest()


def create_service_token(
    *,
    scope: str,
    jti: str,
    req_hash: str,
    subject: str = "ragshield-express-backend",
    user_id: Optional[str] = None,
    ttl_seconds: int = 60,
    extra_claims: Optional[dict[str, Any]] = None,
) -> str:
    """Helper to generate a short-lived signed service token (used by tests/tools)."""
    settings = get_settings()
    now = int(time.time())
    payload: dict[str, Any] = {
        "iss": settings.internal_service_jwt_issuer,
        "aud": settings.internal_service_jwt_audience,
        "sub": subject,
        "jti": jti,
        "scope": scope,
        "req_hash": req_hash,
        "token_type": "service",
        "iat": now,
        "exp": now + ttl_seconds,
    }
    if user_id:
        payload["user_id"] = user_id
    if extra_claims:
        payload.update(extra_claims)

    return jwt.encode(
        payload,
        settings.internal_service_jwt_secret,
        algorithm=SERVICE_JWT_ALGORITHM,
    )


def verify_service_token_claims(
    token: str,
    *,
    required_scope: str,
    expected_req_hash: str,
    require_replay_check: bool = True,
) -> dict[str, Any]:
    """Verify signature, issuer, audience, expiry, scope, binding, and replay."""
    settings = get_settings()

    if required_scope not in ALLOWED_SCOPES:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Invalid endpoint scope configuration",
        )

    try:
        claims = jwt.decode(
            token,
            settings.internal_service_jwt_secret,
            algorithms=[SERVICE_JWT_ALGORITHM],
            issuer=settings.internal_service_jwt_issuer,
            audience=settings.internal_service_jwt_audience,
            options={
                "require": ["exp", "iat", "iss", "aud", "sub", "jti", "scope"],
            },
        )
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Service token has expired",
        )
    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid service token",
        )

    # Explicitly reject user authentication tokens or tokens missing token_type="service".
    if claims.get("token_type") != "service":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User tokens are not accepted for internal endpoints",
        )

    # Enforce short-lived tokens only.
    ttl = int(claims["exp"]) - int(claims["iat"])
    if ttl <= 0 or ttl > settings.internal_service_jwt_max_ttl_seconds:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Service token lifetime exceeds allowed maximum",
        )

    # Enforce exact operation scope.
    token_scope = claims.get("scope")
    if token_scope != required_scope:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Service token scope is not authorized for this operation",
        )

    # Verify the token is bound to this exact HTTP method, path, and body.
    token_req_hash = claims.get("req_hash")
    if not token_req_hash or token_req_hash != expected_req_hash:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Service token request binding mismatch",
        )

    # Replay protection for sensitive internal operations.
    if require_replay_check:
        jti = str(claims["jti"])
        expires_at = float(claims["exp"])
        if not replay_store.check_and_record(jti, expires_at):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Service token replay detected",
            )

    return claims


def require_service_scope(required_scope: str, *, require_replay_check: bool = True):
    """FastAPI dependency factory that guards an internal endpoint."""

    async def dependency(
        request: Request,
        credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    ) -> dict[str, Any]:
        if not credentials or credentials.scheme.lower() != "bearer":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Missing internal service token",
            )

        body = await request.body()
        req_hash = compute_request_hash(request.method, request.url.path, body)

        return verify_service_token_claims(
            credentials.credentials,
            required_scope=required_scope,
            expected_req_hash=req_hash,
            require_replay_check=require_replay_check,
        )

    return dependency


def serialize_canonical_json(data: dict[str, Any]) -> bytes:
    """Helper to serialize JSON consistently for tests."""
    return json.dumps(data, separators=(",", ":"), sort_keys=False).encode("utf-8")
