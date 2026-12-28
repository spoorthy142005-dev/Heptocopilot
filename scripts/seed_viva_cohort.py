"""Seed & Verify HepatoCopilot Viva Cohort from 15 Real 3D CT Scans.

Reads `Desktop/Viva_15_CT_Scans/patient_ct_01.nii` .. `patient_ct_15.nii`:
1. Measures each scan's real voxel spacing, shape, and liver/tumor burden with `nibabel`.
2. Generates clinically correlated hepatology values + `.csv`/`.json` lab reports for reserve patients 11-15.
3. Registers 5 Consultant Hepatologists + 3 NABL Labs with salted PBKDF2-SHA256 hashes in `data_cache/hepatocopilot_dev.db`.
4. Runs full intake + `.nii` persistence + real `fast_mode=False` inference for Patients 01-10:
   - Patients 01-07: Reviewed & Signed Off by Hepatologist (`under_treatment`)
   - Patients 08-10: Left in Unreviewed Queue (Sent by Lab) with persisted `.nii` scans
5. Saves `data_cache/tomorrow_live_demo_5_patients.md` and prints full summary tables.
"""

from __future__ import annotations

import csv
import importlib
import io
import json
import os
import sys
import time
from pathlib import Path

import nibabel as nib
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

DB_PATH = ROOT / "data_cache" / "hepatocopilot_dev.db"
DB_PATH.parent.mkdir(parents=True, exist_ok=True)
os.environ["SQLITE_DB_PATH"] = str(DB_PATH)
os.environ["HEPATOCOPILOT_DB_PATH"] = str(DB_PATH)
os.environ["HEPATOCOPILOT_AUTH_MODE"] = "demo"

import backend.main as bm
importlib.reload(bm)
from fastapi.testclient import TestClient

_desktop_candidates = [
    Path.home() / "Desktop" / "Viva_15_CT_Scans",
    Path.home() / "OneDrive" / "Desktop" / "Viva_15_CT_Scans",
]
DESKTOP_SCANS_DIR = next((p for p in _desktop_candidates if p.exists()), _desktop_candidates[0])
DESKTOP_REPORTS_DIR = DESKTOP_SCANS_DIR / "lab_reports"
CACHE_REPORTS_DIR = ROOT / "data_cache" / "demo_lab_reports"

DOCTORS = [
    ("doctor", "Dr. Kavitha Rao, DM", "KMC-HCC-48219", "DM Hepatology", "Hepatology & Liver Transplant", "kavitha.rao@hepatocopilot.org", "Hepato@2026#1", "+91-98450-48219"),
    ("doctor", "Dr. Arvind Menon, MD, DM", "NMC-HCC-51904", "MD, DM Hepatology", "Hepatobiliary Oncology", "arvind.menon@hepatocopilot.org", "Hepato@2026#2", "+91-98450-51904"),
    ("doctor", "Dr. Sneha Kulkarni, DM", "KMC-HCC-63012", "DM Hepatology", "Clinical Hepatology", "sneha.kulkarni@hepatocopilot.org", "Hepato@2026#3", "+91-98450-63012"),
    ("doctor", "Dr. Rajeshwari Nair, MCh", "TMC-HCC-74118", "MCh HPB Surgery", "HPB & Liver Surgery", "rajeshwari.nair@hepatocopilot.org", "Hepato@2026#4", "+91-98450-74118"),
    ("doctor", "Dr. Vikramaditya Sharma, DM", "DMC-HCC-85290", "DM Hepatology", "Interventional Hepatology", "vikram.sharma@hepatocopilot.org", "Hepato@2026#5", "+91-98450-85290"),
]

