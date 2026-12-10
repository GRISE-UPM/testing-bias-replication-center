import os

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import distinct, func, select
from sqlalchemy.orm import Session

from . import cognito, dropout, mail, models, participation
from .auth import Role, User, require_role
from .database import Base, engine, get_db
from .schemas import ExperimentOut, PublicStats, ReplicationOut

app = FastAPI(title="Replication Center API")
app.include_router(participation.router)
app.include_router(dropout.router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:4200").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

Base.metadata.create_all(engine)


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/stats", response_model=PublicStats)
def public_stats(db: Session = Depends(get_db)) -> PublicStats:
    """Public figures for the landing page. No authentication required (#3)."""
    r = models.Replication
    experiments, subjects, institutions = db.execute(
        select(
            func.count(r.id),
            func.coalesce(func.sum(r.subjects), 0),
            func.count(distinct(r.institution)),
        )
    ).one()
    return PublicStats(experiments=experiments, subjects=subjects, institutions=institutions)


@app.get("/api/auth-config")
def auth_config():
    """How the SPA must sign in. Public: it holds identifiers, never secrets."""
    mode = os.getenv("AUTH_MODE", "off")
    if mode == "cognito":
        cfg = cognito.settings()
        if cfg is None:
            raise HTTPException(status_code=503, detail="Cognito is not configured")
        return {
            "mode": "cognito",
            "issuer": cfg.issuer,
            "clientId": cfg.client_id,
            "domain": cfg.domain,
        }
    return {"mode": "off"}


@app.get("/api/replications", response_model=list[ReplicationOut])
def replications(
    db: Session = Depends(get_db), user: User = Depends(require_role(Role.INTERESTED))
) -> list[ReplicationOut]:
    """Replications for the simplified dashboard (#34). Requires authentication."""
    rows = db.scalars(select(models.Replication).order_by(models.Replication.id)).all()
    return [ReplicationOut(responsible=r.responsible, institution=r.institution, subjects=r.subjects) for r in rows]


def _experiment(db: Session) -> ExperimentOut:
    details = db.scalars(select(models.ExperimentDetails)).first()
    if details is None:
        raise HTTPException(status_code=404, detail="Experiment details not published yet")
    papers = db.scalars(select(models.Paper).order_by(models.Paper.year.desc(), models.Paper.id)).all()
    demos = db.scalars(select(models.Demo).order_by(models.Demo.id)).all()
    return ExperimentOut(
        title=details.title,
        summary=details.summary,
        description=details.description,
        papers=[
            {"title": p.title, "authors": p.authors, "venue": p.venue, "year": p.year, "url": p.url}
            for p in papers
        ],
        demos=[{"title": d.title, "url": d.url} for d in demos],
    )


@app.get("/api/experiment", response_model=ExperimentOut)
def experiment(
    db: Session = Depends(get_db), user: User = Depends(require_role(Role.INTERESTED))
) -> ExperimentOut:
    """Experiment details for authenticated researchers (#1)."""
    return _experiment(db)


@app.post("/api/experiment/email", status_code=202)
def email_experiment(
    db: Session = Depends(get_db), user: User = Depends(require_role(Role.INTERESTED))
):
    """Sends the same information to the email associated with the user's identity (#1)."""
    e = _experiment(db)
    lines = [e.title, "", e.summary, "", e.description, "", "Papers:"]
    lines += [f"- {p.title} ({p.authors}, {p.venue}, {p.year}) {p.url}" for p in e.papers]
    lines += ["", "Demos:"] + [f"- {d.title} {d.url}" for d in e.demos]
    try:
        mail.send_email(user.email, f"Replication Center: {e.title}", "\n".join(lines))
    except mail.MailError:
        raise HTTPException(502, "The email could not be sent; try again later") from None
    return {"status": "queued"}
