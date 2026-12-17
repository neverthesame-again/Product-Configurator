"""OAuth 2.0 / OIDC JWT authentication, RBAC, and customer-level ownership isolation.

Supports:
- External OIDC JWKS validation when OIDC_JWKS_URL is configured.
- Local HS256 OIDC-shaped JWTs for development and DEMO mode (issued via POST /api/v1/auth/demo-token).
- Token extraction from Authorization Bearer header OR `?token=` query param (needed for browser EventSource SSE).
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Callable

import jwt
from fastapi import Depends, HTTPException, Query, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from ..core.config import allow_demo_auth, jwt_secret, oidc_audience, oidc_issuer, oidc_jwks_url

_bearer = HTTPBearer(auto_error=False)
_jwks_client_cache: dict[str, jwt.PyJWKClient] = {}

VALID_ROLES = {"customer", "underwriter", "admin"}


@dataclass(frozen=True)
class Principal:
    subject: str
    name: str
    email: str
    role: str
    scopes: tuple[str, ...] = ()

    @property
    def is_privileged(self) -> bool:
        return self.role in {"underwriter", "admin"}


def issue_demo_token(
    subject: str = "demo-customer-001",
    name: str = "Aarav Mehta (Demo)",
    email: str = "aarav.mehta@demo.meridianlife.local",
    role: str = "customer",
    expires_minutes: int = 480,
) -> str:
    if not allow_demo_auth():
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Demo auth token issuer is disabled")
    if role not in VALID_ROLES:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"Invalid role: {role}")
    now = datetime.now(timezone.utc)
    payload = {
        "iss": oidc_issuer(),
        "aud": oidc_audience(),
        "sub": subject,
        "name": name,
        "email": email,
        "role": role,
        "scope": "underwriting:read underwriting:write" + (" underwriting:review" if role in {"underwriter", "admin"} else ""),
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=expires_minutes)).timestamp()),
    }
    return jwt.encode(payload, jwt_secret(), algorithm="HS256")


def decode_token(token: str) -> Principal:
    jwks_url = oidc_jwks_url()
    try:
        if jwks_url:
            client = _jwks_client_cache.get(jwks_url)
            if client is None:
                client = jwt.PyJWKClient(jwks_url)
                _jwks_client_cache[jwks_url] = client
            signing_key = client.get_signing_key_from_jwt(token)
            claims = jwt.decode(
                token,
                signing_key.key,
                algorithms=["RS256", "ES256"],
                audience=oidc_audience(),
                issuer=oidc_issuer(),
            )
        else:
            claims = jwt.decode(
                token,
                jwt_secret(),
                algorithms=["HS256"],
                audience=oidc_audience(),
                issuer=oidc_issuer(),
            )
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication token expired") from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid authentication token") from exc

    role = str(claims.get("role", "customer")).lower()
    if role not in VALID_ROLES:
        role = "customer"
    scopes = tuple(str(claims.get("scope", "")).split())
    return Principal(
        subject=str(claims["sub"]),
        name=str(claims.get("name", claims["sub"])),
        email=str(claims.get("email", "")),
        role=role,
        scopes=scopes,
    )


def get_current_principal(
    request: Request,
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
    token: str | None = Query(default=None),
) -> Principal:
    raw = creds.credentials if creds else token
    if not raw:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Bearer authentication token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    principal = decode_token(raw)
    request.state.principal = principal
    return principal


def require_roles(*allowed_roles: str) -> Callable[[Principal], Principal]:
    allowed = set(allowed_roles)

    def _checker(principal: Principal = Depends(get_current_principal)) -> Principal:
        if principal.role not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{principal.role}' is not authorized for this action. Required: {sorted(allowed)}",
            )
        return principal

    return _checker


def enforce_application_access(principal: Principal, owner_subject: str) -> None:
    """Enforce customer-level data isolation: customers can only access their own applications."""
    if principal.is_privileged:
        return
    if principal.subject != owner_subject:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: you cannot access another customer's underwriting application",
        )
