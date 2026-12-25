"""Reproducibility, Leakage-Free Split & Bias Audit for HepatoCopilot Clinical Cohorts.

Reads ONLY the real downloaded cohorts in `data_cache/` (does NOT fabricate synthetic rows):
  1. `data_cache/tcga_lihc_clinical.csv` (NCI GDC open-access TCGA-LIHC metadata)
  2. `data_cache/uci_hcc/hcc-data.txt`   (UCI HCC Survival Dataset, ID 423)

Writes (ignored by `.gitignore`):
  - `data_cache/splits_audit.json` — leakage-free stratified 70/15/15 split counts,
    overlap checks, SHA-256 checksums, and platelet unit normalization summary.
  - `data_cache/bias_audit.json`   — per-column missingness and subgroup/event balance
    (age bands, gender/sex, stage/grade, cirrhosis, viral hepatitis status).
"""

from __future__ import annotations

import csv
import hashlib
import json
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from sklearn.model_selection import train_test_split

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in __import__("sys").path:
    __import__("sys").path.insert(0, str(ROOT))

from backend.genomic_loader import extract_missingness_indicators, normalize_platelet_units

CACHE_DIR = ROOT / "data_cache"
PREPARED_DIR = CACHE_DIR / "prepared"
TCGA_CSV = CACHE_DIR / "tcga_lihc_clinical.csv"
UCI_DATA = CACHE_DIR / "uci_hcc" / "hcc-data.txt"
SPLITS_OUT = CACHE_DIR / "splits_audit.json"
BIAS_OUT = CACHE_DIR / "bias_audit.json"

# Verified 0-indexed column map from data_cache/uci_hcc/hcc-description.txt
UCI_COLS: Dict[str, int] = {
    "gender": 0,       # 1=Male, 0=Female
    "hbsag": 3,        # 1=Yes, 0=No
    "hcvab": 6,        # 1=Yes, 0=No
    "cirrhosis": 7,    # 1=Yes, 0=No
    "age": 23,
    "inr": 29,
    "afp": 30,
    "platelets": 34,
    "albumin": 35,
    "total_bilirubin": 36,
    "alt": 37,
    "ast": 38,
    "survival_1yr": 49,  # 1=lives, 0=dies within 1 year
}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def sha256_ids(ids: List[str]) -> str:
    return hashlib.sha256("\n".join(sorted(ids)).encode("utf-8")).hexdigest()


def age_band(val: Any) -> str:
    try:
        a = float(val)
    except (TypeError, ValueError):
        return "Missing"
    if a < 50:
        return "<50"
    if a < 65:
        return "50-64"
    return ">=65"


def simplify_ajcc_stage(raw: str) -> str:
    s = (raw or "").strip().lower()
    if not s:
        return "Missing"
    if s.startswith("stage iv"):
        return "Stage IV"
    if s.startswith("stage iii"):
        return "Stage III"
    if s.startswith("stage ii"):
        return "Stage II"
    if s.startswith("stage i"):
        return "Stage I"
    return raw.strip()


def stratified_70_15_15(ids: List[str], labels: List[int], seed: int = 42) -> Dict[str, Any]:
    """Create a deterministic, leakage-free stratified 70/15/15 train/val/test split."""
    idx = np.arange(len(ids))
    y = np.asarray(labels, dtype=int)
    tr_idx, tmp_idx = train_test_split(idx, test_size=0.30, random_state=seed, stratify=y)
    va_idx, te_idx = train_test_split(tmp_idx, test_size=0.50, random_state=seed, stratify=y[tmp_idx])

    split_ids = {
        "train": [ids[i] for i in tr_idx],
        "val": [ids[i] for i in va_idx],
        "test": [ids[i] for i in te_idx],
    }
    split_labels = {
        "train": [int(y[i]) for i in tr_idx],
        "val": [int(y[i]) for i in va_idx],
        "test": [int(y[i]) for i in te_idx],
    }

    s_tr, s_va, s_te = set(split_ids["train"]), set(split_ids["val"]), set(split_ids["test"])
    overlap = {
        "train_val": len(s_tr & s_va),
        "train_test": len(s_tr & s_te),
        "val_test": len(s_va & s_te),
    }

    counts = {}
    for k in ("train", "val", "test"):
        ys = split_labels[k]
        ev_pos = sum(ys)
        counts[k] = {
            "n": len(ys),
            "event_1_count": ev_pos,
            "event_0_count": len(ys) - ev_pos,
            "event_1_rate": round(ev_pos / len(ys), 4) if ys else 0.0,
            "ids_sha256": sha256_ids(split_ids[k]),
        }

    return {
        "seed": seed,
        "strategy": "stratified_70_15_15",
        "splits": counts,
        "overlap_check": overlap,
        "leakage_free": all(v == 0 for v in overlap.values()),
    }


