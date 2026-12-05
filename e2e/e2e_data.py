"""Prepares the database of the end-to-end tests.

Usage:  DATABASE_URL=... PYTHONPATH=../backend python e2e_data.py {reset|add} '[{"title": ..., "institution": ..., "subjects": ...}]'
        DATABASE_URL=... PYTHONPATH=../backend python e2e_data.py break

`reset` replaces all replications with the given ones; `add` keeps the existing ones.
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
from app.models import Replication  # noqa: E402


def main(action: str, rows: str = "[]") -> None:
    if action not in ("reset", "add", "break"):
        sys.exit(f"Unknown action: {action}")
    if action == "break":
        Replication.__table__.drop(engine, checkfirst=True)
        return
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        if action == "reset":
            db.execute(delete(Replication))
        db.add_all(Replication(**row) for row in json.loads(rows))
        db.commit()


if __name__ == "__main__":
    main(*sys.argv[1:])
