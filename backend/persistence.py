"""Optional SQLite persistence adapter for HepatoCopilot patient & timeline state.

Env-gated via `SQLITE_DB_PATH` (or `HEPATOCOPILOT_DB_PATH`). When unset or empty,
persistence is disabled and `backend/main.py` stays strictly in-memory so existing
unit tests remain isolated and fast.
"""

from __future__ import annotations

import json
import os
import sqlite3
from contextlib import closing
from pathlib import Path
from typing import Any, Dict, List, Optional


class SQLiteStateStore:
    """Lightweight stdlib SQLite store for patients, trends, and timeline events."""

    def __init__(self, db_path: Path):
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self):
        return closing(sqlite3.connect(str(self.db_path)))

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS patients (
                    patient_id TEXT PRIMARY KEY,
                    payload_json TEXT NOT NULL,
                    trend_json TEXT,
                    afp_json TEXT
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS timeline_events (
                    event_id TEXT PRIMARY KEY,
                    patient_id TEXT NOT NULL,
                    timestamp TEXT,
                    payload_json TEXT NOT NULL
                )
                """
            )
            conn.commit()

    def save_patient(
        self,
        patient_id: str,
        info: Dict[str, Any],
        trend: Optional[List[float]] = None,
        afp: Optional[List[float]] = None,
    ) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO patients (patient_id, payload_json, trend_json, afp_json)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(patient_id) DO UPDATE SET
                    payload_json = excluded.payload_json,
                    trend_json = COALESCE(excluded.trend_json, patients.trend_json),
                    afp_json = COALESCE(excluded.afp_json, patients.afp_json)
                """,
                (
                    patient_id,
                    json.dumps(info),
                    json.dumps(trend) if trend is not None else None,
                    json.dumps(afp) if afp is not None else None,
                ),
            )
            conn.commit()

    def load_patients(self) -> Dict[str, Dict[str, Any]]:
        patients: Dict[str, Dict[str, Any]] = {}
        trends: Dict[str, List[float]] = {}
        afps: Dict[str, List[float]] = {}
        with self._connect() as conn:
            for pid, p_json, t_json, a_json in conn.execute(
                "SELECT patient_id, payload_json, trend_json, afp_json FROM patients"
            ):
                patients[pid] = json.loads(p_json)
                if t_json:
                    trends[pid] = json.loads(t_json)
                if a_json:
                    afps[pid] = json.loads(a_json)
        return {"patients": patients, "trends": trends, "afps": afps}

    def save_timeline_event(self, patient_id: str, event: Dict[str, Any]) -> None:
        evt_id = str(event.get("id") or "")
        if not evt_id:
            return
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO timeline_events (event_id, patient_id, timestamp, payload_json)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(event_id) DO UPDATE SET
                    timestamp = excluded.timestamp,
                    payload_json = excluded.payload_json
                """,
                (evt_id, patient_id, str(event.get("timestamp") or ""), json.dumps(event)),
            )
            conn.commit()

    def load_timeline_events(self) -> Dict[str, List[Dict[str, Any]]]:
        grouped: Dict[str, List[Dict[str, Any]]] = {}
        with self._connect() as conn:
            for pid, payload_json in conn.execute(
                "SELECT patient_id, payload_json FROM timeline_events ORDER BY timestamp DESC"
            ):
                grouped.setdefault(pid, []).append(json.loads(payload_json))
        return grouped


def build_optional_store() -> Optional[SQLiteStateStore]:
    """Return a SQLiteStateStore only when `SQLITE_DB_PATH` / `HEPATOCOPILOT_DB_PATH` is set."""
    raw = (os.getenv("SQLITE_DB_PATH") or os.getenv("HEPATOCOPILOT_DB_PATH") or "").strip()
    if not raw:
        return None
    return SQLiteStateStore(Path(raw))

