"""Fetch open-access metadata/datasets & discover gated assets for HepatoCopilot.

Downloads only genuinely open, unauthenticated public data into ignored `data_cache/`:
  1. TCGA-LIHC clinical survival & demographic metadata via NCI GDC REST API
     (queries `demographic.sex_at_birth` to resolve the removed `demographic.gender` field,
     plus race, ethnicity, TNM, tumor grade, Child-Pugh, Ishak fibrosis, recurrence).
  2. UCI HCC Survival dataset (ID 423) archive, extracted to `data_cache/uci_hcc/`.
  3. Optional GDC open-access genomics metadata discovery (file counts only; does not
     download multi-GB bulk RNA-seq/mutation files automatically).
  4. Optional Kaggle CLI / public mirror hooks for LiTS 3D CT volumes (pass `--download-lits`
     to attempt download; otherwise records `manual_pending` or `auth_required`).

Never generates synthetic training rows. All outputs live under ignored `data_cache/`.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import os
import shutil
import subprocess
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

ROOT = Path(__file__).resolve().parent.parent
CACHE_DIR = ROOT / "data_cache"

GDC_CASES_URL = "https://api.gdc.cancer.gov/cases"
GDC_FILES_URL = "https://api.gdc.cancer.gov/files"
UCI_HCC_ZIP_URL = "https://archive.ics.uci.edu/static/public/423/hcc+survival.zip"
KAGGLE_LITS_SLUG = "andrewmvd/liver-tumor-segmentation"

LITS_PUBLIC_MIRRORS = [
    {"name": "Kaggle LiTS Mirror", "url": f"https://www.kaggle.com/datasets/{KAGGLE_LITS_SLUG}", "auth": "Kaggle API token required"},
    {"name": "CADS-Dataset (0004_lits)", "url": "https://github.com/murra/CADS", "auth": "Public mirror / manual download"},
    {"name": "Zenodo / LiTS Challenge", "url": "https://competitions.codalab.org/competitions/17094", "auth": "Registration required"},
]


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _gdc_get_json(url: str, timeout: int = 25) -> Dict[str, Any]:
    req = urllib.request.Request(url, headers={"User-Agent": "HepatoCopilot-DatasetFetcher/1.1"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def fetch_tcga_lihc_clinical(out_csv: Path, max_cases: int = 500, timeout: int = 25) -> Dict[str, Any]:
    """Query NCI GDC open-access API for expanded TCGA-LIHC clinical & demographic fields."""
    fields = ",".join([
        "submitter_id",
        "demographic.vital_status",
        "demographic.days_to_death",
        "demographic.age_at_index",
        "demographic.sex_at_birth",
        "demographic.race",
        "demographic.ethnicity",
        "diagnoses.days_to_last_follow_up",
        "diagnoses.days_to_recurrence",
        "diagnoses.ajcc_pathologic_stage",
        "diagnoses.ajcc_pathologic_t",
        "diagnoses.ajcc_pathologic_n",
        "diagnoses.ajcc_pathologic_m",
        "diagnoses.tumor_grade",
        "diagnoses.primary_diagnosis",
        "diagnoses.child_pugh_classification",
        "diagnoses.ishak_fibrosis_score",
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
    payload = _gdc_get_json(url, timeout=timeout)

    hits = sorted(payload.get("data", {}).get("hits", []), key=lambda c: c.get("submitter_id", ""))
    rows: List[Dict[str, Any]] = []
    for case in hits:
        demo = case.get("demographic") or {}
        diags = case.get("diagnoses") or [{}]

        def _first_nonempty(key: str) -> Any:
            for d in diags:
                val = (d or {}).get(key)
                if val not in (None, ""):
                    return val
            return ""

        fu_candidates = [
            float(d["days_to_last_follow_up"])
            for d in diags
            if (d or {}).get("days_to_last_follow_up") not in (None, "")
        ]
        vital = str(demo.get("vital_status") or "").strip().lower()
        event = 1 if vital == "dead" else (0 if vital == "alive" else "")
        days_death = demo.get("days_to_death")
        days_fu = max(fu_candidates) if fu_candidates else None
        duration_days = days_death if event == 1 and days_death is not None else days_fu
        sex_val = demo.get("sex_at_birth") or demo.get("gender") or ""
        rows.append({
            "case_id": case.get("submitter_id", ""),
            "age": demo.get("age_at_index", ""),
            "gender": sex_val,  # populated from demographic.sex_at_birth
            "race": demo.get("race", ""),
            "ethnicity": demo.get("ethnicity", ""),
            "vital_status": demo.get("vital_status", ""),
            "event": event,
            "duration_days": duration_days if duration_days is not None else "",
            "duration_months": round(float(duration_days) / 30.4375, 2) if duration_days is not None else "",
            "days_to_recurrence": _first_nonempty("days_to_recurrence"),
            "ajcc_stage": _first_nonempty("ajcc_pathologic_stage"),
            "ajcc_t": _first_nonempty("ajcc_pathologic_t"),
            "ajcc_n": _first_nonempty("ajcc_pathologic_n"),
            "ajcc_m": _first_nonempty("ajcc_pathologic_m"),
            "tumor_grade": _first_nonempty("tumor_grade"),
            "primary_diagnosis": _first_nonempty("primary_diagnosis"),
            "child_pugh": _first_nonempty("child_pugh_classification"),
            "ishak_fibrosis_score": _first_nonempty("ishak_fibrosis_score"),
        })

    out_csv.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = [
        "case_id", "age", "gender", "race", "ethnicity", "vital_status", "event",
        "duration_days", "duration_months", "days_to_recurrence", "ajcc_stage",
        "ajcc_t", "ajcc_n", "ajcc_m", "tumor_grade", "primary_diagnosis",
        "child_pugh", "ishak_fibrosis_score",
    ]
    with out_csv.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)

    valid_survival = sum(1 for r in rows if r["event"] in (0, 1) and r["duration_months"] != "" and float(r["duration_months"]) > 0)
    non_missing_gender = sum(1 for r in rows if str(r["gender"]).strip() != "")
    return {
        "name": "TCGA-LIHC Clinical Survival & Demographics (NCI GDC Open API)",
        "source": "GDC_TCGA_LIHC",
        "status": "downloaded",
        "url": url,
        "path": str(out_csv.relative_to(ROOT)),
        "rows": len(rows),
        "valid_survival_rows": valid_survival,
        "non_missing_gender_rows": non_missing_gender,
        "bytes": out_csv.stat().st_size,
        "sha256": sha256_file(out_csv),
    }


def fetch_uci_hcc(out_dir: Path, timeout: int = 25) -> Dict[str, Any]:
    """Download and extract the open UCI HCC Survival dataset (ID 423)."""
    req = urllib.request.Request(UCI_HCC_ZIP_URL, headers={"User-Agent": "HepatoCopilot-DatasetFetcher/1.1"})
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


def discover_tcga_genomics(cache_dir: Path, skip_network: bool = False) -> Dict[str, Any]:
    """Discover local or open-access GDC TCGA-LIHC RNA-seq / mutation matrix availability."""
    local_candidates = [
        cache_dir / "tcga_lihc_genomics.tsv",
        cache_dir / "tcga_lihc_genomics.csv",
        cache_dir / "genomics" / "tcga_lihc_genomics.tsv",
    ]
    for cand in local_candidates:
        if cand.exists():
            return {
                "name": "TCGA-LIHC Genomic Profiles (RNA-Seq / Mutation Matrix)",
                "source": "GDC_TCGA_LIHC_GENOMICS",
                "status": "downloaded",
                "path": str(cand.relative_to(ROOT)),
                "bytes": cand.stat().st_size,
                "sha256": sha256_file(cand),
            }

    gdc_counts: Dict[str, int] = {}
    if not skip_network:
        try:
            for label, data_type in (
                ("rna_seq_star_counts", "Gene Expression Quantification"),
                ("masked_somatic_mutation", "Masked Somatic Mutation"),
            ):
                filt = json.dumps({
                    "op": "and",
                    "content": [
                        {"op": "=", "content": {"field": "cases.project.project_id", "value": "TCGA-LIHC"}},
                        {"op": "=", "content": {"field": "access", "value": "open"}},
                        {"op": "=", "content": {"field": "data_type", "value": data_type}},
                    ],
                })
                params = urllib.parse.urlencode({"filters": filt, "size": "1", "format": "JSON"})
                res = _gdc_get_json(f"{GDC_FILES_URL}?{params}", timeout=20)
                gdc_counts[label] = int(res.get("data", {}).get("pagination", {}).get("total", 0))
        except Exception as exc:
            gdc_counts["query_error"] = str(exc)  # type: ignore[assignment]

    return {
        "name": "TCGA-LIHC Genomic Profiles (RNA-Seq / Mutation Matrix)",
        "source": "GDC_TCGA_LIHC_GENOMICS",
        "status": "manual_pending",
        "expected_local_path": "data_cache/tcga_lihc_genomics.tsv",
        "portal_url": "https://portal.gdc.cancer.gov/projects/TCGA-LIHC",
        "gdc_open_file_counts": gdc_counts,
        "note": "Metadata discovered only; bulk multi-GB RNA-seq/MAF files are not auto-downloaded.",
    }


def check_or_download_lits(cache_dir: Path, download_lits: bool = False) -> Dict[str, Any]:
    """Inspect local LiTS volume availability and optionally invoke Kaggle CLI."""
    img_dir = ROOT / "dataset" / "images"
    lbl_dir = ROOT / "dataset" / "labels"
    local_images = list(img_dir.glob("*.nii*")) if img_dir.exists() else []
    local_labels = list(lbl_dir.glob("*.nii*")) if lbl_dir.exists() else []
    if local_images:
        return {
            "name": "LiTS (Liver Tumor Segmentation Benchmark)",
            "source": "LITS",
            "status": "downloaded",
            "local_image_count": len(local_images),
            "local_label_count": len(local_labels),
            "mirrors": LITS_PUBLIC_MIRRORS,
        }

    kaggle_bin = shutil.which("kaggle")
    has_kaggle_pkg = False
    try:
        import importlib.util
        has_kaggle_pkg = bool(importlib.util.find_spec("kaggle"))
    except Exception:
        has_kaggle_pkg = False

    has_creds = (
        (Path.home() / ".kaggle" / "kaggle.json").exists()
        or bool(os.getenv("KAGGLE_USERNAME") and os.getenv("KAGGLE_KEY"))
        or bool(os.getenv("KAGGLE_API_TOKEN"))
    )

    if download_lits:
        if not has_creds:
            return {
                "name": "LiTS (Liver Tumor Segmentation Benchmark)",
                "source": "LITS",
                "status": "auth_required",
                "note": "Kaggle credentials missing. Configure ~/.kaggle/kaggle.json or KAGGLE_API_TOKEN.",
                "mirrors": LITS_PUBLIC_MIRRORS,
            }
        lits_out = cache_dir / "lits_raw"
        lits_out.mkdir(parents=True, exist_ok=True)
        cmd = [kaggle_bin, "datasets", "download", "-d", KAGGLE_LITS_SLUG, "-p", str(lits_out), "--unzip"] if kaggle_bin else [
            os.sys.executable, "-m", "kaggle", "datasets", "download", "-d", KAGGLE_LITS_SLUG, "-p", str(lits_out), "--unzip"
        ]
        if kaggle_bin or has_kaggle_pkg:
            try:
                subprocess.run(cmd, check=True)
                return {
                    "name": "LiTS (Liver Tumor Segmentation Benchmark)",
                    "source": "LITS",
                    "status": "downloaded",
                    "path": str(lits_out.relative_to(ROOT)),
                    "mirrors": LITS_PUBLIC_MIRRORS,
                }
            except subprocess.CalledProcessError as exc:
                return {
                    "name": "LiTS (Liver Tumor Segmentation Benchmark)",
                    "source": "LITS",
                    "status": "auth_required",
                    "error": f"Kaggle download command exited {exc.returncode}.",
                    "mirrors": LITS_PUBLIC_MIRRORS,
                }

    return {
        "name": "LiTS (Liver Tumor Segmentation Benchmark)",
        "source": "LITS",
        "status": "auth_required" if not has_creds else "manual_pending",
        "kaggle_cli_on_path": bool(kaggle_bin),
        "kaggle_python_package": has_kaggle_pkg,
        "kaggle_credentials_detected": has_creds,
        "expected_local_path": "dataset/images/ & dataset/labels/ (for models/nnunet_pipeline.py)",
        "download_command_hint": "python scripts/fetch_datasets.py --download-lits",
        "mirrors": LITS_PUBLIC_MIRRORS,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache-dir", default=str(CACHE_DIR))
    parser.add_argument("--skip-network", action="store_true", help="Skip remote downloads")
    parser.add_argument("--download-lits", action="store_true", help="Attempt multi-GB LiTS download via Kaggle CLI")
    parser.add_argument("--max-cases", type=int, default=500)
    args = parser.parse_args()

    cache_dir = Path(args.cache_dir).resolve()
    cache_dir.mkdir(parents=True, exist_ok=True)
    datasets: List[Dict[str, Any]] = []

    if not args.skip_network:
        # 1. NCI GDC TCGA-LIHC expanded clinical metadata
        try:
            tcga_info = fetch_tcga_lihc_clinical(cache_dir / "tcga_lihc_clinical.csv", max_cases=args.max_cases)
            datasets.append(tcga_info)
            print(
                f"[OK] Downloaded TCGA-LIHC clinical metadata: {tcga_info['rows']} cases "
                f"({tcga_info['valid_survival_rows']} valid survival, {tcga_info['non_missing_gender_rows']} non-missing sex_at_birth)"
            )
        except Exception as exc:
            datasets.append({
                "name": "TCGA-LIHC Clinical Survival & Demographics (NCI GDC Open API)",
                "source": "GDC_TCGA_LIHC",
                "status": "manual_pending",
                "error": str(exc),
            })
            print(f"[WARN] TCGA-LIHC download failed: {exc}")

        # 2. UCI HCC Survival dataset
        try:
            uci_info = fetch_uci_hcc(cache_dir / "uci_hcc")
            datasets.append(uci_info)
            print(f"[OK] Downloaded UCI HCC Survival: {len(uci_info['extracted_files'])} extracted files")
        except Exception as exc:
            datasets.append({
                "name": "UCI HCC Survival Dataset (ID 423)",
                "source": "UCI_HCC",
                "status": "manual_pending",
                "error": str(exc),
            })
            print(f"[WARN] UCI HCC download failed: {exc}")
    else:
        for label, src, rel in (
            ("TCGA-LIHC Clinical Survival & Demographics (NCI GDC Open API)", "GDC_TCGA_LIHC", cache_dir / "tcga_lihc_clinical.csv"),
            ("UCI HCC Survival Dataset (ID 423)", "UCI_HCC", cache_dir / "uci_hcc" / "hcc-data.txt"),
        ):
            datasets.append({
                "name": label,
                "source": src,
                "status": "downloaded" if rel.exists() else "manual_pending",
                "path": str(rel.relative_to(ROOT)) if rel.exists() else None,
            })

    # 3. Genomics TSV discovery (metadata only)
    genomics_info = discover_tcga_genomics(cache_dir, skip_network=args.skip_network)
    datasets.append(genomics_info)
    print(f"[{genomics_info['status'].upper()}] TCGA-LIHC genomics: {genomics_info.get('gdc_open_file_counts', genomics_info.get('path'))}")

    # 4. LiTS availability / optional Kaggle hook
    lits_info = check_or_download_lits(cache_dir, download_lits=args.download_lits)
    datasets.append(lits_info)
    print(f"[{lits_info['status'].upper()}] LiTS 3D CT volumes (kaggle_creds={lits_info.get('kaggle_credentials_detected')})")

    manifest = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "synthetic_rows_generated": 0,
        "cache_dir": str(cache_dir.relative_to(ROOT)) if cache_dir.is_relative_to(ROOT) else str(cache_dir),
        "datasets": datasets,
    }
    manifest_path = cache_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"[OK] Wrote manifest: {manifest_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
