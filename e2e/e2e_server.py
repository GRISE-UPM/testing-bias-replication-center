"""Backend of the end-to-end tests, with a substitute for Amazon Cognito.

The application has no development login. This launcher replaces the dependency that
identifies the user, so that the substitute exists only in the tests.
It accepts the token ``e2e:<email>:<role>`` and listens only on this computer.
It also replaces the user directory, so that approving a request never calls AWS.
"""
import os
import sys

import uvicorn
from fastapi import Request

from app.auth import Role, User, current_user
from app.directory import Profile, get_directory
from app.main import app


def e2e_user(request: Request) -> User | None:
    scheme, _, token = request.headers.get("Authorization", "").partition(" ")
    parts = token.split(":")
    if scheme != "Bearer" or len(parts) != 3 or parts[0] != "e2e":
        return None
    return User(email=parts[1], role=Role[parts[2].upper()])


# The profiles are kept in memory, as Cognito keeps them as attributes of the user. They are lost when the server stops.
PROFILES: dict[str, Profile] = {}


class FakeDirectory:
    """Stands in for the groups and attributes of Cognito. The roles of the tests come from their tokens."""

    def add_participant(self, email: str) -> None:
        pass

    def get_profile(self, email: str) -> Profile:
        return PROFILES.get(email, Profile())

    def set_profile(self, email: str, profile: Profile) -> None:
        PROFILES[email] = profile


if __name__ == "__main__":
    # Refuse to run against a database that was not chosen explicitly.
    if not os.getenv("DATABASE_URL"):
        sys.exit("DATABASE_URL must be set.")
    app.dependency_overrides[current_user] = e2e_user
    app.dependency_overrides[get_directory] = FakeDirectory
    uvicorn.run(app, host="127.0.0.1", port=int(sys.argv[1]))
