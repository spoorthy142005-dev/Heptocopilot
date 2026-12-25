"""Unit tests for Sprint 4 backend hardening, SQLite persistence, and missingness helpers."""

from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

_ROOT = Path(__file__).resolve().parent.parent
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

from backend.genomic_loader import extract_missingness_indicators, normalize_platelet_units
from backend.main import app
from backend.persistence import SQLiteStateStore


class TestHardeningAndPersistence(unittest.TestCase):
    def test_01_platelet_normalization_and_indicators(self):
        val_scaled, flags_scaled = normalize_platelet_units("93000")
        self.assertEqual(val_scaled, 93.0)
        self.assertEqual(flags_scaled["platelets_scaled_from_abs"], 1)
        self.assertEqual(flags_scaled["platelets_missing"], 0)

        val_k, flags_k = normalize_platelet_units("145")
        self.assertEqual(val_k, 145.0)
        self.assertEqual(flags_k["platelets_scaled_from_abs"], 0)

        val_low, flags_low = normalize_platelet_units("1.71")
        self.assertEqual(val_low, 1.71)
        self.assertEqual(flags_low["platelets_low_outlier_lt_10"], 1)

        val_miss, flags_miss = normalize_platelet_units("?")
        self.assertIsNone(val_miss)
        self.assertEqual(flags_miss["platelets_missing"], 1)

        ind = extract_missingness_indicators({"hbsag": "?", "hcvab": "1", "ajcc_stage": "", "tumor_grade": "G2", "platelets": "93000"})
        self.assertEqual(ind["hbsag_missing"], 1)
        self.assertEqual(ind["hcvab_missing"], 0)
        self.assertEqual(ind["ajcc_stage_missing"], 1)
        self.assertEqual(ind["tumor_grade_missing"], 0)
        self.assertEqual(ind["platelets_scaled_from_abs"], 1)

    def test_02_sqlite_state_store_roundtrip(self):
        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "hepatocopilot.db"
            store = SQLiteStateStore(db_path)
            store.save_patient("PT-SQL-1", {"name": "SQL Test", "age": 60, "gender": "Female"}, trend=[0.2, 0.3], afp=[10, 12])
            store.save_timeline_event("PT-SQL-1", {"id": "EVT-SQL-1", "timestamp": "2026-12-26T00:00:00Z", "summary": "Test"})

            reloaded = SQLiteStateStore(db_path)
            pts = reloaded.load_patients()
            self.assertIn("PT-SQL-1", pts["patients"])
            self.assertEqual(pts["patients"]["PT-SQL-1"]["name"], "SQL Test")
            evts = reloaded.load_timeline_events()
            self.assertEqual(evts["PT-SQL-1"][0]["id"], "EVT-SQL-1")

    def test_03_auth_strict_mode_and_hmac_token(self):
        client = TestClient(app)
        with patch.dict(os.environ, {
            "HEPATOCOPILOT_AUTH_MODE": "strict",
            "HEPATOCOPILOT_DOCTOR_PASSWORD": "correct-password",
            "HEPATOCOPILOT_JWT_SECRET": "unit-test-secret",
        }):
            r_bad = client.post("/api/v1/auth/login", json={"email": "dr@test.org", "password": "wrong", "portal": "doctor"})
            self.assertEqual(r_bad.status_code, 401)

            r_ok = client.post("/api/v1/auth/login", json={"email": "dr@test.org", "password": "correct-password", "portal": "doctor"})
            self.assertEqual(r_ok.status_code, 200)
            body = r_ok.json()
            self.assertEqual(body["auth_mode"], "strict")
            self.assertEqual(body["token_mode"], "hmac_signed")
            self.assertTrue(body["access_token"].startswith("hc."))

    def test_04_analyze_echoes_grounding_confidence(self):
        client = TestClient(app)
        r = client.post("/api/v1/analyze", json={"patient_id": "PT-CONF-1", "afp": 350.0, "lesion_diameter_mm": 25.0})
        self.assertEqual(r.status_code, 200)
        conf = r.json()["modules"]["module6_rag"].get("grounding_confidence")
        self.assertIsInstance(conf, (int, float))
        self.assertGreater(conf, 0.0)
        self.assertLess(conf, 1.0)


if __name__ == "__main__":
    unittest.main()

