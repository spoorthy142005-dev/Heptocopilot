"""Fetch open-access metadata/datasets for HepatoCopilot into ignored `data_cache/`.

Downloads only genuinely open, unauthenticated public data:
  1. TCGA-LIHC clinical survival metadata via the official NCI GDC REST API.
  2. UCI HCC Survival dataset (ID 423) archive, extracted to `data_cache/uci_hcc/`.

Documents manual/registration-gated datasets (LiTS 3D CT volumes, TCGA-LIHC RNA-seq).
If remote clinical downloads fail (e.g., offline environment), generates a clearly
labeled `data_cache/SYNTHETIC_SMOKE_ONLY_clinical.csv` solely for pipeline smoke testing.

All outputs live under `data_cache/` (ignored by `.gitignore`).
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import sys
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

ROOT = Path(__file__).resolve().parent.parent
CACHE_DIR = ROOT / "data_cache"
MANIFEST_PATH = CACHE_DIR / "manifest.json"

GDC_CASES_URL = "https://api.gdc.cancer.gov/cases"
UCI_HCC_ZIP_URL = "https://archive.ics.uci.edu/static/public/423/hcc+survival.zip"

MANUAL_DATASETS = [
    {
        "name": "LiTS (Liver Tumor Segmentation Benchmark)",
        "type": "3D CT volumes (.nii.gz) + liver/tumor masks",
        "access": "Registration / portal download required (manual)",
        "sources": [
            "https://competitions.codalab.org/competitions/17094",
            "https://www.kaggle.com/datasets/andrewmvd/liver-tumor-segmentation",
        ],
        "expected_local_path": "dataset/images/ & dataset/labels/ (for models/nnunet_pipeline.py)",
    },
    {
        "name": "TCGA-LIHC RNA-Seq / Mutation Profiles",
        "type": "Genomic expression/mutation TSV/CSV matrices",
        "access": "Open/controlled via NCI GDC Data Portal (manual cohort manifest recommended for bulk GB downloads)",
        "sources": ["https://portal.gdc.cancer.gov/projects/TCGA-LIHC"],
        "expected_local_path": "data_cache/tcga_lihc_genomics.tsv (optional input for backend/genomic_loader.py)",
    },
]


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def fetch_tcga_lihc_clinical(out_csv: Path, max_cases: int = 500, timeout: int = 20) -> Dict[str, Any]:
    """Query NCI GDC open-access API for TCGA-LIHC clinical & survival fields."""
    fields = ",".join([
        "submitter_id",
        "demographic.vital_status",
        "demographic.days_to_death",
        "demographic.age_at_index",
        "demographic.gender",
        "diagnoses.days_to_last_follow_up",
        "diagnoses.ajcc_pathologic_stage",
        "diagnoses.tumor_grade",
    ])
    filters = json.dumps({
        "op": "=",
        "content": {"field": "project.project_id", "value": "TCGA-LIHC"},
    })
    params = urllib.parse.urlencode({
        "filters": filters,
        "fields": fields,
        "format": "JSON",
        "size": str(max_cases),
    })
    url = f"{GDC_CASES_URL}?{params}"
    req = urllib.request.Request(url, headers={"User-Agent": "HepatoCopilot-DatasetFetcher/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        payload = json.loads(resp.read().decode("utf-8"))

    hits = payload.get("data", {}).get("hits", [])
    rows: List[Dict[str, Any]] = []
    for case in hits:
        demo = case.get("demographic") or {}
        diags = case.get("diagnoses") or [{}]
        diag = diags[0] if diags else {}
        vital = str(demo.get("vital_status") or "").strip().lower()
        event = 1 if vital == "dead" else (0 if vital == "alive" else "")
        days_death = demo.get("days_to_death")
        days_fu = diag.get("days_to_last_follow_up")
        duration_days = days_death if event == 1 and days_death is not None else days_fu
        rows.append({
            "case_id": case.get("submitter_id", ""),
            "age": demo.get("age_at_index", ""),
            "gender": demo.get("gender", ""),
            "vital_status": demo.get("vital_status", ""),
            "event": event,
            "duration_days": duration_days if duration_days is not None else "",
            "duration_months": round(float(duration_days) / 30.4375, 2) if duration_days is not None else "",
            "ajcc_stage": diag.get("ajcc_pathologic_stage", ""),
            "tumor_grade": diag.get("tumor_grade", ""),
        })

    out_csv.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = [
        "case_id", "age", "gender", "vital_status", "event",
        "duration_days", "duration_months", "ajcc_stage", "tumor_grade",
    ]
    with out_csv.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)

    valid_survival = sum(1 for r in rows if r["event"] in (0, 1) and r["duration_months"] != "" and float(r["duration_months"]) > 0)
    return {
        "name": "TCGA-LIHC Clinical Survival Metadata (NCI GDC Open API)",
        "source": "GDC_TCGA_LIHC",
        "status": "downloaded",
        "url": url,
        "path": str(out_csv.relative_to(ROOT)),
        "rows": len(rows),
        "valid_survival_rows": valid_survival,
        "bytes": out_csv.stat().st_size,
        "sha256": sha256_file(out_csv),
    }


def fetch_uci_hcc(out_dir: Path, timeout: int = 25) -> Dict[str, Any]:
    """Download and extract the open UCI HCC Survival dataset (ID 423)."""
    req = urllib.request.Request(UCI_HCC_ZIP_URL, headers={"User-Agent": "HepatoCopilot-DatasetFetcher/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        data = resp.read()

    out_dir.mkdir(parents=True, exist_ok=True)
    extracted: List[Dict[str, Any]] = []
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        for member in zf.infolist():
            if member.is_dir():
                continue
            target = (out_dir / Path(member.filename).name).resolve()
            if not str(target).startswith(str(out_dir.resolve())):
                continue
            target.write_bytes(zf.read(member))
            extracted.append({
                "file": str(target.relative_to(ROOT)),
                "bytes": target.stat().st_size,
                "sha256": sha256_file(target),
            })

    return {
        "name": "UCI HCC Survival Dataset (ID 423)",
        "source": "UCI_HCC",
        "status": "downloaded",
        "url": UCI_HCC_ZIP_URL,
        "archive_bytes": len(data),
        "archive_sha256": hashlib.sha256(data).hexdigest(),
        "extracted_files": extracted,
    }


def generate_synthetic_smoke_csv(out_csv: Path, n_rows: int = 60) -> Dict[str, Any]:
    """Generate a clearly labeled synthetic CSV ONLY when real datasets cannot be fetched."""
    import random
    rng = random.Random(42)
    out_csv.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = [
        "case_id", "age", "afp", "alt", "ast", "albumin", "bilirubin",
        "platelets", "inr", "creatinine", "hbv_positive", "hcv_positive",
        "cirrhosis", "duration_months", "event", "data_origin",
    ]
    with out_csv.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fieldnames)
        w.writeheader()
        for i in range(n_rows):
            afp = round(rng.expovariate(1 / 120.0), 2)
            alb = round(max(1.8, min(5.0, rng.gauss(3.6, 0.55))), 2)
            bil = round(max(0.3, min(10.0, rng.expovariate(1 / 1.4))), 2)
            event = 1 if (afp > 150 or alb < 3.2 or bil > 2.0 or rng.random() < 0.35) else 0
            dur = round(max(1.0, min(60.0, rng.gauss(18 if event else 38, 10))), 2)
            w.writerow({
                "case_id": f"SYNTH-{i+1:03d}",
                "age": round(max(25, min(85, rng.gauss(59, 11))), 1),
                "afp": afp,
                "alt": round(max(10, rng.expovariate(1 / 45.0)), 1),
                "ast": round(max(12, rng.expovariate(1 / 50.0)), 1),
                "albumin": alb,
                "bilirubin": bil,
                "platelets": round(max(35, min(420, rng.gauss(170, 70))), 1),
                "inr": round(max(0.9, min(3.0, rng.gauss(1.2, 0.25))), 2),
                "creatinine": round(max(0.5, min(3.0, rng.gauss(1.0, 0.3))), 2),
                "hbv_positive": 1 if rng.random() < 0.3 else 0,
                "hcv_positive": 1 if rng.random() < 0.25 else 0,
                "cirrhosis": 1 if rng.random() < 0.55 else 0,
                "duration_months": dur,
                "event": event,
                "data_origin": "SYNTHETIC_SMOKE_ONLY",
            })

    return {
        "name": "SYNTHETIC_SMOKE_ONLY Clinical Table",
        "source": "SYNTHETIC_SMOKE_ONLY",
        "status": "synthetic_fallback",
        "path": str(out_csv.relative_to(ROOT)),
        "rows": n_rows,
        "bytes": out_csv.stat().st_size,
        "sha256": sha256_file(out_csv),
        "warning": "NOT REAL CLINICAL DATA. Pipeline smoke testing only.",
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache-dir", default=str(CACHE_DIR))
    parser.add_argument("--skip-network", action="store_true", help="Skip remote downloads and test offline path")
    parser.add_argument("--max-cases", type=int, default=500)
    args = parser.parse_args()

    cache_dir = Path(args.cache_dir).resolve()
    cache_dir.mkdir(parents=True, exist_ok=True)
    datasets: List[Dict[str, Any]] = []
    any_real_downloaded = False

    if not args.skip_network:
        # 1. NCI GDC TCGA-LIHC open clinical metadata
        try:
            tcga_info = fetch_tcga_lihc_clinical(cache_dir / "tcga_lihc_clinical.csv", max_cases=args.max_cases)
            datasets.append(tcga_info)
            any_real_downloaded = True
            print(f"[OK] Downloaded TCGA-LIHC clinical metadata: {tcga_info['rows']} cases ({tcga_info['valid_survival_rows']} valid survival rows)")
        except Exception as exc:
            datasets.append({
                "name": "TCGA-LIHC Clinical Survival Metadata (NCI GDC Open API)",
                "source": "GDC_TCGA_LIHC",
                "status": "download_failed",
                "error": str(exc),
            })
            print(f"[WARN] TCGA-LIHC download failed: {exc}")

        # 2. UCI HCC Survival dataset
        try:
            uci_info = fetch_uci_hcc(cache_dir / "uci_hcc")
            datasets.append(uci_info)
            any_real_downloaded = True
            print(f"[OK] Downloaded UCI HCC Survival: {len(uci_info['extracted_files'])} extracted files")
        except Exception as exc:
            datasets.append({
                "name": "UCI HCC Survival Dataset (ID 423)",
                "source": "UCI_HCC",
                "status": "download_failed",
                "error": str(exc),
            })
            print(f"[WARN] UCI HCC download failed: {exc}")

    # 3. Synthetic smoke fallback ONLY if no real clinical files exist
    if not any_real_downloaded and not (cache_dir / "tcga_lihc_clinical.csv").exists():
        synth_info = generate_synthetic_smoke_csv(cache_dir / "SYNTHETIC_SMOKE_ONLY_clinical.csv")
        datasets.append(synth_info)
        print(f"[FALLBACK] Generated SYNTHETIC_SMOKE_ONLY sample: {synth_info['rows']} rows")

    manifest = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "cache_dir": str(cache_dir.relative_to(ROOT)) if cache_dir.is_relative_to(ROOT) else str(cache_dir),
        "datasets": datasets,
        "manual_or_gated_datasets": MANUAL_DATASETS,
    }
    manifest_path = cache_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"[OK] Wrote manifest: {manifest_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

