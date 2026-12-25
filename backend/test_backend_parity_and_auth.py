"""Focused tests for /api/v1/analyze vs /upload parity, strict auth middleware, and SQLite edge cases."""

from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import nibabel as nib
import numpy as np
from fastapi.testclient import TestClient

_ROOT = Path(__file__).resolve().parent.parent
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

from backend.main import app
from backend.persistence import SQLiteStateStore


def _make_nifti_bytes() -> bytes:
    vol = np.full((16, 16, 16), -50.0, dtype=np.float32)
    vol[6:10, 6:10, 6:10] = 120.0
    nii = nib.Nifti1Image(vol, np.eye(4, dtype=np.float32))
    with tempfile.NamedTemporaryFile(suffix=".nii.gz", delete=False) as tmp:
        nib.save(nii, tmp.name)
        tmp_path = Path(tmp.name)
    try:
        return tmp_path.read_bytes()
    finally:
        tmp_path.unlink(missing_ok=True)


class TestBackendParityAndAuth(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def test_01_analyze_and_upload_contract_parity(self):
        ct_bytes = _make_nifti_bytes()
        r1 = self.client.post(
            "/api/v1/analyze",
            data={"patient_id": "PT-PAR-1", "afp": "350.0", "lesion_diameter_mm": "24.0"},
            files={"ct_file": ("scan.nii.gz", ct_bytes, "application/gzip")},
        )
        r2 = self.client.post(
            "/api/v1/analyze/upload",
            params={"patient_id": "PT-PAR-2", "afp": 350.0, "lesion_diameter_mm": 24.0},
            files={"ct_scan": ("scan.nii.gz", ct_bytes, "application/gzip")},
        )
        self.assertEqual(r1.status_code, 200, r1.text)
        self.assertEqual(r2.status_code, 200, r2.text)

        b1, b2 = r1.json(), r2.json()
        self.assertEqual(set(b1["modules"].keys()), set(b2["modules"].keys()))

        valid_flags = {"trained", "untrained_weights", "fallback_demo"}
        for b in (b1, b2):
            m = b["modules"]
            self.assertIn(m["module2_segmentation"]["weights_status"], valid_flags)
            self.assertIn(m["module3_staging"]["weights_status"], valid_flags)
            self.assertIn(m["module4_prognosis"]["weights_status"], valid_flags)
            self.assertIn(m["module5_xai"]["gradcam_3d"]["weights_status"], valid_flags)
            self.assertIn(m["module5_xai"]["tabular_shap"]["weights_status"], valid_flags)
            self.assertIn("NOT an autonomous diagnosis", b["disclaimer"])
            self.assertIn("NOT an autonomous diagnosis", m["module6_rag"]["disclaimer"])
            conf = m["module6_rag"]["grounding_confidence"]
            self.assertIsInstance(conf, (int, float))
            self.assertTrue(0.0 < conf < 1.0)

        self.assertEqual(
            b1["modules"]["module6_rag"]["grounding_confidence"],
            b2["modules"]["module6_rag"]["grounding_confidence"],
        )

    def test_02_invalid_and_corrupt_uploads_return_400(self):
        r_ext1 = self.client.post(
            "/api/v1/analyze",
            data={"patient_id": "PT-BAD"},
            files={"ct_file": ("slice.png", b"png-bytes", "image/png")},
        )
        self.assertEqual(r_ext1.status_code, 400)

        r_ext2 = self.client.post(
            "/api/v1/analyze/upload",
            files={"ct_scan": ("notes.txt", b"text", "text/plain")},
        )
        self.assertEqual(r_ext2.status_code, 400)

        r_corrupt = self.client.post(
            "/api/v1/analyze/upload",
            files={"ct_scan": ("broken.nii.gz", b"not-valid-nifti-data", "application/gzip")},
        )
        self.assertEqual(r_corrupt.status_code, 400)
        self.assertIn("unreadable", r_corrupt.json()["detail"].lower())

    def test_03_strict_auth_middleware_on_clinical_and_report_routes(self):
        env = {
            "HEPATOCOPILOT_AUTH_MODE": "strict",
            "HEPATOCOPILOT_JWT_SECRET": "parity-test-secret",
            "HEPATOCOPILOT_DOCTOR_PASSWORD": "doc-secret-pw",
            "HEPATOCOPILOT_HOSPITAL_PASSWORD": "hosp-secret-pw",
            "HEPATOCOPILOT_LAB_PASSWORD": "lab-secret-pw",
        }
        with patch.dict(os.environ, env):
            # Public health stays accessible
            self.assertEqual(self.client.get("/api/health").status_code, 200)

            # Missing or tampered token blocked on protected routes
            self.assertEqual(self.client.get("/api/patients").status_code, 401)
            self.assertEqual(self.client.post("/api/v1/analyze", json={"patient_id": "PT-AUTH"}).status_code, 401)
            self.assertEqual(
                self.client.post("/api/v1/report/pdf", json={"patient_id": "PT-AUTH"}, headers={"Authorization": "Bearer hc.tampered.sig"}).status_code,
                401,
            )

            # Login parity across all 3 portals
            r_doc = self.client.post("/api/v1/auth/login", json={"email": "d@x.org", "password": "doc-secret-pw", "portal": "doctor"})
            r_hosp = self.client.post("/api/v1/auth/login", json={"email": "h@x.org", "password": "hosp-secret-pw", "portal": "hospital"})
            r_lab = self.client.post("/api/v1/auth/login", json={"email": "l@x.org", "password": "lab-secret-pw", "portal": "lab"})
            for resp in (r_doc, r_hosp, r_lab):
                self.assertEqual(resp.status_code, 200)
                self.assertEqual(resp.json()["token_mode"], "hmac_signed")

            headers = {"Authorization": f"Bearer {r_doc.json()['access_token']}"}
            self.assertEqual(self.client.get("/api/patients", headers=headers).status_code, 200)
            r_pdf = self.client.post("/api/v1/report/pdf", json={"patient_id": "PT-AUTH", "clinical_report_text": "Verified."}, headers=headers)
            self.assertEqual(r_pdf.status_code, 200)
            self.assertTrue(r_pdf.content.startswith(b"%PDF-"))

    def test_04_sqlite_store_trend_afp_and_event_hydration(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = Path(tmp) / "state.db"
            store = SQLiteStateStore(db)
            store.save_patient(
                "PT-HYD-1",
                {"name": "Hydrate Test", "age": 61, "gender": "Male", "tone": "high", "mrn": "MRN-9", "notes": ["ok"]},
                trend=[0.4, 0.5, 0.6, 0.65, 0.7, 0.75, 0.8],
                afp=[50.0, 60.0, 80.0, 100.0, 120.0, 150.0, 180.0],
            )
            store.save_timeline_event("PT-HYD-1", {"id": "EVT-1", "timestamp": "2026-12-26T00:00:00Z", "summary": "First"})
            store.save_timeline_event("PT-HYD-1", {"id": "EVT-2", "timestamp": "2026-12-26T01:00:00Z", "summary": "Second"})

            reloaded = SQLiteStateStore(db)
            data = reloaded.load_patients()
            self.assertEqual(len(data["trends"]["PT-HYD-1"]), 7)
            self.assertEqual(data["afps"]["PT-HYD-1"][-1], 180.0)
            evts = reloaded.load_timeline_events()["PT-HYD-1"]
            self.assertEqual(len(evts), 2)
            self.assertEqual(evts[0]["id"], "EVT-2")


if __name__ == "__main__":
    unittest.main()