def _subgroup_event_stats(records: List[Dict[str, Any]], group_key: str) -> Dict[str, Dict[str, Any]]:
    grouped: Dict[str, List[int]] = defaultdict(list)
    for rec in records:
        grouped[str(rec[group_key])].append(int(rec["event"]))
    stats: Dict[str, Dict[str, Any]] = {}
    for g in sorted(grouped.keys()):
        ys = grouped[g]
        pos = sum(ys)
        stats[g] = {
            "n": len(ys),
            "event_1_count": pos,
            "event_0_count": len(ys) - pos,
            "event_1_rate": round(pos / len(ys), 4) if ys else 0.0,
        }
    return stats


def audit_tcga(csv_path: Path) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    with csv_path.open("r", encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))

    fieldnames = list(rows[0].keys()) if rows else []
    missingness = {}
    for col in fieldnames:
        miss = sum(1 for r in rows if str(r.get(col) or "").strip() == "")
        missingness[col] = {
            "missing_count": miss,
            "total": len(rows),
            "missing_pct": round(100.0 * miss / len(rows), 2) if rows else 0.0,
        }

    case_ids = [r.get("case_id", "").strip() for r in rows]
    dup_ids = len(case_ids) - len(set(case_ids))

    valid_records: List[Dict[str, Any]] = []
    durations: List[float] = []
    for r in rows:
        ev = str(r.get("event") or "").strip()
        dur_s = str(r.get("duration_months") or "").strip()
        if ev not in ("0", "1") or not dur_s:
            continue
        dur = float(dur_s)
        if dur <= 0:
            continue
        durations.append(dur)
        valid_records.append({
            "case_id": r["case_id"].strip(),
            "event": int(ev),
            "duration_months": dur,
            "age_band": age_band(r.get("age")),
            "gender": str(r.get("gender") or "").strip() or "Missing",
            "ajcc_stage_group": simplify_ajcc_stage(r.get("ajcc_stage", "")),
            "tumor_grade": str(r.get("tumor_grade") or "").strip() or "Missing",
        })

    ids = [rec["case_id"] for rec in valid_records]
    labels = [rec["event"] for rec in valid_records]
    split_info = stratified_70_15_15(ids, labels, seed=42)

    dur_arr = np.asarray(durations, dtype=np.float64) if durations else np.array([0.0])
    splits_summary = {
        "source": "GDC_TCGA_LIHC",
        "file": str(csv_path.relative_to(ROOT)),
        "file_sha256": sha256_file(csv_path),
        "total_rows": len(rows),
        "unique_case_ids": len(set(case_ids)),
        "duplicate_case_ids": dup_ids,
        "valid_survival_rows": len(valid_records),
        "excluded_missing_or_nonpositive_survival": len(rows) - len(valid_records),
        "duration_months_summary": {
            "min": round(float(dur_arr.min()), 2),
            "median": round(float(np.median(dur_arr)), 2),
            "max": round(float(dur_arr.max()), 2),
        },
        **split_info,
    }

    bias_summary = {
        "source": "GDC_TCGA_LIHC",
        "event_definition": "1=Dead, 0=Alive (censored)",
        "total_rows_missingness": missingness,
        "valid_survival_n": len(valid_records),
        "overall_event_1_rate": round(sum(labels) / len(labels), 4) if labels else 0.0,
        "subgroups": {
            "age_band": _subgroup_event_stats(valid_records, "age_band"),
            "gender": _subgroup_event_stats(valid_records, "gender"),
            "ajcc_stage_group": _subgroup_event_stats(valid_records, "ajcc_stage_group"),
            "tumor_grade": _subgroup_event_stats(valid_records, "tumor_grade"),
        },
        "notes": [],
    }
    PREPARED_DIR.mkdir(parents=True, exist_ok=True)
    ind_rows = []
    ind_totals: Counter = Counter()
    for r in rows:
        ind = extract_missingness_indicators(r)
        for k in ("ajcc_stage_missing", "tumor_grade_missing", "gender_missing", "duration_missing"):
            ind_totals[k] += ind[k]
        ind_rows.append({
            "case_id": r.get("case_id", ""),
            "age": r.get("age", ""),
            "gender": r.get("gender", ""),
            "event": r.get("event", ""),
            "duration_months": r.get("duration_months", ""),
            "ajcc_stage": r.get("ajcc_stage", ""),
            "tumor_grade": r.get("tumor_grade", ""),
            "ajcc_stage_missing": ind["ajcc_stage_missing"],
            "tumor_grade_missing": ind["tumor_grade_missing"],
            "gender_missing": ind["gender_missing"],
            "duration_missing": ind["duration_missing"],
        })
    tcga_ind_path = PREPARED_DIR / "tcga_lihc_indicators.csv"
    with tcga_ind_path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(ind_rows[0].keys()))
        w.writeheader()
        w.writerows(ind_rows)

    bias_summary["missingness_indicators"] = {
        "prepared_csv": str(tcga_ind_path.relative_to(ROOT)),
        "indicator_counts": dict(ind_totals),
    }

    if missingness.get("gender", {}).get("missing_pct", 0.0) == 100.0:
        bias_summary["notes"].append(
            "All TCGA-LIHC gender values are empty in the downloaded GDC query response "
            "(query demographic.sex_at_birth via scripts/fetch_datasets.py)."
        )

    return splits_summary, bias_summary


