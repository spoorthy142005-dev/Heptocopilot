"""Optional clinical & genomic table adapter for HepatoCopilot (TCGA-LIHC / UCI HCC).

Loads tabular clinical metadata (e.g., `data_cache/tcga_lihc_clinical.csv`) and optional
gene-expression / mutation tables (`data_cache/tcga_lihc_genomics.tsv` or CSV) without
requiring them to be present at startup. Reports explicit availability flags and
informative-missingness indicators so API responses never fabricate genomic signals.
"""

from __future__ import annotations

import csv
import math
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import torch

_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_TCGA_CLINICAL_CSV = _ROOT / "data_cache" / "tcga_lihc_clinical.csv"
DEFAULT_GENOMIC_TSV = _ROOT / "data_cache" / "tcga_lihc_genomics.tsv"

# Representative HCC driver/prognostic genes (only used if a genomic matrix is supplied)
KEY_HCC_GENES: Tuple[str, ...] = (
    "TP53", "CTNNB1", "TERT", "AXIN1", "ARID1A", "ALB", "AFP", "GPC3",
)

MISSING_TOKENS = ("", "?", "na", "n/a", "nan", "none", "null")


def is_missing_value(val: Any) -> bool:
    """Return True when a tabular clinical field represents missing/unknown data."""
    if val is None:
        return True
    return str(val).strip().lower() in MISSING_TOKENS


def normalize_platelet_units(raw_value: Any) -> Tuple[Optional[float], Dict[str, int]]:
    """Normalize platelet count to 10^3/uL and return explicit scaling/outlier flags.

    Rule (verified on UCI HCC col 34):
      - Missing -> (None, {'platelets_missing': 1, 'platelets_scaled_from_abs': 0, 'platelets_low_outlier_lt_10': 0})
      - value > 1000.0 -> divide by 1000.0 (cells/uL -> 10^3/uL)
      - normalized value < 10.0 -> flagged via `platelets_low_outlier_lt_10: 1`
    """
    if is_missing_value(raw_value):
        return None, {
            "platelets_missing": 1,
            "platelets_scaled_from_abs": 0,
            "platelets_low_outlier_lt_10": 0,
        }
    v = float(str(raw_value).strip())
    scaled = 0
    if v > 1000.0:
        v = v / 1000.0
        scaled = 1
    return round(v, 3), {
        "platelets_missing": 0,
        "platelets_scaled_from_abs": scaled,
        "platelets_low_outlier_lt_10": 1 if v < 10.0 else 0,
    }


def extract_missingness_indicators(record: Dict[str, Any]) -> Dict[str, int]:
    """Emit explicit binary indicator flags for informative-missingness clinical fields."""
    _, plt_flags = normalize_platelet_units(record.get("platelets"))
    return {
        "hbsag_missing": int(is_missing_value(record.get("hbsag", record.get("hbv_positive")))),
        "hcvab_missing": int(is_missing_value(record.get("hcvab", record.get("hcv_positive")))),
        "ajcc_stage_missing": int(is_missing_value(record.get("ajcc_stage"))),
        "tumor_grade_missing": int(is_missing_value(record.get("tumor_grade"))),
        "gender_missing": int(is_missing_value(record.get("gender", record.get("sex_at_birth")))),
        "duration_missing": int(is_missing_value(record.get("duration_months"))),
        "afp_missing": int(is_missing_value(record.get("afp"))),
        **plt_flags,
    }


def load_clinical_table(path: Optional[Path] = None) -> Tuple[List[Dict[str, Any]], str]:
    """Load a clinical CSV table if present; return (rows, source_label)."""
    target = Path(path) if path else DEFAULT_TCGA_CLINICAL_CSV
    if not target.exists():
        return [], "missing"

    with target.open("r", encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))

    if any(str(r.get("data_origin", "")).upper() == "SYNTHETIC_SMOKE_ONLY" for r in rows[:5]):
        source = "SYNTHETIC_SMOKE_ONLY"
    elif "tcga" in target.name.lower():
        source = "GDC_TCGA_LIHC"
    else:
        source = target.name
    return rows, source


def load_genomic_profile(
    patient_id: Optional[str] = None,
    genomic_path: Optional[Path] = None,
    inline_features: Optional[Dict[str, float]] = None,
) -> Dict[str, Any]:
    """Return normalized genomic vector metadata if inline or file data is available.

    When neither a genomic file nor inline values are provided, returns
    `genomic_available=False` with a zeroed placeholder vector flagged explicitly.
    """
    if inline_features:
        vec = [float(inline_features.get(g, 0.0)) for g in KEY_HCC_GENES]
        arr = np.asarray(vec, dtype=np.float32)
        arr = np.nan_to_num(arr, nan=0.0, posinf=0.0, neginf=0.0)
        return {
            "genomic_available": True,
            "genomic_missing": 0,
            "source": "inline_request",
            "gene_names": list(KEY_HCC_GENES),
            "vector": arr.tolist(),
            "tensor": torch.tensor([arr.tolist()], dtype=torch.float32),
            "note": "Patient-supplied genomic feature vector.",
        }

    target = Path(genomic_path) if genomic_path else DEFAULT_GENOMIC_TSV
    if target.exists() and patient_id:
        delimiter = "\t" if target.suffix.lower() in (".tsv", ".txt") else ","
        with target.open("r", encoding="utf-8", newline="") as f:
            reader = csv.DictReader(f, delimiter=delimiter)
            for row in reader:
                row_id = str(row.get("case_id") or row.get("submitter_id") or row.get("patient_id") or "")
                if row_id and row_id.lower() == patient_id.lower():
                    vec = []
                    for g in KEY_HCC_GENES:
                        raw = row.get(g)
                        try:
                            val = float(raw) if not is_missing_value(raw) else 0.0
                        except ValueError:
                            val = 0.0
                        vec.append(math.log1p(max(0.0, val)) if val > 10.0 else val)
                    return {
                        "genomic_available": True,
                        "genomic_missing": 0,
                        "source": str(target.name),
                        "gene_names": list(KEY_HCC_GENES),
                        "vector": vec,
                        "tensor": torch.tensor([vec], dtype=torch.float32),
                        "note": f"Matched patient {patient_id} from {target.name}.",
                    }

    return {
        "genomic_available": False,
        "genomic_missing": 1,
        "source": "unavailable",
        "gene_names": list(KEY_HCC_GENES),
        "vector": [0.0] * len(KEY_HCC_GENES),
        "tensor": None,
        "note": (
            "No TCGA-LIHC genomic matrix provided or matched. Place optional TSV/CSV at "
            "`data_cache/tcga_lihc_genomics.tsv` or pass `genomic_features` inline."
        ),
    }
