"""The profile of a registered researcher (#42).

The data are attributes of the user in Amazon Cognito and the portal keeps no copy: they are read and
changed through the directory. The email is the id of the user and cannot be changed here.
"""
from fastapi import APIRouter, Depends, HTTPException

from .auth import Role, User, require_role
from .directory import Directory, DirectoryError, Profile, get_directory
from .schemas import ProfileData, ProfileOut

router = APIRouter(prefix="/api/profile", tags=["profile"])


def _out(email: str, p: Profile) -> ProfileOut:
    return ProfileOut(
        email=email, given_name=p.given_name, family_name=p.family_name, position=p.position, university=p.university
    )


@router.get("", response_model=ProfileOut)
def read(user: User = Depends(require_role(Role.INTERESTED)), directory: Directory = Depends(get_directory)):
    """The saved data of the current user, whatever their role."""
    try:
        return _out(user.email, directory.get_profile(user.email))
    except DirectoryError:
        raise HTTPException(502, "The profile could not be read") from None


@router.put("", response_model=ProfileOut)
def save(
    body: ProfileData,
    user: User = Depends(require_role(Role.INTERESTED)),
    directory: Directory = Depends(get_directory),
):
    """Replaces the four fields. A value of more than 100 characters is refused and nothing is changed."""
    profile = Profile(
        given_name=body.given_name.strip(),
        family_name=body.family_name.strip(),
        position=body.position.strip(),
        university=body.university.strip(),
    )
    try:
        directory.set_profile(user.email, profile)
    except DirectoryError:
        raise HTTPException(502, "The profile could not be saved") from None
    return _out(user.email, profile)
