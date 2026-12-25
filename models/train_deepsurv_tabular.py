"""Minimal reproducible training & evaluation script for tabular survival (DeepSurv) & SHAP surrogate.

Supports:
  1. UCI HCC Survival dataset (`data_cache/uci_hcc/hcc-data.txt`, 165 rows x 50 cols — real clinical labs + 1-yr survival)
  2. NCI GDC TCGA-LIHC clinical survival CSV (`data_cache/tcga_lihc_clinical.csv` — real time-to-event survival)
  3. `data_cache/SYNTHETIC_SMOKE_ONLY_clinical.csv` (explicitly tagged smoke fallback if real data missing)

Outputs (ignored by git under `models/checkpoints/`):
  - `deepsurv_clinical.pt`    — trained `DeepSurvMultimodalFusion` weights + Breslow baseline + provenance
  - `deepsurv_metrics.json`   — real held-out C-index / AUC, row counts, and explicit `data_source`
  - `shap_surrogate.pkl`      — trained `GradientBoostingClassifier` + reference matrix (when UCI HCC / lab cols exist)
"""

from __future__ import annotations

import argparse
import csv
import json
import pickle
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import torch
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import train_test_split

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.deepsurv_engine import (
    BASELINE_TIME_MONTHS,
    DeepSurvMultimodalFusion,
    clinical_to_tensor,
    cox_negative_log_likelihood,
)
from backend.xai_engine import SHAP_FEATURE_KEYS

OUT_DIR = ROOT / "models" / "checkpoints"


def harrell_c_index(risk_scores: np.ndarray, durations: np.ndarray, events: np.ndarray) -> float:
    """Compute Harrell's Concordance Index (C-Index) for survival predictions."""
    concordant = 0.0
    permissible = 0.0
    n = len(durations)
    for i in range(n):
        if events[i] != 1:
            continue
        for j in range(n):
            if durations[j] > durations[i]:
                permissible += 1.0
                if risk_scores[i] > risk_scores[j]:
                    concordant += 1.0
                elif risk_scores[i] == risk_scores[j]:
                    concordant += 0.5
    return round(float(concordant / permissible), 4) if permissible > 0 else 0.5


def estimate_breslow_baseline(log_hazards: np.ndarray, durations: np.ndarray, events: np.ndarray, eval_times: np.ndarray) -> List[float]:
    """Simple Breslow estimator for cumulative baseline hazard Lambda_0(t)."""
    exp_h = np.exp(np.clip(log_hazards, -5.0, 5.0))
    event_times = np.sort(np.unique(durations[events == 1]))
    cum_h = 0.0
    t_list = [0.0]
    h_list = [0.0]
    for t in event_times:
        d_i = float(np.sum((durations == t) & (events == 1)))
        denom = float(np.sum(exp_h[durations >= t]))
        if denom > 0:
            cum_h += d_i / denom
        t_list.append(float(t))
        h_list.append(float(cum_h))
    interp = np.interp(eval_times, np.array(t_list), np.array(h_list))
    return [round(float(x), 5) for x in interp]


def _parse_float(val: Any, default: float) -> float:
    if val in (None, "", "?", "NA", "nan"):
        return default
    try:
        return float(val)
    except (TypeError, ValueError):
        return default


def load_tcga_survival(path: Path) -> Tuple[np.ndarray, np.ndarray, np.ndarray, str]:
    """Load TCGA-LIHC open clinical survival CSV (uses available age + stage proxy features)."""
    with path.open("r", encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))

    stage_map = {"stage i": 1.0, "stage ii": 2.0, "stage iii": 3.0, "stage iv": 4.0}
    feats, durs, evts = [], [], []
    for r in rows:
        ev_raw = r.get("event")
        dur_raw = r.get("duration_months")
        if ev_raw not in ("0", "1", 0, 1) or dur_raw in (None, ""):
            continue
        dur = float(dur_raw)
        if dur <= 0:
            continue
        ev = int(ev_raw)
        age = _parse_float(r.get("age"), 59.0)
        stage_str = str(r.get("ajcc_stage") or "").lower()
        stage_num = 1.0
        for k, v in stage_map.items():
            if k in stage_str:
                stage_num = v
        # Use available TCGA demographics/stage mapped into the 12-dim clinical slot
        # Missing lab markers stay centered at cohort baseline (0.0 normalized offset)
        clin = {
            "age": age, "afp": 20.0, "alt": 40.0, "ast": 42.0, "albumin": 3.8,
            "bilirubin": 1.1, "platelets": 180.0, "inr": 1.15, "creatinine": 1.0,
            "hbv_positive": 0.0, "hcv_positive": 0.0, "cirrhosis": 1.0 if stage_num >= 3.0 else 0.0,
        }
        vec = clinical_to_tensor(clin).squeeze(0).numpy()
        # Encode AJCC ordinal stage into unused index slot (creatinine z-score slot only for metadata-only model)
        vec[8] = (stage_num - 2.0) / 1.0
        feats.append(vec)
        durs.append(dur)
        evts.append(ev)

    return np.asarray(feats, dtype=np.float32), np.asarray(durs, dtype=np.float32), np.asarray(evts, dtype=np.float32), "GDC_TCGA_LIHC"


