"""Outgoing email (decision D7): ordinary email through the SMTP server of the institution.

The account is the one of a person of the project (for example an organizer). Its data are read from the
environment (``SMTP_SERVER``, ``SMTP_PORT``, ``SMTP_USER`` and ``SMTP_PASSWORD``) or, in AWS, from the Secrets
Manager secret named by ``SMTP_SECRET_ID``, a JSON object with ``server``, ``port``, ``user`` and ``password``.
The sender of the messages is the address of that account.

Without that configuration messages are only logged and kept in ``outbox``, so that behaviour can be developed
and tested without sending anything. ``send_email`` raises ``MailError`` when a message cannot be sent; the
stories that use it decide what that means for their user (#37, #36, #46 and #48 reuse it).
"""
import json
import logging
import os
import smtplib
import ssl
from dataclasses import dataclass
from email.message import EmailMessage
from functools import lru_cache

log = logging.getLogger("mail")


class MailError(Exception):
    """The message could not be sent."""


@dataclass(frozen=True)
class Message:
    to: str
    subject: str
    body: str


@dataclass(frozen=True)
class SmtpSettings:
    server: str
    port: int
    user: str
    password: str


# Messages of the development stub. Only the stub fills it, and only the last ones are kept.
outbox: list[Message] = []
_OUTBOX_LIMIT = 200


@lru_cache(maxsize=1)
def smtp_settings() -> SmtpSettings | None:
    """The account that sends the email, or None if there is none (development stub)."""
    secret_id = os.getenv("SMTP_SECRET_ID")
    if secret_id:
        try:
            import boto3  # only needed here

            region = os.getenv("AWS_REGION") or os.getenv("COGNITO_REGION") or None
            raw = boto3.client("secretsmanager", region_name=region).get_secret_value(SecretId=secret_id)["SecretString"]
            data = json.loads(raw)
            return SmtpSettings(data["server"], int(data.get("port", 587)), data["user"], data["password"])
        except Exception as e:  # network, permissions, malformed secret...
            raise MailError(f"The SMTP secret could not be read: {e}") from e
    server = os.getenv("SMTP_SERVER")
    if server and os.getenv("SMTP_USER") and os.getenv("SMTP_PASSWORD"):
        return SmtpSettings(server, int(os.getenv("SMTP_PORT", "587")), os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
    return None


def public_url() -> str:
    """The address of the portal, for the links of the messages."""
    return os.getenv("PUBLIC_URL", "http://localhost:4200").rstrip("/")


def send_email(to: str, subject: str, body: str) -> None:
    settings = smtp_settings()
    if settings is None:
        outbox.append(Message(to, subject, body))
        del outbox[:-_OUTBOX_LIMIT]
        log.info("EMAIL (not sent, SMTP is not configured) to=%s subject=%s", to, subject)
        return
    msg = EmailMessage()
    msg["From"], msg["To"], msg["Subject"] = settings.user, to, subject
    msg.set_content(body)
    try:
        # Port 587 with STARTTLS and authentication: port 25 is not valid at the institution (D7).
        with smtplib.SMTP(settings.server, settings.port, timeout=15) as smtp:
            smtp.starttls(context=ssl.create_default_context())
            smtp.login(settings.user, settings.password)
            smtp.send_message(msg)
    except (smtplib.SMTPException, OSError) as e:
        raise MailError(f"The message to {to} could not be sent: {e}") from e
