"""Email to the organizers when a researcher asks to join (user story #37) and the SMTP delivery (decision D7)."""
import smtplib

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import mail
from app.auth import Role
from app.database import Base, get_db
from app.directory import DirectoryError, get_directory
from app.main import app
from tests.helpers import sign_in


class FakeDirectory:
    def __init__(self, organizers=("o1@upm.es", "o2@upm.es"), fail=False):
        self.organizers, self.fail = list(organizers), fail

    def list_organizers(self):
        if self.fail:
            raise DirectoryError("down")
        return self.organizers

    def add_participant(self, email):
        pass


@pytest.fixture()
def portal(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    db = sessionmaker(bind=engine)()
    app.dependency_overrides[get_db] = lambda: db
    directory = FakeDirectory()
    app.dependency_overrides[get_directory] = lambda: directory
    monkeypatch.setenv("PUBLIC_URL", "https://portal.example.org/")
    mail.outbox.clear()
    yield directory
    app.dependency_overrides.clear()
    db.close()


def to_organizers():
    """The messages that went to organizers (the researcher gets their own, see #46)."""
    return [m for m in mail.outbox if m.to != "r@uni.org"]


def ask(message="Please let me join", email="r@uni.org"):
    sign_in(app, email, Role.INTERESTED)
    return TestClient(app).post("/api/participation-requests", json={"message": message})


def test_ac37_every_organizer_receives_one_email(portal):
    assert ask().status_code == 201
    assert sorted(m.to for m in to_organizers()) == ["o1@upm.es", "o2@upm.es"]


def test_ac37_an_organizer_listed_twice_receives_one_email(portal):
    portal.organizers = ["o1@upm.es", "O1@upm.es", "o2@upm.es"]
    ask()
    assert len(to_organizers()) == 2


def test_ac38_the_email_shows_the_researcher_and_links_to_the_pending_requests(portal):
    ask(message="I teach software testing")
    body = to_organizers()[0].body
    assert "r@uni.org" in body
    assert "I teach software testing" in body
    assert "https://portal.example.org/requests" in body
    assert "//requests" not in body  # a trailing slash in the address does not double up


def test_the_message_of_the_researcher_is_optional_in_the_email(portal):
    ask(message="")
    assert "Message:" not in to_organizers()[0].body


def test_ac39_a_failed_email_does_not_lose_the_request(portal, monkeypatch):
    def broken(to, subject, body):
        raise mail.MailError("smtp down")

    monkeypatch.setattr(mail, "send_email", broken)
    r = ask()
    assert r.status_code == 201 and r.json()["status"] == "pending"
    sign_in(app, "o1@upm.es", Role.ORGANIZER)
    pending = TestClient(app).get("/api/participation-requests?status=pending").json()
    assert [p["email"] for p in pending] == ["r@uni.org"]


def test_ac39_one_failing_organizer_does_not_stop_the_others(portal, monkeypatch):
    sent = []

    def flaky(to, subject, body):
        if to == "o1@upm.es":
            raise mail.MailError("rejected")
        sent.append(to)

    monkeypatch.setattr(mail, "send_email", flaky)
    assert ask().status_code == 201
    assert [t for t in sent if t != "r@uni.org"] == ["o2@upm.es"]


def test_ac39_without_a_list_of_organizers_the_request_is_still_registered(portal):
    portal.fail = True
    r = ask()
    assert r.status_code == 201 and r.json()["status"] == "pending"
    assert to_organizers() == []


# --- SMTP delivery (D7) ---------------------------------------------------------------------------------


class FakeSmtp:
    instances: list["FakeSmtp"] = []
    fail_on_login = False

    def __init__(self, server, port, timeout=None):
        self.server, self.port, self.calls, self.message = server, port, [], None
        FakeSmtp.instances.append(self)

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def starttls(self, context=None):
        self.calls.append("starttls")

    def login(self, user, password):
        if FakeSmtp.fail_on_login:
            raise smtplib.SMTPAuthenticationError(535, b"bad credentials")
        self.calls.append(("login", user, password))

    def send_message(self, msg):
        self.calls.append("send")
        self.message = msg


@pytest.fixture()
def smtp(monkeypatch):
    FakeSmtp.instances, FakeSmtp.fail_on_login = [], False
    monkeypatch.setattr(smtplib, "SMTP", FakeSmtp)
    for name in ("SMTP_SECRET_ID", "SMTP_SERVER", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD"):
        monkeypatch.delenv(name, raising=False)
    mail.smtp_settings.cache_clear()
    yield monkeypatch
    mail.smtp_settings.cache_clear()


def test_without_configuration_messages_stay_in_the_outbox(smtp):
    mail.outbox.clear()
    mail.send_email("a@x.org", "S", "B")
    assert [(m.to, m.subject) for m in mail.outbox] == [("a@x.org", "S")]
    assert FakeSmtp.instances == []


def test_the_message_goes_through_starttls_with_the_account_as_sender(smtp):
    smtp.setenv("SMTP_SERVER", "smtp.upm.es")
    smtp.setenv("SMTP_USER", "name.surname@upm.es")
    smtp.setenv("SMTP_PASSWORD", "secret")
    mail.send_email("o1@upm.es", "Subject", "Body")
    (s,) = FakeSmtp.instances
    assert (s.server, s.port) == ("smtp.upm.es", 587)  # port 25 is not valid at the institution
    assert s.calls == ["starttls", ("login", "name.surname@upm.es", "secret"), "send"]
    assert (s.message["From"], s.message["To"], s.message["Subject"]) == ("name.surname@upm.es", "o1@upm.es", "Subject")
    assert s.message.get_content().strip() == "Body"
    assert mail.outbox == [] or all(m.to != "o1@upm.es" for m in mail.outbox)


def test_the_account_can_come_from_a_secret_of_secrets_manager(smtp):
    import boto3

    class Secrets:
        def get_secret_value(self, SecretId):
            assert SecretId == "portal/smtp"
            return {"SecretString": '{"server": "smtp.upm.es", "port": 2525, "user": "a@upm.es", "password": "pw"}'}

    smtp.setenv("SMTP_SECRET_ID", "portal/smtp")
    smtp.setattr(boto3, "client", lambda name, **kw: Secrets())
    mail.send_email("o1@upm.es", "S", "B")
    assert (FakeSmtp.instances[0].server, FakeSmtp.instances[0].port) == ("smtp.upm.es", 2525)


def test_an_unreadable_secret_is_a_mail_error(smtp):
    import boto3

    class Broken:
        def get_secret_value(self, SecretId):
            raise RuntimeError("AccessDenied")

    smtp.setenv("SMTP_SECRET_ID", "portal/smtp")
    smtp.setattr(boto3, "client", lambda name, **kw: Broken())
    with pytest.raises(mail.MailError):
        mail.send_email("o1@upm.es", "S", "B")


def test_a_refused_login_is_a_mail_error(smtp):
    smtp.setenv("SMTP_SERVER", "smtp.upm.es")
    smtp.setenv("SMTP_USER", "a@upm.es")
    smtp.setenv("SMTP_PASSWORD", "wrong")
    FakeSmtp.fail_on_login = True
    with pytest.raises(mail.MailError):
        mail.send_email("o1@upm.es", "S", "B")


def test_an_unreachable_server_is_a_mail_error(smtp):
    def unreachable(*a, **kw):
        raise OSError("timed out")

    smtp.setenv("SMTP_SERVER", "smtp.upm.es")
    smtp.setenv("SMTP_USER", "a@upm.es")
    smtp.setenv("SMTP_PASSWORD", "pw")
    smtp.setattr(smtplib, "SMTP", unreachable)
    with pytest.raises(mail.MailError):
        mail.send_email("o1@upm.es", "S", "B")


def test_the_stub_keeps_only_the_last_messages(smtp):
    mail.outbox.clear()
    for i in range(250):
        mail.send_email("a@x.org", str(i), "B")
    assert len(to_organizers()) == 200 and mail.outbox[-1].subject == "249"
    mail.outbox.clear()


# --- Confirmation to the researcher (#46) ----------------------------------------------------------------


def test_ac40_the_researcher_receives_one_confirmation_at_their_email(portal):
    assert ask(email="r@uni.org").status_code == 201
    mine = [m for m in mail.outbox if m.to == "r@uni.org"]
    assert len(mine) == 1
    assert "received" in mine[0].body
    assert "https://portal.example.org/join" in mine[0].body


def test_ac40_a_refused_request_sends_no_confirmation(portal):
    assert ask().status_code == 201
    mail.outbox.clear()
    assert ask().status_code == 409  # already pending
    assert mail.outbox == []


def test_ac41_a_failed_confirmation_does_not_lose_the_request(portal, monkeypatch):
    def only_organizers(to, subject, body):
        if to == "r@uni.org":
            raise mail.MailError("rejected")

    monkeypatch.setattr(mail, "send_email", only_organizers)
    r = ask()
    assert r.status_code == 201 and r.json()["status"] == "pending"
    sign_in(app, "o1@upm.es", Role.ORGANIZER)
    pending = TestClient(app).get("/api/participation-requests?status=pending").json()
    assert [p["email"] for p in pending] == ["r@uni.org"]
