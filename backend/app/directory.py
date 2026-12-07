"""The user directory (Amazon Cognito): where the groups of the users are changed.

Roles come from the Cognito groups (decision D6). Approving a participation request (#4) adds the
user to the group ``participant``; the portal reads it from the tokens the next time they are renewed.
Routes receive the directory through ``get_directory`` so that tests can replace it.
"""
from typing import Protocol

from . import cognito


class DirectoryError(Exception):
    """The directory could not be changed."""


class Directory(Protocol):
    def add_participant(self, email: str) -> None: ...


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


def get_directory() -> Directory:
    return CognitoDirectory()