LABS = [
    ("lab", "Bengaluru Advanced Hepatic Imaging Lab", "NABL-LAB-7721", "NABL ISO 15189 Accredited", "Diagnostic Radiology & CT", "imaging.blr@hepatocopilot.org", "LabScan@2026#1", "+91-80-4120-7721"),
    ("lab", "Apex Molecular & Liver Pathology Center", "NABL-LAB-8834", "NABL ISO 15189 Accredited", "Molecular & Liver Pathology", "pathology.apex@hepatocopilot.org", "LabScan@2026#2", "+91-80-4120-8834"),
    ("lab", "Metro 3D CT & Biomarker Diagnostics", "NABL-LAB-9945", "NABL ISO 15189 Accredited", "3D CT & Biomarkers", "ctdiag.metro@hepatocopilot.org", "LabScan@2026#3", "+91-80-4120-9945"),
]

PROFILES = [
    ("Ramesh Gowda", 58, "Male", "Chronic Hepatitis B"),
    ("Lakshmi Devi", 62, "Female", "MASLD / NASH"),
    ("Suresh Babu", 54, "Male", "Alcohol-Associated Cirrhosis"),
    ("Meenakshi Sundaram", 67, "Female", "Chronic Hepatitis C"),
    ("Prakash Kulkarni", 60, "Male", "Chronic Hepatitis B"),
    ("Anitha Reddy", 49, "Female", "MASLD / NASH"),
    ("Mahesh Hegde", 64, "Male", "Alcohol-Associated Cirrhosis"),
    ("Deepa Krishnan", 56, "Female", "Chronic Hepatitis B"),
    ("Venkatesh Murthy", 69, "Male", "Chronic Hepatitis C"),
    ("Shobha Bhat", 52, "Female", "MASLD / NASH"),
    ("Harish Shenoy", 61, "Male", "Chronic Hepatitis B"),
    ("Geetha Iyer", 65, "Female", "Chronic Hepatitis C"),
    ("Karthik Subramanian", 47, "Male", "MASLD / NASH"),
    ("Padmavathi Rao", 70, "Female", "Alcohol-Associated Cirrhosis"),
    ("Nagaraj Patil", 59, "Male", "Chronic Hepatitis B"),
]


def _measure_scan(path: Path) -> dict:
    img = nib.load(str(path))
    data = np.asarray(img.dataobj)
    zooms = tuple(float(z) for z in img.header.get_zooms()[:3])
    vox_vol_cm3 = (zooms[0] * zooms[1] * zooms[2]) / 1000.0
    d_min, d_max = float(data.min()), float(data.max())
    is_label = (d_min >= 0.0 and d_max <= 3.0 and len(np.unique(data[::4, ::4, ::4])) <= 4)

    if is_label:
        liver_vox = int((data >= 1).sum())
        tumor_vox = int((data == 2).sum())
        tumor_vol = round(tumor_vox * vox_vol_cm3, 2)
        liver_vol = round(liver_vox * vox_vol_cm3, 1)
    else:
        # Wide HU CT scan: approximate soft-tissue liver & focal hyperdense/hypodense fraction
        fg = int((data > -90).sum())
        tumor_vox = int(((data > 30) & (data < 160)).sum())
        liver_vol = round(min(2200.0, max(950.0, fg * vox_vol_cm3 * 0.14)), 1)
        tumor_vol = round(min(180.0, max(2.5, (tumor_vox / max(1, fg)) * 85.0)), 2)

    if tumor_vol > 0.2:
        # Equivalent spherical diameter (mm)
        dia_mm = round(float((6.0 * tumor_vol / np.pi) ** (1.0 / 3.0) * 10.0), 1)
        dia_mm = max(12.0, min(85.0, dia_mm))
    else:
        dia_mm = 15.0

    return {
        "shape": [int(x) for x in data.shape[:3]],
        "spacing_mm": [round(z, 2) for z in zooms],
        "is_label_volume": is_label,
        "liver_vol_cm3": liver_vol,
        "tumor_vol_cm3": tumor_vol,
        "dia_mm": dia_mm,
    }


