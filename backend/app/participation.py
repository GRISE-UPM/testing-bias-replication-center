"""Requests to join the project (#7), their validation by organizers (#4) and the email that tells them (#37)."""
import logging

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import mail, models
from .auth import Role, User, require_role
from .database import get_db
from .directory import Directory, DirectoryError, get_directory
from .schemas import DecisionIn, JoinRequestIn, JoinRequestOut

router = APIRouter(prefix="/api/participation-requests", tags=["participation"])
log = logging.getLogger("participation")


def confirm_to_researcher(email: str) -> None:
    """Tells the researcher that the request was received (#46). Like the notice to the organizers, it runs
    after the response and never raises: if the message cannot be sent, the request stays pending."""
    body = (
        "Your request to join the project has been received.\n\n"
        "An organizer will review it, and you will see its status in the portal:\n"
        f"{mail.public_url()}/join\n"
    )
    try:
        mail.send_email(email, "Replication Center: we received your request to join", body)
    except mail.MailError:
        log.warning("The confirmation of the request could not be sent to %s", email)


def notify_organizers(directory: Directory, researcher: str, message: str) -> None:
    """Tells every organizer that a researcher asks to join (#37).

    It runs after the response, so the researcher does not wait for the mail server, and it never raises:
    if the organizers cannot be listed or a message cannot be sent, the request stays pending in the page of
    pending requests and the researcher sees nothing.
    """
    try:
        organizers = sorted({e.strip().lower(): e.strip() for e in directory.list_organizers()}.values())
    except DirectoryError:
        log.warning("The organizers could not be listed; nobody was told of the request of %s", researcher)
        return
    body = (
        "A researcher has asked to join the project.\n\n"
        f"Researcher: {researcher}\n"
        + (f"Message: {message}\n" if message else "")
        + "\nTo approve or reject the request, open the page of pending requests:\n"
        + f"{mail.public_url()}/requests\n"
    )
    for to in organizers:
        try:
            mail.send_email(to, "Replication Center: a researcher asks to join the project", body)
        except mail.MailError:
            log.warning("The organizer %s was not told of the request of %s", to, researcher)


def _out(r: models.ParticipationRequest) -> JoinRequestOut:
    return JoinRequestOut(id=r.id, email=r.email, message=r.message, status=r.status, decided_by=r.decided_by)


@router.post("", response_model=JoinRequestOut, status_code=201)
def create(
    body: JoinRequestIn,
    background: BackgroundTasks,
    db: Session = Depends(get_db),
    directory: Directory = Depends(get_directory),
    user: User = Depends(require_role(Role.INTERESTED)),
):
    """An interested researcher asks to join. Only one pending or approved request at a time (a rejected one can be repeated)."""
    if user.role >= Role.PARTICIPANT:
        raise HTTPException(409, "You already take part in the project")
    existing = db.scalars(
        select(models.ParticipationRequest).where(
            models.ParticipationRequest.email == user.email,
            models.ParticipationRequest.status.in_(["pending", "approved"]),
        )
    ).first()
    if existing:
        raise HTTPException(409, f"You already have a {existing.status} request")
    req = models.ParticipationRequest(email=user.email, message=body.message)
    db.add(req)
    db.commit()
    db.refresh(req)
    background.add_task(confirm_to_researcher, req.email)
    background.add_task(notify_organizers, directory, req.email, req.message)
    return _out(req)


@router.get("/mine", response_model=list[JoinRequestOut])
def mine(db: Session = Depends(get_db), user: User = Depends(require_role(Role.INTERESTED))):
    """The requests of the current user, newest first."""
    rows = db.scalars(
        select(models.ParticipationRequest)
        .where(models.ParticipationRequest.email == user.email)
        .order_by(models.ParticipationRequest.id.desc())
    ).all()
    return [_out(r) for r in rows]


@router.get("", response_model=list[JoinRequestOut])
def list_requests(
    status: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_role(Role.ORGANIZER)),
):
    q = select(models.ParticipationRequest).order_by(models.ParticipationRequest.id)
    if status:
        q = q.where(models.ParticipationRequest.status == status)
    return [_out(r) for r in db.scalars(q).all()]


@router.post("/{request_id}/decision", response_model=JoinRequestOut)
def decide(
    request_id: int,
    body: DecisionIn,
    db: Session = Depends(get_db),
    directory: Directory = Depends(get_directory),
    user: User = Depends(require_role(Role.ORGANIZER)),
):
    """An organizer approves or rejects a pending request. Approving makes the researcher a participant."""
    req = db.get(models.ParticipationRequest, request_id)
    if req is None:
        raise HTTPException(404, "Request not found")
    if req.status != "pending":
        raise HTTPException(409, "This request was already decided")
    if body.approve:
        # The role is changed first: if the directory fails, the request stays pending and can be retried.
        try:
            directory.add_participant(req.email)
        except DirectoryError:
            raise HTTPException(502, "The role could not be assigned; try again later") from None
    req.status = "approved" if body.approve else "rejected"
    req.decided_by = user.email
    db.commit()
    return _out(req)
