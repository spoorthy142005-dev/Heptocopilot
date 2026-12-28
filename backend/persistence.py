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
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS credentials (
                    cred_id TEXT PRIMARY KEY,
                    payload_json TEXT NOT NULL,
                    verified_at TEXT,
                    password_salt TEXT,
                    password_hash TEXT,
                    qualification TEXT,
                    department TEXT
                )
                """
            )
            # Safe schema migration for existing SQLite databases created before credential hashing columns
            existing_cols = {row[1] for row in conn.execute("PRAGMA table_info(credentials)").fetchall()}
            for col_name in ("password_salt", "password_hash", "qualification", "department"):
                if col_name not in existing_cols:
                    conn.execute(f"ALTER TABLE credentials ADD COLUMN {col_name} TEXT")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS lab_orders (
                    order_id TEXT PRIMARY KEY,
                    payload_json TEXT NOT NULL,
                    created_at TEXT
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS patient_reviews (
                    patient_id TEXT PRIMARY KEY,
                    payload_json TEXT NOT NULL,
                    reviewed_at TEXT
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS chat_messages (
                    msg_id TEXT PRIMARY KEY,
                    payload_json TEXT NOT NULL,
                    timestamp TEXT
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

    # ── Verified Doctor / Lab Credentials ───────────────────────────────────
    def save_credential(self, entry: Dict[str, Any]) -> None:
        cred_id = str(entry.get("id") or "")
        if not cred_id:
            return
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO credentials (cred_id, payload_json, verified_at, password_salt, password_hash, qualification, department)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(cred_id) DO UPDATE SET
                    payload_json = excluded.payload_json,
                    verified_at = excluded.verified_at,
                    password_salt = COALESCE(excluded.password_salt, credentials.password_salt),
                    password_hash = COALESCE(excluded.password_hash, credentials.password_hash),
                    qualification = COALESCE(excluded.qualification, credentials.qualification),
                    department = COALESCE(excluded.department, credentials.department)
                """,
                (
                    cred_id,
                    json.dumps(entry),
                    str(entry.get("verified_at") or ""),
                    entry.get("password_salt"),
                    entry.get("password_hash"),
                    entry.get("qualification"),
                    entry.get("department"),
                ),
            )
            conn.commit()

    def load_credentials(self) -> List[Dict[str, Any]]:
        rows: List[Dict[str, Any]] = []
        with self._connect() as conn:
            for payload_json, salt, pw_hash, qual, dept in conn.execute(
                "SELECT payload_json, password_salt, password_hash, qualification, department FROM credentials ORDER BY verified_at DESC"
            ):
                item = json.loads(payload_json)
                if salt and not item.get("password_salt"):
                    item["password_salt"] = salt
                if pw_hash and not item.get("password_hash"):
                    item["password_hash"] = pw_hash
                if qual and not item.get("qualification"):
                    item["qualification"] = qual
                if dept and not item.get("department"):
                    item["department"] = dept
                rows.append(item)
        return rows

    # ── Doctor-to-Lab Orders ────────────────────────────────────────────────
    def save_lab_order(self, order: Dict[str, Any]) -> None:
        order_id = str(order.get("id") or "")
        if not order_id:
            return
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO lab_orders (order_id, payload_json, created_at)
                VALUES (?, ?, ?)
                ON CONFLICT(order_id) DO UPDATE SET
                    payload_json = excluded.payload_json,
                    created_at = excluded.created_at
                """,
                (order_id, json.dumps(order), str(order.get("created_at") or "")),
            )
            conn.commit()

    def load_lab_orders(self) -> List[Dict[str, Any]]:
        rows: List[Dict[str, Any]] = []
        with self._connect() as conn:
            for (payload_json,) in conn.execute(
                "SELECT payload_json FROM lab_orders ORDER BY created_at DESC"
            ):
                rows.append(json.loads(payload_json))
        return rows

    # ── Doctor Review & Dispatch State ──────────────────────────────────────
    def save_patient_review(self, patient_id: str, state: Dict[str, Any]) -> None:
        if not patient_id:
            return
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO patient_reviews (patient_id, payload_json, reviewed_at)
                VALUES (?, ?, ?)
                ON CONFLICT(patient_id) DO UPDATE SET
                    payload_json = excluded.payload_json,
                    reviewed_at = excluded.reviewed_at
                """,
                (patient_id, json.dumps(state), str(state.get("reviewed_at") or "")),
            )
            conn.commit()

    def load_patient_reviews(self) -> Dict[str, Dict[str, Any]]:
        reviews: Dict[str, Dict[str, Any]] = {}
        with self._connect() as conn:
            for pid, payload_json in conn.execute(
                "SELECT patient_id, payload_json FROM patient_reviews"
            ):
                reviews[pid] = json.loads(payload_json)
        return reviews

    # ── Specialist Tumor-Board Chat Messages ────────────────────────────────
    def save_chat_message(self, msg: Dict[str, Any]) -> None:
        msg_id = str(msg.get("id") or "")
        if not msg_id:
            return
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO chat_messages (msg_id, payload_json, timestamp)
                VALUES (?, ?, ?)
                ON CONFLICT(msg_id) DO UPDATE SET
                    payload_json = excluded.payload_json,
                    timestamp = excluded.timestamp
                """,
                (msg_id, json.dumps(msg), str(msg.get("timestamp") or "")),
            )
            conn.commit()

    def load_chat_messages(self) -> List[Dict[str, Any]]:
        rows: List[Dict[str, Any]] = []
        with self._connect() as conn:
            for (payload_json,) in conn.execute(
                "SELECT payload_json FROM chat_messages ORDER BY timestamp ASC"
            ):
                rows.append(json.loads(payload_json))
        return rows


def build_optional_store() -> Optional[SQLiteStateStore]:
    """Return a SQLiteStateStore only when `SQLITE_DB_PATH` / `HEPATOCOPILOT_DB_PATH` is set."""
    raw = (os.getenv("SQLITE_DB_PATH") or os.getenv("HEPATOCOPILOT_DB_PATH") or "").strip()
    if not raw:
        return None
    return SQLiteStateStore(Path(raw))