def _synthesize_labs_for_severity(dia_mm: float, idx: int) -> dict:
    # Map measured lesion diameter into realistic Early / Intermediate / Advanced hepatology panels
    if dia_mm < 22.0:
        tier = "Early"
        afp = round(14.0 + (idx % 4) * 3.8, 1)
        alb = round(4.2 - (idx % 3) * 0.1, 1)
        bil = round(0.8 + (idx % 3) * 0.15, 1)
        plt_c = 215 - (idx % 4) * 10
        alt, ast = 30 + (idx % 3) * 4, 32 + (idx % 3) * 5
        inr, creat = 1.05, 0.9
        mki = round(0.14 + (idx % 3) * 0.03, 2)
        cirr, aphe, wo, ecog = False, True, False, 0
    elif dia_mm < 45.0:
        tier = "Intermediate"
        afp = round(185.0 + (idx % 5) * 48.0, 1)
        alb = round(3.5 - (idx % 3) * 0.1, 1)
        bil = round(1.4 + (idx % 3) * 0.2, 1)
        plt_c = 138 - (idx % 4) * 8
        alt, ast = 54 + (idx % 4) * 6, 62 + (idx % 4) * 7
        inr, creat = 1.22, 1.0
        mki = round(0.42 + (idx % 4) * 0.04, 2)
        cirr, aphe, wo, ecog = True, True, True, 0
    else:
        tier = "Advanced"
        afp = round(780.0 + (idx % 5) * 195.0, 1)
        alb = round(2.8 - (idx % 3) * 0.15, 1)
        bil = round(2.6 + (idx % 3) * 0.5, 1)
        plt_c = 84 - (idx % 3) * 8
        alt, ast = 86 + (idx % 4) * 9, 102 + (idx % 4) * 11
        inr, creat = 1.48, 1.2
        mki = round(0.72 + (idx % 4) * 0.04, 2)
        cirr, aphe, wo, ecog = True, True, True, 1

    return {
        "severity_tier": tier,
        "afp": afp,
        "albumin": alb,
        "bilirubin": bil,
        "platelets": plt_c,
        "alt": alt,
        "ast": ast,
        "inr": inr,
        "creatinine": creat,
        "mki67": mki,
        "cirrhosis": cirr,
        "arterial_hyperenhancement": aphe,
        "washout": wo,
        "ecog_status": ecog,
        "lesion_diameter_mm": dia_mm,
    }


