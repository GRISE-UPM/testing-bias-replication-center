"""The profile of a registered researcher (user story #42). The directory of Cognito is replaced by a fake."""
import pytest
from fastapi.testclient import TestClient

from app.auth import Role
from app.directory import DirectoryError, Profile, get_directory
from app.main import app
from tests.helpers import sign_in


class FakeDirectory:
    """Keeps the profiles in memory, as Cognito keeps them as attributes of the user."""

    def __init__(self, fail: bool = False):
        self.profiles: dict[str, Profile] = {}
        self.fail = fail

    def add_participant(self, email: str) -> None:
        pass

    def get_profile(self, email: str) -> Profile:
        if self.fail:
            raise DirectoryError("down")
        return self.profiles.get(email, Profile())

    def set_profile(self, email: str, profile: Profile) -> None:
        if self.fail:
            raise DirectoryError("down")
        self.profiles[email] = profile


@pytest.fixture()
def directory():
    d = FakeDirectory()
    app.dependency_overrides[get_directory] = lambda: d
    yield d
    app.dependency_overrides.clear()


def _as(role=Role.INTERESTED, email="ana@uni.org"):
    sign_in(app, email, role)
    return TestClient(app)


DATA = {"given_name": "Ana", "family_name": "Pérez", "position": "Lecturer", "university": "Universidad A"}


def test_a_visitor_has_no_profile(directory):
    assert TestClient(app).get("/api/profile").status_code == 401
    assert TestClient(app).put("/api/profile", json=DATA).status_code == 401


@pytest.mark.parametrize("role", [Role.INTERESTED, Role.PARTICIPANT, Role.ORGANIZER])
def test_every_registered_researcher_can_open_their_profile(directory, role):
    r = _as(role).get("/api/profile")
    assert r.status_code == 200
    assert r.json() == {"email": "ana@uni.org", "given_name": "", "family_name": "", "position": "", "university": ""}


def test_saved_data_are_shown_again(directory):
    client = _as()
    r = client.put("/api/profile", json=DATA)
    assert r.status_code == 200
    assert client.get("/api/profile").json() == {"email": "ana@uni.org", **DATA}


def test_a_researcher_only_changes_their_own_profile(directory):
    _as(email="ana@uni.org").put("/api/profile", json=DATA)
    other = _as(email="luis@uni.org")
    assert other.get("/api/profile").json()["given_name"] == ""
    other.put("/api/profile", json={"given_name": "Luis"})
    assert directory.profiles["ana@uni.org"].given_name == "Ana"


def test_the_email_cannot_be_changed(directory):
    client = _as()
    client.put("/api/profile", json={**DATA, "email": "other@uni.org"})
    assert client.get("/api/profile").json()["email"] == "ana@uni.org"
    assert "other@uni.org" not in directory.profiles


def test_all_fields_are_optional_and_leaving_one_empty_clears_it(directory):
    client = _as()
    client.put("/api/profile", json=DATA)
    assert client.put("/api/profile", json={"given_name": "Ana"}).status_code == 200
    assert directory.profiles["ana@uni.org"] == Profile(given_name="Ana")


def test_spaces_around_the_values_are_removed(directory):
    _as().put("/api/profile", json={"given_name": "  Ana  "})
    assert directory.profiles["ana@uni.org"].given_name == "Ana"


@pytest.mark.parametrize("field", ["given_name", "family_name", "position", "university"])
def test_more_than_100_characters_are_refused_and_the_previous_data_kept(directory, field):
    client = _as()
    client.put("/api/profile", json=DATA)
    assert client.put("/api/profile", json={**DATA, field: "x" * 101}).status_code == 422
    assert directory.profiles["ana@uni.org"] == Profile(**DATA)
    assert client.put("/api/profile", json={**DATA, field: "x" * 100}).status_code == 200


def test_a_directory_failure_is_reported_and_nothing_is_lost(directory):
    client = _as()
    client.put("/api/profile", json=DATA)
    directory.fail = True
    assert client.put("/api/profile", json={"given_name": "Other"}).status_code == 502
    assert client.get("/api/profile").status_code == 502
    directory.fail = False
    assert client.get("/api/profile").json()["given_name"] == "Ana"
