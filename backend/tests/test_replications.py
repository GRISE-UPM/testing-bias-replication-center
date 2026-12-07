"""Simplified dashboard (user story #34): the list of replications for logged-in users."""
from fastapi.testclient import TestClient

from app.auth import Role
from app.main import app
from app.models import Replication
from tests.helpers import sign_in


def _add(session, *rows):
    session.add_all(
        Replication(title=f"Title of {r}", responsible=r, institution=i, subjects=n) for r, i, n in rows
    )
    session.commit()


def test_a_visitor_cannot_list_the_replications(session):
    _add(session, ("R1", "A", 10))
    assert TestClient(app).get("/api/replications").status_code == 401


def test_an_interested_researcher_gets_the_list_in_order(session):
    _add(session, ("R1", "A", 10), ("R2", "A", 5), ("R3", "B", 7))
    sign_in(app, role=Role.INTERESTED)
    r = TestClient(app).get("/api/replications")
    assert r.status_code == 200
    assert r.json() == [
        {"responsible": "R1", "institution": "A", "subjects": 10},
        {"responsible": "R2", "institution": "A", "subjects": 5},
        {"responsible": "R3", "institution": "B", "subjects": 7},
    ]


def test_the_list_has_only_responsible_institution_and_subjects(session):
    _add(session, ("R1", "A", 10))
    sign_in(app, role=Role.INTERESTED)
    (row,) = TestClient(app).get("/api/replications").json()
    assert set(row) == {"responsible", "institution", "subjects"}


def test_the_list_is_empty_without_replications(session):
    sign_in(app, role=Role.INTERESTED)
    assert TestClient(app).get("/api/replications").json() == []


def test_participants_and_organizers_can_list_them_too(session):
    _add(session, ("R1", "A", 10))
    for role in (Role.PARTICIPANT, Role.ORGANIZER):
        sign_in(app, role=role)
        assert TestClient(app).get("/api/replications").status_code == 200