def _is_missing_uci(val: str) -> bool:
    return val.strip() in ("", "?", "NA", "nan")


def audit_uci_hcc(data_path: Path) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    with data_path.open("r", encoding="utf-8-sig", newline="") as f:
        rows = [r for r in csv.reader(f) if r]

    row_fps = [hashlib.sha256(",".join(r).encode("utf-8")).hexdigest() for r in rows]
    dup_rows = len(row_fps) - len(set(row_fps))

    missingness: Dict[str, Any] = {}
    for name, idx in UCI_COLS.items():
        miss = sum(1 for r in rows if idx >= len(r) or _is_missing_uci(r[idx]))
        missingness[name] = {
            "col_index": idx,
            "missing_count": miss,
            "total": len(rows),
            "missing_pct": round(100.0 * miss / len(rows), 2) if rows else 0.0,
        }

    # Platelet unit normalization audit (col 34)
    raw_plt: List[float] = []
    norm_plt: List[float] = []
    scaled_count = 0
    already_k_count = 0
    low_outlier_lt_10k = 0
    high_outlier_gt_1000k = 0
    for r in rows:
        if len(r) <= UCI_COLS["platelets"] or _is_missing_uci(r[UCI_COLS["platelets"]]):
            continue
        v = float(r[UCI_COLS["platelets"]].strip())
        raw_plt.append(v)
        if v > 1000.0:
            v_norm = v / 1000.0
            scaled_count += 1
        else:
            v_norm = v
            already_k_count += 1
        norm_plt.append(v_norm)
        if v_norm < 10.0:
            low_outlier_lt_10k += 1
        if v_norm > 1000.0:
            high_outlier_gt_1000k += 1

    platelet_audit = {
        "col_index": UCI_COLS["platelets"],
        "non_missing_count": len(raw_plt),
        "missing_count": len(rows) - len(raw_plt),
        "rule": "if value > 1000.0: divide by 1000.0 to convert cells/uL -> 10^3/uL",
        "scaled_from_absolute_count": scaled_count,
        "already_in_thousands_per_uL": already_k_count,
        "raw_stats": {
            "min": round(float(np.min(raw_plt)), 2),
            "median": round(float(np.median(raw_plt)), 2),
            "max": round(float(np.max(raw_plt)), 2),
        } if raw_plt else {},
        "normalized_stats_10e3_per_uL": {
            "min": round(float(np.min(norm_plt)), 2),
            "median": round(float(np.median(norm_plt)), 2),
            "max": round(float(np.max(norm_plt)), 2),
        } if norm_plt else {},
        "flags": {
            "normalized_lt_10": low_outlier_lt_10k,
            "normalized_gt_1000": high_outlier_gt_1000k,
        },
    }

    valid_records: List[Dict[str, Any]] = []
    for i, r in enumerate(rows):
        if len(r) < 50:
            continue
        surv = r[UCI_COLS["survival_1yr"]].strip()
        if surv not in ("0", "1"):
            continue
        dead_risk = 1 - int(surv)  # 1=died within 1 year, 0=alive at 1 year

        def _bin_label(col_idx: int, yes_label: str, no_label: str) -> str:
            raw = r[col_idx].strip()
            if _is_missing_uci(raw):
                return "Missing"
            return yes_label if raw == "1" else no_label

        valid_records.append({
            "row_id": f"UCI-ROW-{i:03d}",
            "event": dead_risk,
            "age_band": age_band(r[UCI_COLS["age"]]),
            "gender": _bin_label(UCI_COLS["gender"], "Male", "Female"),
            "cirrhosis": _bin_label(UCI_COLS["cirrhosis"], "Cirrhosis", "No Cirrhosis"),
            "hbsag": _bin_label(UCI_COLS["hbsag"], "HBV+", "HBV-"),
            "hcvab": _bin_label(UCI_COLS["hcvab"], "HCV+", "HCV-"),
        })

    ids = [rec["row_id"] for rec in valid_records]
    labels = [rec["event"] for rec in valid_records]
    split_info = stratified_70_15_15(ids, labels, seed=42)

    splits_summary = {
        "source": "UCI_HCC",
        "file": str(data_path.relative_to(ROOT)),
        "file_sha256": sha256_file(data_path),
        "total_rows": len(rows),
        "columns_per_row_counts": dict(Counter(len(r) for r in rows)),
        "duplicate_rows": dup_rows,
        "valid_survival_rows": len(valid_records),
        "platelet_unit_normalization": platelet_audit,
        **split_info,
    }

    bias_summary = {
        "source": "UCI_HCC",
        "event_definition": "1=Did not survive 1 year (inverted from UCI col 49 where 1=alive, 0=dead)",
        "key_columns_missingness": missingness,
        "valid_survival_n": len(valid_records),
        "overall_event_1_rate": round(sum(labels) / len(labels), 4) if labels else 0.0,
        "subgroups": {
            "age_band": _subgroup_event_stats(valid_records, "age_band"),
            "gender": _subgroup_event_stats(valid_records, "gender"),
            "cirrhosis": _subgroup_event_stats(valid_records, "cirrhosis"),
            "hbsag": _subgroup_event_stats(valid_records, "hbsag"),
            "hcvab": _subgroup_event_stats(valid_records, "hcvab"),
        },
        "notes": [],
    }
    if scaled_count > 0 and already_k_count > 0:
        bias_summary["notes"].append(
            f"Mixed platelet units detected: {scaled_count} rows stored as absolute cells/uL (>1000) "
            f"and {already_k_count} rows already in 10^3/uL; rule normalized >1000 by /1000."
        )
    if low_outlier_lt_10k > 0:
        bias_summary["notes"].append(
            f"{low_outlier_lt_10k} UCI HCC platelet values are <10 (10^3/uL) after normalization — "
            "verify raw unit convention (e.g., decimal-shifted G/L entries like 1.71) before clinical modeling."
        )

    PREPARED_DIR.mkdir(parents=True, exist_ok=True)
    u_ind_rows = []
    u_ind_totals: Counter = Counter()
    for i, r in enumerate(rows):
        rec = {
            "hbsag": r[UCI_COLS["hbsag"]] if len(r) > UCI_COLS["hbsag"] else "",
            "hcvab": r[UCI_COLS["hcvab"]] if len(r) > UCI_COLS["hcvab"] else "",
            "afp": r[UCI_COLS["afp"]] if len(r) > UCI_COLS["afp"] else "",
            "platelets": r[UCI_COLS["platelets"]] if len(r) > UCI_COLS["platelets"] else "",
        }
        plt_norm, plt_flags = normalize_platelet_units(rec["platelets"])
        ind = extract_missingness_indicators(rec)
        for k in ("hbsag_missing", "hcvab_missing", "afp_missing", "platelets_missing", "platelets_scaled_from_abs", "platelets_low_outlier_lt_10"):
            u_ind_totals[k] += ind[k]
        u_ind_rows.append({
            "row_id": f"UCI-ROW-{i:03d}",
            "survival_1yr_raw": r[UCI_COLS["survival_1yr"]].strip() if len(r) > UCI_COLS["survival_1yr"] else "",
            "age": r[UCI_COLS["age"]].strip() if len(r) > UCI_COLS["age"] else "",
            "gender": r[UCI_COLS["gender"]].strip() if len(r) > UCI_COLS["gender"] else "",
            "cirrhosis": r[UCI_COLS["cirrhosis"]].strip() if len(r) > UCI_COLS["cirrhosis"] else "",
            "platelets_normalized_10e3_per_uL": "" if plt_norm is None else plt_norm,
            "hbsag_missing": ind["hbsag_missing"],
            "hcvab_missing": ind["hcvab_missing"],
            "afp_missing": ind["afp_missing"],
            "platelets_missing": plt_flags["platelets_missing"],
            "platelets_scaled_from_abs": plt_flags["platelets_scaled_from_abs"],
            "platelets_low_outlier_lt_10": plt_flags["platelets_low_outlier_lt_10"],
        })
    uci_ind_path = PREPARED_DIR / "uci_hcc_indicators.csv"
    with uci_ind_path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(u_ind_rows[0].keys()))
        w.writeheader()
        w.writerows(u_ind_rows)

    bias_summary["missingness_indicators"] = {
        "prepared_csv": str(uci_ind_path.relative_to(ROOT)),
        "indicator_counts": dict(u_ind_totals),
        "platelet_rule": "value > 1000.0 -> divide by 1000.0 (cells/uL to 10^3/uL)",
    }

    return splits_summary, bias_summary


