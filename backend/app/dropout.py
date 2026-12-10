"""Confirmation email with a drop-out link (#36).

Cognito does not tell the portal that someone has registered. The portal learns it the first time the person
signs in: the frontend calls ``/api/account/welcome`` once the session starts, and the first call of each account
sends the confirmation. A message that could not be sent is tried again at the next sign-in.

The link carries the email of the account and a signed token that holds the same email and an expiry. Opening it
needs no login, so the token is the only proof: it is signed with ``TOKEN_SECRET`` (HMAC-SHA256), and it works only
for the account it was issued for. A modified, expired or foreign token deletes nothing. Dropping out deletes the
account in Cognito and every row of the portal about it.
"""
import base64
import hashlib
import hmac
import json
import logging
import os
import secrets
import time
from urllib.parse import quote

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import delete
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from . import mail, models
from .auth import Role, User, require_role
from .database import get_db
from .directory import AccountInUse, Directory, DirectoryError, get_directory

log = logging.getLogger("dropout")
router = APIRouter(prefix="/api/account", tags=["account"])

TOKEN_DAYS = 30
_ephemeral_secret = secrets.token_bytes(32)


def _secret() -> bytes:
    """``TOKEN_SECRET`` signs the links. Without it a secret that lasts only this process is used, so links
    sent before a restart stop working: fine for development, not for a deployment."""
    configured = os.getenv("TOKEN_SECRET")
    if configured:
        return configured.encode()
    log.warning("TOKEN_SECRET is not set; drop-out links will not survive a restart")
    return _ephemeral_secret


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def make_token(email: str, now: float | None = None) -> str:
    payload = _b64(json.dumps({"e": email.lower(), "x": int((now or time.time()) + TOKEN_DAYS * 86400)}).encode())
    return f"{payload}.{_b64(hmac.new(_secret(), payload.encode(), hashlib.sha256).digest())}"


def verify_token(token: str, email: str, now: float | None = None) -> bool:
    """True only if the token was signed by the portal, has not expired and was issued for ``email``."""
    try:
        payload, _, signature = token.partition(".")
        expected = _b64(hmac.new(_secret(), payload.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(signature, expected):
            return False
        data = json.loads(_unb64(payload))
        return data["e"] == email.strip().lower() and data["x"] > (now or time.time())
    except (ValueError, KeyError, TypeError):
        return False


def dropout_link(email: str) -> str:
    return f"{mail.public_url()}/dropout?email={quote(email.lower())}&token={quote(make_token(email))}"


def send_welcome(email: str, sessions: sessionmaker) -> None:
    """Sends the confirmation. If it fails, the claim on the account is released so the next sign-in retries."""
    body = (
        "Thank you for registering in the Replication Center.\n\n"
        "Your account is ready. To ask to join the project, open the participation page of the portal.\n\n"
        "If you registered by mistake or you changed your mind, this link deletes your account and every trace of\n"
        f"it in the portal (it works for {TOKEN_DAYS} days and needs no login):\n"
        f"{dropout_link(email)}\n"
    )
    try:
        mail.send_email(email, "Replication Center: you are registered", body)
    except mail.MailError:
        log.warning("The confirmation of the registration could not be sent to %s", email)
        with sessions() as db:
            db.execute(delete(models.WelcomedAccount).where(models.WelcomedAccount.email == email))
            db.commit()


@router.post("/welcome", status_code=202)
def welcome(
    background: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(require_role(Role.INTERESTED)),
):
    """Called by the portal when a session starts. Only the first call of an account sends the email."""
    email = user.email.lower()
    db.add(models.WelcomedAccount(email=email))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return {"status": "already-sent"}
    # The task opens its own session on the same database: the one of the request is closed by then.
    background.add_task(send_welcome, email, sessionmaker(bind=db.get_bind()))
    return {"status": "sent"}


class DropoutIn(BaseModel):
    email: str
    token: str


@router.post("/dropout", status_code=204)
def dropout(body: DropoutIn, db: Session = Depends(get_db), directory: Directory = Depends(get_directory)):
    """Deletes the account of the link. It needs no login: the signed token is the proof."""
    email = body.email.strip().lower()
    if not verify_token(body.token, email):
        raise HTTPException(400, "This link is not valid or has expired")
    try:
        directory.delete_user(email)
    except AccountInUse:
        raise HTTPException(409, "This account takes part in the project; ask an organizer to remove it") from None
    except DirectoryError:
        raise HTTPException(502, "The account could not be deleted; try the link again later") from None
    db.execute(delete(models.ParticipationRequest).where(models.ParticipationRequest.email == email))
    db.execute(delete(models.WelcomedAccount).where(models.WelcomedAccount.email == email))
    db.commit()
