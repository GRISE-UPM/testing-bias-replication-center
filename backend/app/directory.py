"""The user directory (Amazon Cognito): where the groups of the users are changed.

Roles come from the Cognito groups (decision D6). Approving a participation request (#4) adds the
user to the group ``participant``; the portal reads it from the tokens the next time they are renewed.
Routes receive the directory through ``get_directory`` so that tests can replace it.
"""
from typing import Protocol

from . import cognito


class DirectoryError(Exception):
    """The directory could not be changed."""


class AccountInUse(DirectoryError):
    """The account belongs to a group (participant or organizer), so a drop-out link may not delete it."""


class Directory(Protocol):
    def add_participant(self, email: str) -> None: ...
    def list_organizers(self) -> list[str]: ...
    def delete_user(self, email: str) -> None: ...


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


    def list_organizers(self) -> list[str]:
        """The emails of all the users of the group ``organizer`` (story #37)."""
        cfg = cognito.settings()
        if cfg is None:
            raise DirectoryError("Cognito is not configured")
        try:
            import boto3  # only needed here

            client = boto3.client("cognito-idp", region_name=cfg.region)
            emails: list[str] = []
            for page in client.get_paginator("list_users_in_group").paginate(UserPoolId=cfg.user_pool_id, GroupName="organizer"):
                for user in page["Users"]:
                    emails += [a["Value"] for a in user.get("Attributes", []) if a["Name"] == "email"]
            return emails
        except Exception as e:
            raise DirectoryError(str(e)) from e


    def delete_user(self, email: str) -> None:
        """Deletes an account that belongs to no group (story #36). An account that does not exist counts as deleted,
        so opening the link twice is harmless."""
        cfg = cognito.settings()
        if cfg is None:
            raise DirectoryError("Cognito is not configured")
        try:
            import boto3  # only needed here

            client = boto3.client("cognito-idp", region_name=cfg.region)
            try:
                groups = client.admin_list_groups_for_user(UserPoolId=cfg.user_pool_id, Username=email)["Groups"]
            except client.exceptions.UserNotFoundException:
                return
            if groups:
                raise AccountInUse(email)
            client.admin_delete_user(UserPoolId=cfg.user_pool_id, Username=email)
        except AccountInUse:
            raise
        except Exception as e:
            raise DirectoryError(str(e)) from e


def get_directory() -> Directory:
    return CognitoDirectory()
