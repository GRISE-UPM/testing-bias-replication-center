"""Confirmation email with a drop-out link (user story #36)."""
import re
import time
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import dropout, mail, models
from app.auth import Role
from app.database import Base, get_db
from app.directory import AccountInUse, DirectoryError, get_directory
from app.main import app
from tests.helpers import sign_in


class FakeDirectory:
    def __init__(self):
        self.accounts = {"a@uni.org", "b@uni.org"}
        self.protected: set[str] = set()
        self.fail = False

    def list_organizers(self):
        return []

    def add_participant(self, email):
        pass

    def delete_user(self, email):
        if self.fail:
            raise DirectoryError("down")
        if email in self.protected:
            raise AccountInUse(email)
        self.accounts.discard(email)


@pytest.fixture()
def portal(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    db = sessionmaker(bind=engine)()
    app.dependency_overrides[get_db] = lambda: db
    directory = FakeDirectory()
    app.dependency_overrides[get_directory] = lambda: directory
    monkeypatch.setenv("PUBLIC_URL", "https://portal.example.org")
    monkeypatch.setenv("TOKEN_SECRET", "test-secret")
    mail.outbox.clear()
    directory.db = db
    yield directory
    app.dependency_overrides.clear()
    db.close()


def register(email):
    """The person signs in for the first time: the portal is told that the session started."""
    sign_in(app, email, Role.INTERESTED)
    return TestClient(app).post("/api/account/welcome")


def link_of(message):
    url = re.search(r"https?://\S+/dropout\?\S+", message.body).group(0)
    q = parse_qs(urlparse(url).query)
    return {"email": q["email"][0], "token": q["token"][0]}


def open_link(link):
    return TestClient(app).post("/api/account/dropout", json=link)


def test_ac44_registering_sends_one_email_with_a_dropout_link(portal):
    assert register("a@uni.org").status_code == 202
    assert [m.to for m in mail.outbox] == ["a@uni.org"]
    assert link_of(mail.outbox[0])["email"] == "a@uni.org"


def test_ac44_later_sessions_send_nothing_more(portal):
    register("a@uni.org")
    assert register("a@uni.org").json() == {"status": "already-sent"}
    register("A@uni.org")  # the same account written differently
    assert len(mail.outbox) == 1


def test_ac44_a_failed_message_is_tried_again_at_the_next_session(portal, monkeypatch):
    real = mail.send_email

    def broken(to, subject, body):
        raise mail.MailError("down")

    monkeypatch.setattr(mail, "send_email", broken)
    assert register("a@uni.org").status_code == 202  # the person sees nothing wrong
    monkeypatch.setattr(mail, "send_email", real)
    register("a@uni.org")
    assert [m.to for m in mail.outbox] == ["a@uni.org"]


def test_a_visitor_cannot_trigger_the_welcome(portal):
    app.dependency_overrides.pop(__import__("app.auth", fromlist=["current_user"]).current_user, None)
    assert TestClient(app).post("/api/account/welcome").status_code == 401


def test_ac45_the_link_deletes_the_account_and_leaves_no_trace(portal):
    register("a@uni.org")
    portal.db.add(models.ParticipationRequest(email="a@uni.org", message="hi"))
    portal.db.add(models.ParticipationRequest(email="b@uni.org", message="other"))
    portal.db.commit()

    assert open_link(link_of(mail.outbox[0])).status_code == 204

    assert "a@uni.org" not in portal.accounts and "b@uni.org" in portal.accounts
    left = portal.db.scalars(select(models.ParticipationRequest.email)).all()
    assert left == ["b@uni.org"]
    assert portal.db.scalars(select(models.WelcomedAccount.email)).all() == []


def test_ac45_after_dropping_out_the_person_is_welcomed_again_when_they_register(portal):
    register("a@uni.org")
    open_link(link_of(mail.outbox[0]))
    register("a@uni.org")
    assert len(mail.outbox) == 2


def test_ac46_a_modified_token_deletes_nothing(portal):
    register("a@uni.org")
    link = link_of(mail.outbox[0])
    bad = {**link, "token": link["token"][:-2] + ("AA" if not link["token"].endswith("AA") else "BB")}
    assert open_link(bad).status_code == 400
    assert "a@uni.org" in portal.accounts


def test_ac46_an_expired_token_deletes_nothing(portal):
    old = dropout.make_token("a@uni.org", now=time.time() - 31 * 86400)
    assert open_link({"email": "a@uni.org", "token": old}).status_code == 400
    assert "a@uni.org" in portal.accounts


def test_ac46_the_token_of_another_account_deletes_nothing(portal):
    register("a@uni.org")
    register("b@uni.org")
    link_a, link_b = (link_of(m) for m in mail.outbox)
    assert open_link({"email": link_a["email"], "token": link_b["token"]}).status_code == 400
    assert open_link({"email": link_b["email"], "token": link_a["token"]}).status_code == 400
    assert portal.accounts == {"a@uni.org", "b@uni.org"}


def test_a_token_signed_with_another_secret_deletes_nothing(portal, monkeypatch):
    monkeypatch.setenv("TOKEN_SECRET", "someone-else")
    forged = dropout.make_token("a@uni.org")
    monkeypatch.setenv("TOKEN_SECRET", "test-secret")
    assert open_link({"email": "a@uni.org", "token": forged}).status_code == 400
    assert open_link({"email": "a@uni.org", "token": "garbage"}).status_code == 400
    assert open_link({"email": "a@uni.org", "token": ""}).status_code == 400


def test_an_account_of_a_group_cannot_be_deleted_by_a_link(portal):
    register("a@uni.org")
    portal.protected.add("a@uni.org")
    assert open_link(link_of(mail.outbox[0])).status_code == 409
    assert "a@uni.org" in portal.accounts


def test_a_directory_failure_keeps_the_portal_data_so_the_link_can_be_tried_again(portal):
    register("a@uni.org")
    link = link_of(mail.outbox[0])
    portal.fail = True
    assert open_link(link).status_code == 502
    assert portal.db.scalars(select(models.WelcomedAccount.email)).all() == ["a@uni.org"]
    portal.fail = False
    assert open_link(link).status_code == 204


def test_the_link_is_idempotent(portal):
    register("a@uni.org")
    link = link_of(mail.outbox[0])
    assert open_link(link).status_code == 204
    assert open_link(link).status_code == 204