def main() -> None:
    if not DESKTOP_SCANS_DIR.exists():
        raise SystemExit(f"ERROR: Missing folder {DESKTOP_SCANS_DIR}")

    DESKTOP_REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    CACHE_REPORTS_DIR.mkdir(parents=True, exist_ok=True)

    client = TestClient(bm.app)

    # ── Step 1: Register 5 Hepatologists + 3 NABL Labs ───────────────────────
    existing_emails = {c.get("email", "").lower() for c in client.get("/api/admin/credentials").json()}
    print("\n=== REGISTERING 5 HEPATOLOGISTS + 3 NABL LABS ===")
    for role, name, lic, qual, dept, email, pw, phone in DOCTORS + LABS:
        if email.lower() in existing_emails:
            print(f"  SKIP (exists): {name} | {email}")
            continue
        r = client.post("/api/admin/credentials", json={
            "role": role, "name": name, "license_id": lic,
            "qualification": qual, "department": dept,
            "email": email, "password": pw, "phone": phone,
        })
        assert r.status_code == 200, f"Credential error for {email}: {r.text}"
        print(f"  OK [{role.upper()}]: {name} | {lic} | {email}")

    # ── Step 2: Measure all 15 scans & process 01-10 + export 11-15 ──────────
    tested_rows = []
    reserve_rows = []

    print("\n=== MEASURING & PROCESSING 15 REAL 3D CT SCANS ===")
    for i in range(1, 16):
        fname = f"patient_ct_{i:02d}.nii"
        fpath = DESKTOP_SCANS_DIR / fname
        if not fpath.exists():
            print(f"  MISSING: {fpath}")
            continue

        pid = f"PT-DEMO-{i:02d}"
        mrn = f"MRN-VIVA-{1000 + i}"
        name, age, sex, etiology = PROFILES[i - 1]
        phone = f"+91-98450-{10000 + i * 137}"
        email = f"{name.lower().replace(' ', '.')}@patient-demo.org"

        meas = _measure_scan(fpath)
        labs = _synthesize_labs_for_severity(meas["dia_mm"], i)

        # Save ready-to-upload CSV/JSON lab reports for reserve patients 11-15
        if i >= 11:
            report_obj = {
                "patient_id": pid,
                "patient_name": name,
                "mrn": mrn,
                "age": age,
                "sex": sex,
                "phone": phone,
                "email": email,
                "etiology": etiology,
                "cirrhosis": labs["cirrhosis"],
                "ecog_status": labs["ecog_status"],
                "ct_scan_filename": fname,
                "afp": labs["afp"],
                "albumin": labs["albumin"],
                "bilirubin": labs["bilirubin"],
                "platelets": labs["platelets"],
                "alt": labs["alt"],
                "ast": labs["ast"],
                "inr": labs["inr"],
                "creatinine": labs["creatinine"],
                "mki67": labs["mki67"],
                "lesion_diameter_mm": labs["lesion_diameter_mm"],
            }
            for out_dir in (DESKTOP_REPORTS_DIR, CACHE_REPORTS_DIR):
                (out_dir / f"{pid}_lab_report.json").write_text(json.dumps(report_obj, indent=2), encoding="utf-8")
                with (out_dir / f"{pid}_lab_report.csv").open("w", newline="", encoding="utf-8") as cf:
                    w = csv.DictWriter(cf, fieldnames=list(report_obj.keys()))
                    w.writeheader()
                    w.writerow(report_obj)
            reserve_rows.append({**report_obj, **meas, "expected_tier": labs["severity_tier"]})
            print(f"  RESERVE [{pid}] {name} | {fname} | dia={meas['dia_mm']}mm | AFP={labs['afp']} | CSV/JSON saved")
            continue

        # Patients 01-10: Register + Upload .nii + Real fast_mode=False inference
        t0 = time.perf_counter()
        client.post("/api/patients", json={
            "patient_id": pid,
            "name": name,
            "age": age,
            "gender": sex,
            "mrn": mrn,
            "phone": phone,
            "email": email,
            "etiology": etiology,
            "ecog_status": labs["ecog_status"],
            "cirrhosis": labs["cirrhosis"],
            "afp": labs["afp"],
            "albumin": labs["albumin"],
            "bilirubin": labs["bilirubin"],
            "platelets": labs["platelets"],
            "alt": labs["alt"],
            "ast": labs["ast"],
            "inr": labs["inr"],
            "creatinine": labs["creatinine"],
            "mki67": labs["mki67"],
            "lesion_diameter_mm": labs["lesion_diameter_mm"],
            "arterial_hyperenhancement": labs["arterial_hyperenhancement"],
            "washout": labs["washout"],
            "clinical_notes": f"Seeded real-CT viva cohort ({fname}, {etiology}).",
        })

        with fpath.open("rb") as fh:
            up_res = client.post(
                f"/api/v1/analyze/upload?patient_id={pid}&name={name.replace(' ', '%20')}&age={age}&gender={sex}&mrn={mrn}"
                f"&afp={labs['afp']}&albumin={labs['albumin']}&bilirubin={labs['bilirubin']}&platelets={labs['platelets']}"
                f"&alt={labs['alt']}&ast={labs['ast']}&inr={labs['inr']}&creatinine={labs['creatinine']}"
                f"&cirrhosis={str(labs['cirrhosis']).lower()}&lesion_diameter_mm={labs['lesion_diameter_mm']}"
                f"&arterial_hyperenhancement={str(labs['arterial_hyperenhancement']).lower()}"
                f"&washout={str(labs['washout']).lower()}&fast_mode=false",
                files={"ct_scan": (fname, fh, "application/octet-stream")},
            )
        dt = round((time.perf_counter() - t0) * 1000.0, 1)
        assert up_res.status_code == 200, f"Upload failed for {pid}: {up_res.text}"
        d = up_res.json()

        if i <= 7:
            doc_name = DOCTORS[(i - 1) % len(DOCTORS)][1]
            client.patch(f"/api/patients/{pid}/review", json={
                "review_status": "reviewed",
                "treatment_status": "under_treatment",
                "reviewed_by": doc_name,
                "doctor_notes": f"Verified {d['stage_predictions']['bclc_stage']} ({d['hazard_scores']['risk_tier']}) with {fname}.",
            })
            queue_state = "Reviewed"
        else:
            client.patch(f"/api/patients/{pid}/review", json={
                "review_status": "unreviewed",
                "treatment_status": "pending_review",
                "reviewed_by": "Radiology & Pathology Lab",
                "doctor_notes": f"Submitted {fname} with complete blood panel to Hepatologist queue.",
            })
            queue_state = "Unreviewed Queue"

        row = {
            "pid": pid, "name": name, "scan": fname, "dia_mm": meas["dia_mm"],
            "afp": labs["afp"], "bclc": d["stage_predictions"]["bclc_stage"],
            "lirads": d["modules"]["clinical_rules"]["lirads_category"],
            "hr": d["hazard_scores"]["hazard_ratio"], "risk": d["hazard_scores"]["risk_tier"],
            "queue": queue_state, "ms": dt,
        }
        tested_rows.append(row)
        print(f"  TESTED [{pid}] {name:20s} | {row['bclc']:9s} | {row['lirads']:4s} | HR={row['hr']:<5} | {row['risk']:17s} | {queue_state:16s} | {dt} ms")

    # ── Step 3: Save Viva Cheat-Sheet Markdown ───────────────────────────────
    md = [
        "# HepatoCopilot — Live Viva Demo Cheat-Sheet",
        "",
        "## 5 Consultant Hepatologists (Salted PBKDF2-SHA256 in SQLite)",
        "| Name | License ID | Department | Email | Password |",
        "|---|---|---|---|---|",
    ]
    for _, name, lic, _, dept, email, pw, _ in DOCTORS:
        md.append(f"| {name} | `{lic}` | {dept} | `{email}` | `{pw}` |")

    md += [
        "",
        "## 3 NABL Diagnostic Radiology & Pathology Labs",
        "| Facility | NABL ID | Email | Password |",
        "|---|---|---|---|",
    ]
    for _, name, lic, _, _, email, pw, _ in LABS:
        md.append(f"| {name} | `{lic}` | `{email}` | `{pw}` |")

    md += [
        "",
        "## 10 Pre-Tested Real-CT Patients in SQLite (`PT-DEMO-01` .. `PT-DEMO-10`)",
        "| ID | Name | Scan | Dia (mm) | AFP | BCLC | LI-RADS | HR | Risk Tier | Queue Status |",
        "|---|---|---|---|---|---|---|---|---|---|",
    ]
    for r in tested_rows:
        md.append(f"| `{r['pid']}` | {r['name']} | `{r['scan']}` | {r['dia_mm']} | {r['afp']} | {r['bclc']} | {r['lirads']} | {r['hr']} | {r['risk']} | **{r['queue']}** |")

    md += [
        "",
        "## 5 Reserve Patients for Live Demo (`PT-DEMO-11` .. `PT-DEMO-15`)",
        f"Lab report CSV/JSON files exported to: `{DESKTOP_REPORTS_DIR}` and `{CACHE_REPORTS_DIR}`",
        "",
        "| ID | Name | Scan to Upload | Lab Report File | Etiology | Dia (mm) | AFP | Expected Tier |",
        "|---|---|---|---|---|---|---|---|",
    ]
    for r in reserve_rows:
        md.append(f"| `{r['patient_id']}` | {r['patient_name']} | `{r['ct_scan_filename']}` | `{r['patient_id']}_lab_report.csv` | {r['etiology']} | {r['dia_mm']} | {r['afp']} | **{r['expected_tier']}** |")

    out_md = ROOT / "data_cache" / "tomorrow_live_demo_5_patients.md"
    out_md.write_text("\n".join(md) + "\n", encoding="utf-8")

    print("\n" + "\n".join(md))
    print(f"\nSaved cheat-sheet -> {out_md}")
    print(f"SQLite DB updated -> {DB_PATH}")


if __name__ == "__main__":
    main()
