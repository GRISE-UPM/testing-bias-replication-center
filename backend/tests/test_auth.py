import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from app.auth import Role, User, require_role
from app.main import app as main_app
from tests.helpers import sign_in, whoami_app


@pytest.fixture(autouse=True)
def clean_overrides():
    yield
    main_app.dependency_overrides.clear()


@pytest.mark.parametrize("mode", [None, "dev", "cognito"])
def test_a_user_cannot_be_declared_in_a_header(monkeypatch, mode):
    if mode is None:
        monkeypatch.delenv("AUTH_MODE", raising=False)
    else:
        monkeypatch.setenv("AUTH_MODE", mode)
    r = TestClient(whoami_app()).get("/whoami", headers={"X-Dev-User": "a@b.org:organizer"})
    assert r.status_code == 401


def _app_with(minimum, role=None):
    app = FastAPI()

    @app.get("/x")
    def x(user: User = Depends(require_role(minimum))):
        return {"ok": True}

    if role is not None:
        sign_in(app, role=role)
    return TestClient(app)


@pytest.mark.parametrize(
    "have,need,status",
    [
        (Role.INTERESTED, Role.INTERESTED, 200),
        (Role.PARTICIPANT, Role.INTERESTED, 200),
        (Role.ORGANIZER, Role.PARTICIPANT, 200),
        (Role.INTERESTED, Role.PARTICIPANT, 403),
        (Role.PARTICIPANT, Role.ORGANIZER, 403),
    ],
)
def test_role_hierarchy(have, need, status):
    assert _app_with(need, have).get("/x").status_code == status


def test_visitor_gets_401_on_protected_route():
    assert _app_with(Role.INTERESTED).get("/x").status_code == 401
