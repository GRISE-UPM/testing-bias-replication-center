"""The user directory (Amazon Cognito): where the groups and the profile of the users are changed.

Roles come from the Cognito groups (decision D6). Approving a participation request (#4) adds the
user to the group ``participant``; the portal reads it from the tokens the next time they are renewed.
The profile (#42) is kept only as attributes of the user in Cognito; the portal stores no copy.
Routes receive the directory through ``get_directory`` so that tests can replace it.
"""
from dataclasses import dataclass
from typing import Protocol

from . import cognito


class DirectoryError(Exception):
    """The directory could not be changed."""


@dataclass(frozen=True)
class Profile:
    """Personal data of a researcher. An empty string means that the data are not filled in."""

    given_name: str = ""
    family_name: str = ""
    position: str = ""
    university: str = ""


# Profile field -> attribute of the user in Cognito (the custom ones are created by cognito.sh).
PROFILE_ATTRIBUTES = {
    "given_name": "given_name",
    "family_name": "family_name",
    "position": "custom:position",
    "university": "custom:university",
}


class Directory(Protocol):
    def add_participant(self, email: str) -> None: ...
    def get_profile(self, email: str) -> Profile: ...
    def set_profile(self, email: str, profile: Profile) -> None: ...


class CognitoDirectory:
    """Changes the groups with the API of Amazon Cognito (needs AWS credentials with permission on the User Pool)."""

    def add_participant(self, email: str) -> None:
        cfg = cognito.settings()
        if cfg is None:
            raise DirectoryError("Cognito is not configured")
        try:
            import boto3  # only needed here

            boto3.client("cognito-idp", region_name=cfg.region).admin_add_user_to_group(
                UserPoolId=cfg.user_pool_id, Username=email, GroupName="participant"
            )
        except Exception as e:  # network, permissions, unknown user...
            raise DirectoryError(str(e)) from e


    def _client(self):
        cfg = cognito.settings()
        if cfg is None:
            raise DirectoryError("Cognito is not configured")
        import boto3  # only needed here

        return boto3.client("cognito-idp", region_name=cfg.region), cfg.user_pool_id

    def get_profile(self, email: str) -> Profile:
        try:
            client, pool = self._client()
            user = client.admin_get_user(UserPoolId=pool, Username=email)
        except DirectoryError:
            raise
        except Exception as e:
            raise DirectoryError(str(e)) from e
        attributes = {a["Name"]: a["Value"] for a in user.get("UserAttributes", [])}
        return Profile(**{field: attributes.get(name, "") for field, name in PROFILE_ATTRIBUTES.items()})

    def set_profile(self, email: str, profile: Profile) -> None:
        """Saves the filled-in fields and removes the ones left empty (Cognito does not keep empty values)."""
        values = {name: getattr(profile, field) for field, name in PROFILE_ATTRIBUTES.items()}
        try:
            client, pool = self._client()
            filled = [{"Name": n, "Value": v} for n, v in values.items() if v]
            if filled:
                client.admin_update_user_attributes(UserPoolId=pool, Username=email, UserAttributes=filled)
            empty = [n for n, v in values.items() if not v]
            if empty:
                client.admin_delete_user_attributes(UserPoolId=pool, Username=email, UserAttributeNames=empty)
        except DirectoryError:
            raise
        except Exception as e:
            raise DirectoryError(str(e)) from e


def get_directory() -> Directory:
    return CognitoDirectory()
