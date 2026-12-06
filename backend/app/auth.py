"""Roles and access control.

The portal delegates authentication to Amazon Cognito (decision D6).

With ``AUTH_MODE=cognito`` the ``Authorization: Bearer`` Access Token is validated
(see ``cognito.py``). Role: group ``organizer`` -> ORGANIZER; group ``participant``
-> PARTICIPANT; any other signed-in user -> INTERESTED. With any other value
(default) nobody is authenticated.

Only ``current_user`` knows how the user is identified; endpoints and role checks
do not depend on it.
"""
import os
from dataclasses import dataclass
from enum import IntEnum

from fastapi import Depends, HTTPException, Request

from . import cognito


class Role(IntEnum):
    """Roles of an authenticated user, ordered by privilege.

    Visitors (the *researcher* concept) are not authenticated and have no role.
    """

    INTERESTED = 1  # any authenticated user (c-interested-researcher)
    PARTICIPANT = 2  # validated by an organizer (c-participant-researcher)
    ORGANIZER = 3  # UPM and ESPE researchers (c-organizer)


@dataclass(frozen=True)
class User:
    email: str
    role: Role


def _bearer_token(request: Request) -> str | None:
    scheme, _, token = request.headers.get("Authorization", "").partition(" ")
    return token.strip() if scheme.lower() == "bearer" and token.strip() else None


def _cognito_user(request: Request) -> User | None:
    token = _bearer_token(request)
    if token is None:
        return None
    try:
        claims = cognito.verify_access_token(token)
        email = cognito.email_for(token, claims["sub"])
    except cognito.CognitoError:
        return None
    groups = set(claims.get("cognito:groups", []))
    if "organizer" in groups:
        role = Role.ORGANIZER
    elif "participant" in groups:
        role = Role.PARTICIPANT
    else:
        role = Role.INTERESTED
    return User(email=email, role=role)


def current_user(request: Request) -> User | None:
    """The authenticated user, or None for a visitor."""
    if os.getenv("AUTH_MODE", "off") == "cognito":
        return _cognito_user(request)
    return None


def require_role(minimum: Role):
    """Dependency that allows only users with at least the given role."""

    def checker(user: User | None = Depends(current_user)) -> User:
        if user is None:
            raise HTTPException(status_code=401, detail="Authentication required")
        if user.role < minimum:
            raise HTTPException(status_code=403, detail="Insufficient role")
        return user

    return checker
