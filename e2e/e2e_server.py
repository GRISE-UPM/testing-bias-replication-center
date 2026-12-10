"""Backend of the end-to-end tests, with a substitute for Amazon Cognito.

The application has no development login. This launcher replaces the dependency that
identifies the user, so that the substitute exists only in the tests.
It accepts the token ``e2e:<email>:<role>`` and listens only on this computer.
It also replaces the user directory, so that approving a request never calls AWS, and the sending of
email: messages are kept in memory and read through ``/e2e/outbox``, and ``/e2e/mail-failure`` makes
the next ones fail (stories #37, #46 and #36), and ``/e2e/deleted`` forgets the deleted accounts. These routes exist only in this launcher.
"""
import os
import sys

import uvicorn
from fastapi import Request

from app import mail
from app.auth import Role, User, current_user
from app.directory import get_directory
from app.main import app


def e2e_user(request: Request) -> User | None:
    scheme, _, token = request.headers.get("Authorization", "").partition(" ")
    parts = token.split(":")
    if scheme != "Bearer" or len(parts) != 3 or parts[0] != "e2e":
        return None
    if parts[1] in deleted:
        return None  # Cognito rejects an account that was deleted
    return User(email=parts[1], role=Role[parts[2].upper()])


ORGANIZERS = ["o1@upm.es", "o2@upm.es"]
deleted: set[str] = set()  # accounts that Cognito no longer knows (story #36)
sent: list[dict] = []
mail_state = {"fail": False}


def fake_send_email(to: str, subject: str, body: str) -> None:
    if mail_state["fail"]:
        raise mail.MailError("SMTP server unavailable (e2e)")
    sent.append({"to": to, "subject": subject, "body": body})


class FakeDirectory:
    """Stands in for the groups of Cognito. The roles of the tests come from their tokens, so nothing is stored."""

    def add_participant(self, email: str) -> None:
        pass

    def list_organizers(self) -> list[str]:
        return list(ORGANIZERS)

    def delete_user(self, email: str) -> None:
        deleted.add(email)


if __name__ == "__main__":
    # Refuse to run against a database that was not chosen explicitly.
    if not os.getenv("DATABASE_URL"):
        sys.exit("DATABASE_URL must be set.")
    app.dependency_overrides[current_user] = e2e_user
    app.dependency_overrides[get_directory] = FakeDirectory
    mail.send_email = fake_send_email

    @app.get("/e2e/outbox")
    def outbox():
        return sent

    @app.delete("/e2e/deleted")
    def forget_deleted():
        deleted.clear()
        return {"deleted": 0}

    @app.put("/e2e/mail-failure")
    def mail_failure(fail: bool, clear: bool = True):
        mail_state["fail"] = fail
        if clear:
            sent.clear()
        return {"fail": fail}

    uvicorn.run(app, host="127.0.0.1", port=int(sys.argv[1]))
