import json
import sqlite3
import threading
import uuid
from pathlib import Path
from typing import Optional

# Place the DB next to the backend package so it survives deploys cleanly.
_DB_PATH = Path(__file__).parent.parent / "jobs.db"

_local = threading.local()


def _conn() -> sqlite3.Connection:
    """Return a per-thread SQLite connection (WAL mode for concurrent reads)."""
    if not hasattr(_local, "conn"):
        conn = sqlite3.connect(str(_DB_PATH), check_same_thread=False)
        conn.execute("PRAGMA journal_mode=WAL")
        conn.row_factory = sqlite3.Row
        _local.conn = conn
    return _local.conn


def _init_db():
    conn = _conn()
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS jobs (
            id      TEXT PRIMARY KEY,
            data    TEXT NOT NULL
        )
        """
    )
    conn.commit()


_init_db()


class JobStore:
    def create(self) -> str:
        job_id = str(uuid.uuid4())
        payload = json.dumps(
            {"status": "pending", "progress": 0.0, "output_path": None, "error": None}
        )
        conn = _conn()
        conn.execute("INSERT INTO jobs (id, data) VALUES (?, ?)", (job_id, payload))
        conn.commit()
        return job_id

    def get(self, job_id: str) -> Optional[dict]:
        row = _conn().execute(
            "SELECT data FROM jobs WHERE id = ?", (job_id,)
        ).fetchone()
        if row is None:
            return None
        return json.loads(row["data"])

    def update(self, job_id: str, **kwargs):
        conn = _conn()
        row = conn.execute(
            "SELECT data FROM jobs WHERE id = ?", (job_id,)
        ).fetchone()
        if row is None:
            return
        data = json.loads(row["data"])
        data.update(kwargs)
        conn.execute(
            "UPDATE jobs SET data = ? WHERE id = ?", (json.dumps(data), job_id)
        )
        conn.commit()

    def list_all(self) -> dict[str, dict]:
        rows = _conn().execute("SELECT id, data FROM jobs").fetchall()
        return {r["id"]: json.loads(r["data"]) for r in rows}


job_store = JobStore()
