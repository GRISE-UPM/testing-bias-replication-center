"""The profile calls to Amazon Cognito (#42), with a stand-in for the boto3 client."""
import pytest

from app.directory import CognitoDirectory, DirectoryError, Profile


class FakeClient:
    def __init__(self):
        self.calls: list[tuple[str, dict]] = []
        self.attributes = [
            {"Name": "sub", "Value": "abc"},
            {"Name": "email", "Value": "ana@uni.org"},
            {"Name": "given_name", "Value": "Ana"},
            {"Name": "custom:university", "Value": "Universidad A"},
        ]

    def admin_get_user(self, **kw):
        self.calls.append(("get", kw))
        return {"UserAttributes": self.attributes}

    def admin_update_user_attributes(self, **kw):
        self.calls.append(("update", kw))

    def admin_delete_user_attributes(self, **kw):
        self.calls.append(("delete", kw))


@pytest.fixture()
def cognito_directory(monkeypatch):
    client = FakeClient()
    monkeypatch.setattr(CognitoDirectory, "_client", lambda self: (client, "us-east-1_POOL"))
    return CognitoDirectory(), client


def test_the_profile_is_read_from_the_attributes_of_the_user(cognito_directory):
    directory, client = cognito_directory
    assert directory.get_profile("ana@uni.org") == Profile(given_name="Ana", university="Universidad A")
    assert client.calls == [("get", {"UserPoolId": "us-east-1_POOL", "Username": "ana@uni.org"})]


def test_filled_fields_are_updated_and_empty_ones_removed(cognito_directory):
    directory, client = cognito_directory
    directory.set_profile("ana@uni.org", Profile(given_name="Ana", position="Lecturer"))
    update = dict(client.calls)["update"]
    assert update["UserAttributes"] == [
        {"Name": "given_name", "Value": "Ana"},
        {"Name": "custom:position", "Value": "Lecturer"},
    ]
    assert dict(client.calls)["delete"]["UserAttributeNames"] == ["family_name", "custom:university"]


def test_nothing_is_removed_when_all_fields_are_filled(cognito_directory):
    directory, client = cognito_directory
    directory.set_profile("ana@uni.org", Profile("A", "B", "C", "D"))
    assert [c[0] for c in client.calls] == ["update"]


def test_an_error_of_cognito_becomes_a_directory_error(monkeypatch):
    class Broken:
        def admin_get_user(self, **kw):
            raise RuntimeError("AccessDenied")

    monkeypatch.setattr(CognitoDirectory, "_client", lambda self: (Broken(), "pool"))
    with pytest.raises(DirectoryError):
        CognitoDirectory().get_profile("ana@uni.org")


def test_without_configuration_the_directory_reports_it(monkeypatch):
    monkeypatch.setattr("app.directory.cognito.settings", lambda: None)
    with pytest.raises(DirectoryError):
        CognitoDirectory().get_profile("ana@uni.org")
