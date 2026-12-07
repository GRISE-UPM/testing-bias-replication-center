"""Prepares the database of the end-to-end tests.

Usage:  DATABASE_URL=... PYTHONPATH=../backend python e2e_data.py {reset|add|publish} '[{"title": ..., "institution": ..., "subjects": ...}]'
        DATABASE_URL=... PYTHONPATH=../backend python e2e_data.py break

`reset` replaces all replications with the given ones; `add` keeps the existing ones.
`publish` replaces the details of the experiment with sample ones.
`requests` replaces all participation requests with the given ones ({"email", "message", "status"}).
`break` drops the table, so that the backend fails to read the figures; `reset` creates it again.
"""
import json
import os
import sys

# Refuse to run without an explicit database, so that development data are never deleted by accident.
if not os.getenv("DATABASE_URL"):
    sys.exit("DATABASE_URL must be set.")

from sqlalchemy import delete  # noqa: E402

from app.database import Base, SessionLocal, engine  # noqa: E402
from app.models import ExperimentDetails, Paper, ParticipationRequest, Replication  # noqa: E402


def main(action: str, rows: str = "[]") -> None:
    if action not in ("reset", "add", "break", "publish", "requests"):
        sys.exit(f"Unknown action: {action}")
    if action == "break":
        Replication.__table__.drop(engine, checkfirst=True)
        return
    Base.metadata.create_all(engine)
    if action == "publish":
        with SessionLocal() as db:
            db.execute(delete(ExperimentDetails))
            db.execute(delete(Paper))
            db.add(ExperimentDetails(title="E2E experiment", summary="S", description="D"))
            db.add(Paper(title="E2E paper", authors="A", venue="V", year=2026, url="https://example.org/p"))
            db.commit()
        return
    if action == "requests":
        with SessionLocal() as db:
            db.execute(delete(ParticipationRequest))
            db.add_all(ParticipationRequest(**row) for row in json.loads(rows))
            db.commit()
        return
    with SessionLocal() as db:
        if action == "reset":
            db.execute(delete(Replication))
        db.add_all(Replication(**row) for row in json.loads(rows))
        db.commit()


if __name__ == "__main__":
    main(*sys.argv[1:])