def load_uci_hcc_labs(path: Path) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, str]:
    """Load real UCI HCC Survival dataset (165 x 50) for real-data SHAP surrogate training.

    UCI HCC column order (0-indexed from official hcc-description.txt):
      23=Age, 29=INR, 30=AFP, 34=Platelets, 35=Albumin, 36=Total Bilirubin,
      37=ALT, 38=AST, 49=1-year survival (1=alive, 0=dead -> inverted to risk=1 for dead).
    """
    with path.open("r", encoding="utf-8-sig", newline="") as f:
        rows = list(csv.reader(f))

    X_shap, y_risk = [], []
    durs, evts = [], []
    for r in rows:
        if len(r) < 50:
            continue
        surv = r[49].strip()
        if surv not in ("0", "1"):
            continue
        alive = int(surv)
        dead_risk = 1 - alive  # 1 = high risk (did not survive 1 year)

        age = _parse_float(r[23], 64.0)
        inr = _parse_float(r[29], 1.2)
        afp = _parse_float(r[30], 20.0)
        plt = _parse_float(r[34], 160.0)
        # Note: UCI platelets sometimes stored as absolute count (>1000); normalize to 10^3/uL
        if plt > 1000:
            plt = plt / 1000.0
        alb = _parse_float(r[35], 3.5)
        bil = _parse_float(r[36], 1.2)
        alt = _parse_float(r[37], 45.0)
        ast = _parse_float(r[38], 50.0)

        # Match SHAP_FEATURE_KEYS order: [afp, albumin, bilirubin, alt, ast, platelets, inr, age]
        key_map = {
            "afp": afp, "albumin": alb, "bilirubin": bil, "alt": alt,
            "ast": ast, "platelets": plt, "inr": inr, "age": age,
        }
        X_shap.append([key_map[k] for k in SHAP_FEATURE_KEYS])
        y_risk.append(dead_risk)
        durs.append(6.0 if dead_risk == 1 else 12.0)
        evts.append(dead_risk)

    return (
        np.asarray(X_shap, dtype=np.float64),
        np.asarray(y_risk, dtype=np.int64),
        np.asarray(durs, dtype=np.float32),
        np.asarray(evts, dtype=np.float32),
        "UCI_HCC",
    )


def train_deepsurv(
    X_clin: np.ndarray,
    durations: np.ndarray,
    events: np.ndarray,
    data_source: str,
    out_dir: Path,
    epochs: int = 120,
) -> Dict[str, Any]:
    torch.manual_seed(42)
    np.random.seed(42)
    idx = np.arange(len(durations))
    tr_idx, va_idx = train_test_split(idx, test_size=0.25, random_state=42, stratify=events.astype(int))

    model = DeepSurvMultimodalFusion(img_embed_dim=768, clinical_dim=12, fusion_dim=256, hidden_dim=128)
    optimizer = torch.optim.Adam(model.parameters(), lr=3e-3, weight_decay=1e-4)

    img_tr = torch.zeros((len(tr_idx), 768), dtype=torch.float32)
    img_va = torch.zeros((len(va_idx), 768), dtype=torch.float32)
    c_tr = torch.from_numpy(X_clin[tr_idx])
    d_tr = torch.from_numpy(durations[tr_idx])
    e_tr = torch.from_numpy(events[tr_idx])
    c_va = torch.from_numpy(X_clin[va_idx])

    model.train()
    for _ in range(epochs):
        optimizer.zero_grad()
        lh = model(img_tr, c_tr)
        loss = cox_negative_log_likelihood(lh, d_tr, e_tr)
        loss.backward()
        optimizer.step()

    model.eval()
    with torch.inference_mode():
        tr_lh = model(img_tr, c_tr).squeeze().numpy()
        va_lh = model(img_va, c_va).squeeze().numpy()

    tr_c = harrell_c_index(tr_lh, durations[tr_idx], events[tr_idx])
    va_c = harrell_c_index(va_lh, durations[va_idx], events[va_idx])
    breslow = estimate_breslow_baseline(tr_lh, durations[tr_idx], events[tr_idx], BASELINE_TIME_MONTHS)

    out_dir.mkdir(parents=True, exist_ok=True)
    ckpt_path = out_dir / "deepsurv_clinical.pt"
    torch.save({
        "state_dict": model.state_dict(),
        "data_source": data_source,
        "train_rows": len(tr_idx),
        "val_rows": len(va_idx),
        "train_c_index": tr_c,
        "val_c_index": va_c,
        "baseline_cumulative_hazard": breslow,
    }, ckpt_path)
    return {
        "checkpoint": str(ckpt_path.relative_to(ROOT)) if ckpt_path.is_relative_to(ROOT) else str(ckpt_path),
        "data_source": data_source,
        "train_rows": len(tr_idx),
        "val_rows": len(va_idx),
        "train_c_index": tr_c,
        "val_c_index": va_c,
        "baseline_cumulative_hazard": breslow,
    }


