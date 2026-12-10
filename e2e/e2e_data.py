"""Prepares the database of the end-to-end tests.

Usage:  DATABASE_URL=... PYTHONPATH=../backend python e2e_data.py {reset|add|publish} '[{"title": ..., "institution": ..., "subjects": ...}]'
        DATABASE_URL=... PYTHONPATH=../backend python e2e_data.py break

`reset` replaces all replications with the given ones; `add` keeps the existing ones.
`publish` replaces the details of the experiment with sample ones: two papers (P1 2024, P2 2025) and one demo.
`unpublish` removes them.
`requests` replaces all participation requests with the given ones ({"email", "message", "status"}).
`accounts` forgets which accounts were sent the confirmation of the registration (#36).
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
from app.models import Demo, ExperimentDetails, Paper, ParticipationRequest, Replication, WelcomedAccount  # noqa: E402


def main(action: str, rows: str = "[]") -> None:
    if action not in ("reset", "add", "break", "publish", "unpublish", "requests", "accounts"):
        sys.exit(f"Unknown action: {action}")
    if action == "break":
        Replication.__table__.drop(engine, checkfirst=True)
        return
    Base.metadata.create_all(engine)
    if action == "accounts":
        with SessionLocal() as db:
            db.execute(delete(WelcomedAccount))
            db.commit()
        return
    if action in ("publish", "unpublish"):
        with SessionLocal() as db:
            db.execute(delete(ExperimentDetails))
            db.execute(delete(Paper))
            db.execute(delete(Demo))
            if action == "publish":
                db.add(ExperimentDetails(title="E2E experiment", summary="E2E summary", description="E2E description"))
                db.add(Paper(title="Paper P1", authors="A", venue="V", year=2024, url="https://example.org/p1"))
                db.add(Paper(title="Paper P2", authors="B", venue="V", year=2025, url="https://example.org/p2"))
                db.add(Demo(title="Demo D1", url="https://example.org/d1"))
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