def main() -> int:
    if not TCGA_CSV.exists() or not UCI_DATA.exists():
        raise FileNotFoundError(
            "Expected downloaded cohorts in data_cache/tcga_lihc_clinical.csv and "
            "data_cache/uci_hcc/hcc-data.txt. Run `python scripts/fetch_datasets.py` first."
        )

    tcga_splits, tcga_bias = audit_tcga(TCGA_CSV)
    uci_splits, uci_bias = audit_uci_hcc(UCI_DATA)

    ts = datetime.now(timezone.utc).isoformat()
    splits_payload = {
        "generated_at": ts,
        "synthetic_rows_generated": 0,
        "cohorts": {
            "tcga_lihc": tcga_splits,
            "uci_hcc": uci_splits,
        },
    }
    bias_payload = {
        "generated_at": ts,
        "synthetic_rows_generated": 0,
        "cohorts": {
            "tcga_lihc": tcga_bias,
            "uci_hcc": uci_bias,
        },
    }

    SPLITS_OUT.write_text(json.dumps(splits_payload, indent=2) + "\n", encoding="utf-8")
    BIAS_OUT.write_text(json.dumps(bias_payload, indent=2) + "\n", encoding="utf-8")

    print(f"[OK] Wrote {SPLITS_OUT}")
    print(f"[OK] Wrote {BIAS_OUT}")
    print(
        f"TCGA-LIHC: {tcga_splits['valid_survival_rows']}/{tcga_splits['total_rows']} valid | "
        f"splits={ {k: v['n'] for k, v in tcga_splits['splits'].items()} } | "
        f"leakage_free={tcga_splits['leakage_free']}"
    )
    plt_a = uci_splits["platelet_unit_normalization"]
    print(
        f"UCI HCC:   {uci_splits['valid_survival_rows']}/{uci_splits['total_rows']} valid | "
        f"splits={ {k: v['n'] for k, v in uci_splits['splits'].items()} } | "
        f"leakage_free={uci_splits['leakage_free']} | "
        f"platelets scaled={plt_a['scaled_from_absolute_count']}, already_k={plt_a['already_in_thousands_per_uL']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