def train_shap_surrogate(X_shap: np.ndarray, y_risk: np.ndarray, data_source: str, out_dir: Path) -> Dict[str, Any]:
    X_tr, X_va, y_tr, y_va = train_test_split(X_shap, y_risk, test_size=0.25, random_state=42, stratify=y_risk)
    clf = GradientBoostingClassifier(n_estimators=50, max_depth=2, min_samples_leaf=12, learning_rate=0.06, random_state=42)
    clf.fit(X_tr, y_tr)
    va_probs = clf.predict_proba(X_va)[:, 1]
    auc = round(float(roc_auc_score(y_va, va_probs)), 4)

    out_dir.mkdir(parents=True, exist_ok=True)
    pkl_path = out_dir / "shap_surrogate.pkl"
    with pkl_path.open("wb") as f:
        pickle.dump({
            "model": clf,
            "reference_data": X_tr[:80],
            "feature_keys": list(SHAP_FEATURE_KEYS),
            "data_source": data_source,
            "val_auc_roc": auc,
            "train_rows": len(X_tr),
            "val_rows": len(X_va),
        }, f)
    return {
        "path": str(pkl_path.relative_to(ROOT)) if pkl_path.is_relative_to(ROOT) else str(pkl_path),
        "data_source": data_source,
        "train_rows": len(X_tr),
        "val_rows": len(X_va),
        "val_auc_roc": auc,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache-dir", default=str(ROOT / "data_cache"))
    parser.add_argument("--out-dir", default=str(OUT_DIR))
    parser.add_argument("--epochs", type=int, default=120)
    args = parser.parse_args()

    cache_dir = Path(args.cache_dir)
    out_dir = Path(args.out_dir)
    metrics: Dict[str, Any] = {}

    tcga_csv = cache_dir / "tcga_lihc_clinical.csv"
    uci_file = cache_dir / "uci_hcc" / "hcc-data.txt"
    synth_csv = cache_dir / "SYNTHETIC_SMOKE_ONLY_clinical.csv"

    # 1. DeepSurv clinical model (prefer real TCGA-LIHC time-to-event survival)
    if tcga_csv.exists():
        X_clin, durs, evts, src = load_tcga_survival(tcga_csv)
        if len(durs) >= 30:
            metrics["deepsurv"] = train_deepsurv(X_clin, durs, evts, src, out_dir, epochs=args.epochs)
            print(f"[OK] Trained DeepSurv on {src}: n={len(durs)}, val_c_index={metrics['deepsurv']['val_c_index']}")
    elif synth_csv.exists():
        with synth_csv.open("r", encoding="utf-8", newline="") as f:
            rows = list(csv.DictReader(f))
        X_clin = np.vstack([clinical_to_tensor({k: _parse_float(r.get(k), 0.0) for k in ("age", "afp", "alt", "ast", "albumin", "bilirubin", "platelets", "inr", "creatinine", "hbv_positive", "hcv_positive", "cirrhosis")}).squeeze(0).numpy() for r in rows])
        durs = np.array([_parse_float(r.get("duration_months"), 12.0) for r in rows], dtype=np.float32)
        evts = np.array([int(_parse_float(r.get("event"), 0)) for r in rows], dtype=np.float32)
        metrics["deepsurv"] = train_deepsurv(X_clin, durs, evts, "SYNTHETIC_SMOKE_ONLY", out_dir, epochs=args.epochs)
        print(f"[WARN] Trained DeepSurv on SYNTHETIC_SMOKE_ONLY: val_c_index={metrics['deepsurv']['val_c_index']}")

    # 2. SHAP clinical surrogate (prefer real UCI HCC lab data)
    if uci_file.exists():
        X_shap, y_risk, _, _, src = load_uci_hcc_labs(uci_file)
        if len(y_risk) >= 30:
            metrics["shap_surrogate"] = train_shap_surrogate(X_shap, y_risk, src, out_dir)
            print(f"[OK] Trained SHAP surrogate on {src}: n={len(y_risk)}, val_auc_roc={metrics['shap_surrogate']['val_auc_roc']}")
    elif synth_csv.exists():
        with synth_csv.open("r", encoding="utf-8", newline="") as f:
            rows = list(csv.DictReader(f))
        X_shap = np.array([[_parse_float(r.get(k), 0.0) for k in SHAP_FEATURE_KEYS] for r in rows], dtype=np.float64)
        y_risk = np.array([int(_parse_float(r.get("event"), 0)) for r in rows], dtype=np.int64)
        metrics["shap_surrogate"] = train_shap_surrogate(X_shap, y_risk, "SYNTHETIC_SMOKE_ONLY", out_dir)
        print(f"[WARN] Trained SHAP surrogate on SYNTHETIC_SMOKE_ONLY: val_auc_roc={metrics['shap_surrogate']['val_auc_roc']}")

    out_dir.mkdir(parents=True, exist_ok=True)
    metrics_path = out_dir / "deepsurv_metrics.json"
    metrics_path.write_text(json.dumps(metrics, indent=2) + "\n", encoding="utf-8")
    print(f"[OK] Wrote metrics: {metrics_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
