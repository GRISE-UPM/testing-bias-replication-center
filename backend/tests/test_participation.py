"""Validation of participation requests (user story #4). The directory of Cognito is replaced by a fake."""
import pytest
from fastapi.testclient import TestClient

from app.auth import Role
from app.directory import DirectoryError, get_directory
from app.main import app
from app.models import ParticipationRequest
from tests.helpers import sign_in


class FakeDirectory:
    def __init__(self, fail: bool = False):
        self.participants: list[str] = []
        self.fail = fail

    def list_organizers(self) -> list[str]:
        return []

    def delete_user(self, email: str) -> None:
        pass

    def add_participant(self, email: str) -> None:
        if self.fail:
            raise DirectoryError("down")
        self.participants.append(email)


@pytest.fixture()
def directory():
    d = FakeDirectory()
    app.dependency_overrides[get_directory] = lambda: d
    return d


def _request(session, email="ana@uni.org", message="hi", status="pending"):
    r = ParticipationRequest(email=email, message=message, status=status)
    session.add(r)
    session.commit()
    return r.id


def _as(role, email="oscar@upm.es"):
    sign_in(app, email, role)
    return TestClient(app)


def test_an_interested_researcher_can_ask_to_join(session):
    r = _as(Role.INTERESTED, "ana@uni.org").post("/api/participation-requests", json={"message": "hi"})
    assert r.status_code == 201
    assert (r.json()["email"], r.json()["message"], r.json()["status"]) == ("ana@uni.org", "hi", "pending")
    rows = _as(Role.ORGANIZER).get("/api/participation-requests?status=pending").json()
    assert [(x["email"], x["message"]) for x in rows] == [("ana@uni.org", "hi")]


def test_the_message_is_optional_and_limited(session):
    ana = _as(Role.INTERESTED, "ana@uni.org")
    assert ana.post("/api/participation-requests", json={}).status_code == 201
    bea = _as(Role.INTERESTED, "bea@uni.org")
    assert bea.post("/api/participation-requests", json={"message": "x" * 2001}).status_code == 422


def test_a_visitor_cannot_ask_to_join(session):
    assert TestClient(app).post("/api/participation-requests", json={}).status_code == 401


def test_a_researcher_cannot_have_two_open_requests(session):
    ana = _as(Role.INTERESTED, "ana@uni.org")
    assert ana.post("/api/participation-requests", json={}).status_code == 201
    assert ana.post("/api/participation-requests", json={}).status_code == 409


def test_an_approved_request_blocks_a_new_one_until_the_role_changes(session):
    _request(session, "ana@uni.org", status="approved")
    assert _as(Role.INTERESTED, "ana@uni.org").post("/api/participation-requests", json={}).status_code == 409


def test_a_rejected_researcher_can_ask_again(session):
    _request(session, "ana@uni.org", status="rejected")
    ana = _as(Role.INTERESTED, "ana@uni.org")
    assert ana.post("/api/participation-requests", json={}).status_code == 201
    assert [r["status"] for r in ana.get("/api/participation-requests/mine").json()] == ["pending", "rejected"]


def test_participants_and_organizers_do_not_ask(session):
    for role in (Role.PARTICIPANT, Role.ORGANIZER):
        assert _as(role).post("/api/participation-requests", json={}).status_code == 409


def test_only_organizers_list_the_requests(session):
    _request(session)
    assert TestClient(app).get("/api/participation-requests").status_code == 401
    assert _as(Role.INTERESTED).get("/api/participation-requests").status_code == 403
    assert _as(Role.PARTICIPANT).get("/api/participation-requests").status_code == 403
    rows = _as(Role.ORGANIZER).get("/api/participation-requests").json()
    assert [(r["email"], r["message"]) for r in rows] == [("ana@uni.org", "hi")]


def test_the_list_can_be_limited_to_pending_requests(session):
    _request(session, "ana@uni.org")
    _request(session, "bea@uni.org", status="approved")
    rows = _as(Role.ORGANIZER).get("/api/participation-requests?status=pending").json()
    assert [r["email"] for r in rows] == ["ana@uni.org"]


def test_a_researcher_sees_only_their_own_requests(session):
    _request(session, "ana@uni.org")
    _request(session, "bea@uni.org")
    rows = _as(Role.INTERESTED, "ana@uni.org").get("/api/participation-requests/mine").json()
    assert [r["email"] for r in rows] == ["ana@uni.org"]


def test_approving_makes_the_researcher_a_participant(session, directory):
    rid = _request(session)
    r = _as(Role.ORGANIZER).post(f"/api/participation-requests/{rid}/decision", json={"approve": True})
    assert r.status_code == 200
    assert r.json()["status"] == "approved" and r.json()["decided_by"] == "oscar@upm.es"
    assert directory.participants == ["ana@uni.org"]


def test_rejecting_does_not_change_the_role(session, directory):
    rid = _request(session)
    r = _as(Role.ORGANIZER).post(f"/api/participation-requests/{rid}/decision", json={"approve": False})
    assert r.json()["status"] == "rejected"
    assert directory.participants == []


def test_the_request_stays_pending_when_the_role_cannot_be_assigned(session):
    app.dependency_overrides[get_directory] = lambda: FakeDirectory(fail=True)
    rid = _request(session)
    r = _as(Role.ORGANIZER).post(f"/api/participation-requests/{rid}/decision", json={"approve": True})
    assert r.status_code == 502
    assert _as(Role.ORGANIZER).get("/api/participation-requests?status=pending").json()[0]["id"] == rid


def test_only_organizers_decide(session, directory):
    rid = _request(session)
    assert TestClient(app).post(f"/api/participation-requests/{rid}/decision", json={"approve": True}).status_code == 401
    for role in (Role.INTERESTED, Role.PARTICIPANT):
        r = _as(role).post(f"/api/participation-requests/{rid}/decision", json={"approve": True})
        assert r.status_code == 403
    assert directory.participants == []


def test_a_decision_is_final(session, directory):
    rid = _request(session)
    organizer = _as(Role.ORGANIZER)
    organizer.post(f"/api/participation-requests/{rid}/decision", json={"approve": True})
    assert organizer.post(f"/api/participation-requests/{rid}/decision", json={"approve": False}).status_code == 409
    assert organizer.post("/api/participation-requests/999/decision", json={"approve": True}).status_code == 404
