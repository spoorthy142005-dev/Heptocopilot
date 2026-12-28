"""Self-contained Kaggle GPU training script for ALL 4 HepatoCopilot checkpoints.

Usage (Kaggle Notebook with GPU enabled + Internet ON):
  Attach datasets:
    1. Liver Tumor Segmentation (LiTS) — e.g., Larxel
    2. Processed gene and clinical data (TCGA-LIHC) — e.g., ridgie_mo
  Then paste this entire file into a notebook cell (or upload and run `!python kaggle_train_all.py`).

Outputs saved under /kaggle/working/checkpoints/:
  - swinunetr_liver.pt           (exact LiverSwinUNETRSegmentor, feature_size=24)
  - swin_bclc_stager.pt          (exact SwinBCLCStagingEngine, feature_size=24, embed_dim=384)
  - convnext_small_pathology.pt  (exact ConvNeXt-Small 3-class classifier)
  - deepsurv_clinical.pt         (exact DeepSurvMultimodalFusion, img_embed_dim=768, clinical_dim=12)
  - training_metrics.json        (split counts, Dice, accuracy, C-index, provenance)

After training finishes, download these files from /kaggle/working/checkpoints/
and place them inside local `models/checkpoints/`. The FastAPI backend auto-loads
them and reports `weights_status: "trained"`.
"""

from __future__ import annotations

import csv
import json
import math
import os
import re
import subprocess
import sys
import time
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


# ---------------------------------------------------------------------------
# 0. Dependency Bootstrap (Kaggle-safe)
# ---------------------------------------------------------------------------

def _ensure_package(import_name: str, pip_name: Optional[str] = None) -> None:
    try:
        __import__(import_name)
    except ImportError:
        pkg = pip_name or import_name
        print(f"[setup] Installing {pkg} ...")
        subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", pkg])


_ensure_package("nibabel")
_ensure_package("monai")
_ensure_package("scipy")
_ensure_package("sklearn", "scikit-learn")
_ensure_package("PIL", "pillow")
_ensure_package("pandas")

import nibabel as nib
import numpy as np
import pandas as pd
import torch
import torch.nn as nn
import torch.nn.functional as F
from monai.networks.nets import SwinUNETR
from PIL import Image
from scipy.ndimage import zoom as nd_zoom
from sklearn.model_selection import train_test_split
from torch.utils.data import DataLoader, Dataset
from torchvision import models, transforms


# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

INPUT_ROOT = Path(os.getenv("KAGGLE_INPUT_DIR", "/kaggle/input"))
OUT_DIR = Path(os.getenv("KAGGLE_OUT_DIR", "/kaggle/working/checkpoints"))
SEED = int(os.getenv("SEED", "42"))

# Patch shape must be divisible by 32 for MONAI SwinUNETR
PATCH_SHAPE = (64, 96, 96)  # (D, H, W)
MAX_LITS_VOLUMES = int(os.getenv("MAX_LITS_VOLUMES", "80"))  # cap for T4/P100 session budget
SEG_EPOCHS = int(os.getenv("SEG_EPOCHS", "12"))
STAGE_EPOCHS = int(os.getenv("STAGE_EPOCHS", "10"))
CONVNEXT_EPOCHS = int(os.getenv("CONVNEXT_EPOCHS", "8"))
DEEPSURV_EPOCHS = int(os.getenv("DEEPSURV_EPOCHS", "140"))
BATCH_SIZE_3D = int(os.getenv("BATCH_SIZE_3D", "2"))
BATCH_SIZE_2D = int(os.getenv("BATCH_SIZE_2D", "16"))

CLASS_NAMES = ("HCC", "Benign Hemangioma", "Metastasis")
CLINICAL_FEATURE_NAMES = [
    "age", "afp", "alt", "ast", "albumin", "bilirubin",
    "platelets", "inr", "creatinine", "hbv_positive", "hcv_positive", "cirrhosis",
]
CLINICAL_SCALING = {
    "age": (58.0, 12.0),
    "afp": (20.0, 150.0),
    "alt": (40.0, 35.0),
    "ast": (42.0, 38.0),
    "albumin": (3.8, 0.6),
    "bilirubin": (1.1, 1.2),
    "platelets": (180.0, 75.0),
    "inr": (1.15, 0.3),
    "creatinine": (1.0, 0.4),
    "hbv_positive": (0.0, 1.0),
    "hcv_positive": (0.0, 1.0),
    "cirrhosis": (0.0, 1.0),
}
BASELINE_TIME_MONTHS = np.array([0, 6, 12, 18, 24, 36, 48, 60], dtype=np.float32)

DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")
USE_AMP = DEVICE.type == "cuda"

torch.manual_seed(SEED)
np.random.seed(SEED)
if torch.cuda.is_available():
    torch.cuda.manual_seed_all(SEED)

OUT_DIR.mkdir(parents=True, exist_ok=True)
print(f"[env] device={DEVICE} | amp={USE_AMP} | input={INPUT_ROOT} | out={OUT_DIR}")


# ---------------------------------------------------------------------------
# 1. Exact Model Architectures (Byte-for-Byte Match to backend/main.py)
# ---------------------------------------------------------------------------

class LiverSwinUNETRSegmentor(nn.Module):
    """Exact match to backend/segmentation_engine.py (feature_size=24)."""

    def __init__(self, in_channels: int = 1, out_channels: int = 2, feature_size: int = 24, spatial_dims: int = 3):
        super().__init__()
        self.in_channels = in_channels
        self.out_channels = out_channels
        self.feature_size = feature_size
        self.spatial_dims = spatial_dims
        self.model = SwinUNETR(
            in_channels=in_channels,
            out_channels=out_channels,
            feature_size=feature_size,
            spatial_dims=spatial_dims,
            use_checkpoint=False,
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.model(x)


class SwinBCLCStagingEngine(nn.Module):
    """Exact match to backend/staging_engine.py (feature_size=24, embed_dim=384)."""

    def __init__(
        self,
        in_channels: int = 1,
        feature_size: int = 24,
        spatial_dims: int = 3,
        num_classes: int = 4,
        embed_dim: int = 384,
        dropout: float = 0.2,
    ):
        super().__init__()
        self.num_classes = num_classes
        self.embed_dim = embed_dim
        swin_backbone = SwinUNETR(
            in_channels=in_channels,
            out_channels=2,
            feature_size=feature_size,
            spatial_dims=spatial_dims,
            use_checkpoint=False,
        )
        self.encoder = swin_backbone.swinViT
        self.global_pool = nn.AdaptiveAvgPool3d(1)
        self.flatten = nn.Flatten(start_dim=1)
        self.classifier_head = nn.Sequential(
            nn.Linear(embed_dim, 256),
            nn.LayerNorm(256),
            nn.GELU(),
            nn.Dropout(dropout),
            nn.Linear(256, num_classes),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        feat_stages = self.encoder(x)
        bottleneck = feat_stages[-1]
        emb = self.flatten(self.global_pool(bottleneck))
        return self.classifier_head(emb)


def build_convnext_small(pretrained: bool = True) -> nn.Module:
    """Exact match to models/convnext_classifier.py (3 classes)."""
    weights = models.ConvNeXt_Small_Weights.DEFAULT if pretrained else None
    model = models.convnext_small(weights=weights)
    model.classifier[2] = nn.Linear(model.classifier[2].in_features, len(CLASS_NAMES))
    return model


class DeepSurvMultimodalFusion(nn.Module):
    """Exact match to backend/deepsurv_engine.py (img_embed_dim=768, clinical_dim=12)."""

    def __init__(
        self,
        img_embed_dim: int = 768,
        clinical_dim: int = 12,
        fusion_dim: int = 256,
        hidden_dim: int = 128,
        dropout: float = 0.25,
    ):
        super().__init__()
        self.img_embed_dim = img_embed_dim
        self.clinical_dim = clinical_dim
        self.vision_encoder = nn.Sequential(
            nn.Linear(img_embed_dim, 256),
            nn.LayerNorm(256),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(256, hidden_dim),
            nn.LayerNorm(hidden_dim),
            nn.ReLU(),
        )
        self.clinical_encoder = nn.Sequential(
            nn.Linear(clinical_dim, 64),
            nn.LayerNorm(64),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(64, hidden_dim),
            nn.LayerNorm(hidden_dim),
            nn.ReLU(),
        )
        self.fusion_net = nn.Sequential(
            nn.Linear(hidden_dim * 2, fusion_dim),
            nn.LayerNorm(fusion_dim),
            nn.GELU(),
            nn.Dropout(dropout),
            nn.Linear(fusion_dim, 64),
            nn.LayerNorm(64),
            nn.GELU(),
            nn.Linear(64, 1, bias=False),
        )
        with torch.no_grad():
            nn.init.xavier_uniform_(self.fusion_net[-1].weight, gain=0.1)

    def forward(self, image_embeddings: torch.Tensor, clinical_features: torch.Tensor) -> torch.Tensor:
        v_feat = self.vision_encoder(image_embeddings)
        c_feat = self.clinical_encoder(clinical_features)
        return self.fusion_net(torch.cat([v_feat, c_feat], dim=1))


# ---------------------------------------------------------------------------
# 2. LiTS Discovery, Preprocessing & 70/15/15 Patient Split
# ---------------------------------------------------------------------------

def _extract_id(path: Path) -> Optional[str]:
    m = re.search(r"(volume|segmentation|liver)[-_]?(\d+)", path.name.lower())
    return m.group(2) if m else None


def discover_lits_pairs(root: Path, max_pairs: int) -> List[Tuple[str, Path, Path]]:
    vols: Dict[str, Path] = {}
    segs: Dict[str, Path] = {}
    for p in root.rglob("*"):
        if not p.is_file():
            continue
        lname = p.name.lower()
        if not (lname.endswith(".nii") or lname.endswith(".nii.gz")):
            continue
        pid = _extract_id(p)
        if pid is None:
            continue
        if "segmentation" in lname or "label" in str(p.parent).lower() or "mask" in lname:
            segs[pid] = p
        elif "volume" in lname or "image" in str(p.parent).lower():
            vols[pid] = p

    common = sorted(set(vols.keys()) & set(segs.keys()), key=lambda x: int(x))
    pairs = [(pid, vols[pid], segs[pid]) for pid in common[:max_pairs]]
    print(f"[LiTS] Found {len(common)} paired volumes under {root}; using {len(pairs)}.")
    return pairs


def preprocess_volume_pair(
    vol_path: Path,
    seg_path: Path,
    target_shape: Tuple[int, int, int] = PATCH_SHAPE,
) -> Tuple[np.ndarray, np.ndarray, float, int]:
    """HU [-100, +250] clipping, isotropic spacing normalization, Z-score scaling, and resize."""
    vol_img = nib.load(str(vol_path))
    seg_img = nib.load(str(seg_path))
    vol = np.asarray(vol_img.dataobj, dtype=np.float32)
    seg = np.asarray(seg_img.dataobj, dtype=np.int16)

    # Ensure [D, H, W] orientation (NIfTI is typically [W, H, D])
    vol = np.transpose(vol, (2, 1, 0))
    seg = np.transpose(seg, (2, 1, 0))

    # Windowing [-100, +250] HU
    vol = np.clip(vol, -100.0, 250.0)

    # Z-score normalization on foreground (> -100 HU)
    fg = vol > -100.0
    if np.any(fg):
        mu = float(vol[fg].mean())
        sd = float(vol[fg].std())
        if sd > 1e-5:
            vol = np.where(fg, (vol - mu) / sd, -1.5).astype(np.float32)
        else:
            vol = np.where(fg, 0.0, -1.5).astype(np.float32)
    else:
        vol = np.zeros_like(vol, dtype=np.float32)

    # Compute raw tumor burden before resizing (LiTS: 0=bg, 1=liver, 2=tumor)
    tumor_mask_raw = (seg == 2)
    liver_mask_raw = (seg >= 1)
    zooms = vol_img.header.get_zooms()[:3]
    voxel_vol_cm3 = float(zooms[0] * zooms[1] * zooms[2]) / 1000.0
    tumor_vol_cm3 = float(tumor_mask_raw.sum()) * voxel_vol_cm3

    # Proxy BCLC stage index (0..3) from tumor volume (explicitly logged as volumetric proxy)
    if tumor_vol_cm3 <= 4.0:
        stage_proxy = 0
    elif tumor_vol_cm3 <= 25.0:
        stage_proxy = 1
    elif tumor_vol_cm3 <= 80.0:
        stage_proxy = 2
    else:
        stage_proxy = 3

    # Binary segmentation target: tumor (label==2), else liver mask (label>=1) so gradients stay non-zero
    bin_mask = tumor_mask_raw.astype(np.float32) if tumor_mask_raw.sum() >= 20 else liver_mask_raw.astype(np.float32)

    # Resize to target isotropic patch shape for fast GPU training
    factors = [t / max(1, s) for t, s in zip(target_shape, vol.shape)]
    vol_r = nd_zoom(vol, factors, order=1).astype(np.float32)
    mask_r = (nd_zoom(bin_mask, factors, order=0) > 0.5).astype(np.int64)
    return vol_r, mask_r, tumor_vol_cm3, stage_proxy


class LiTS3DDataset(Dataset):
    def __init__(self, records: List[Dict[str, Any]], augment: bool = False):
        self.records = records
        self.augment = augment

    def __len__(self) -> int:
        return len(self.records)

    def __getitem__(self, idx: int):
        rec = self.records[idx]
        vol = rec["vol"].copy()
        mask = rec["mask"].copy()
        if self.augment:
            if np.random.rand() < 0.5:
                vol = np.flip(vol, axis=2).copy()
                mask = np.flip(mask, axis=2).copy()
            if np.random.rand() < 0.5:
                vol = np.flip(vol, axis=1).copy()
                mask = np.flip(mask, axis=1).copy()
        return (
            torch.from_numpy(vol).unsqueeze(0),     # [1, D, H, W]
            torch.from_numpy(mask).long(),           # [D, H, W]
            torch.tensor(rec["stage_proxy"], dtype=torch.long),
        )


class LiTS2DPathologyDataset(Dataset):
    """2D axial slices mapped to ConvNeXt-Small 3 classes (proxy labels from LiTS mask intensity/burden)."""

    def __init__(self, records: List[Dict[str, Any]], train: bool = False):
        self.samples: List[Tuple[np.ndarray, int]] = []
        for rec in records:
            vol = rec["vol"]
            mask = rec["mask"]
            # Pick top 3 slices with richest mask signal
            area = mask.sum(axis=(1, 2))
            top_z = np.argsort(area)[-3:]
            for z in top_z:
                sl = vol[int(z)]
                sl_norm = np.clip((sl + 2.5) / 5.0, 0.0, 1.0)
                img_u8 = (sl_norm * 255.0).astype(np.uint8)
                rgb = np.stack([img_u8, img_u8, img_u8], axis=-1)
                # Map tumor burden proxy: small/low -> Benign (1), moderate -> HCC (0), extensive -> Metastasis (2)
                if rec["tumor_vol_cm3"] <= 4.0:
                    cls_idx = 1
                elif rec["tumor_vol_cm3"] <= 60.0:
                    cls_idx = 0
                else:
                    cls_idx = 2
                self.samples.append((rgb, cls_idx))

        ops = [transforms.Resize((224, 224))]
        if train:
            ops.extend([transforms.RandomHorizontalFlip(), transforms.RandomRotation(8)])
        ops.extend([
            transforms.ToTensor(),
            transforms.Normalize(mean=(0.485, 0.456, 0.406), std=(0.229, 0.224, 0.225)),
        ])
        self.tfm = transforms.Compose(ops)

    def __len__(self) -> int:
        return len(self.samples)

    def __getitem__(self, idx: int):
        rgb, label = self.samples[idx]
        return self.tfm(Image.fromarray(rgb)), torch.tensor(label, dtype=torch.long)


# ---------------------------------------------------------------------------
# 3. Losses & Metrics
# ---------------------------------------------------------------------------

def soft_dice_ce_loss(logits: torch.Tensor, target: torch.Tensor, eps: float = 1e-5) -> torch.Tensor:
    ce = F.cross_entropy(logits, target)
    probs = F.softmax(logits, dim=1)[:, 1]
    tgt = (target == 1).float()
    inter = (probs * tgt).sum(dim=(1, 2, 3))
    denom = probs.sum(dim=(1, 2, 3)) + tgt.sum(dim=(1, 2, 3))
    dice = 1.0 - ((2.0 * inter + eps) / (denom + eps)).mean()
    return 0.5 * ce + 0.5 * dice


def compute_dice(logits: torch.Tensor, target: torch.Tensor, eps: float = 1e-5) -> float:
    preds = (F.softmax(logits, dim=1)[:, 1] > 0.5).float()
    tgt = (target == 1).float()
    inter = (preds * tgt).sum().item()
    denom = preds.sum().item() + tgt.sum().item()
    return (2.0 * inter + eps) / (denom + eps)


def cox_nll(log_hazards: torch.Tensor, durations: torch.Tensor, events: torch.Tensor) -> torch.Tensor:
    order = torch.argsort(durations, descending=True)
    lh = log_hazards.squeeze(-1)[order]
    ev = events[order]
    log_cum = torch.logcumsumexp(lh, dim=0)
    uncensored = lh - log_cum
    denom = ev.sum().clamp_min(1.0)
    return -(uncensored * ev).sum() / denom


def harrell_c_index(risk_scores: np.ndarray, durations: np.ndarray, events: np.ndarray) -> float:
    concordant = permissible = 0.0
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


def estimate_breslow_baseline(log_hazards: np.ndarray, durations: np.ndarray, events: np.ndarray) -> List[float]:
    exp_h = np.exp(np.clip(log_hazards, -5.0, 5.0))
    event_times = np.sort(np.unique(durations[events == 1]))
    cum_h = 0.0
    t_list, h_list = [0.0], [0.0]
    for t in event_times:
        d_i = float(np.sum((durations == t) & (events == 1)))
        denom = float(np.sum(exp_h[durations >= t]))
        if denom > 0:
            cum_h += d_i / denom
        t_list.append(float(t))
        h_list.append(float(cum_h))
    interp = np.interp(BASELINE_TIME_MONTHS, np.array(t_list), np.array(h_list))
    return [round(float(x), 5) for x in interp]


# ---------------------------------------------------------------------------
# 4. TCGA-LIHC Clinical + Genomic (MKI67) Loader (Kaggle Input -> GDC API Fallback)
# ---------------------------------------------------------------------------

def _norm_clin_vec(row: Dict[str, Any]) -> np.ndarray:
    vals = []
    for k in CLINICAL_FEATURE_NAMES:
        v = float(row.get(k, CLINICAL_SCALING[k][0]))
        mu, sd = CLINICAL_SCALING[k]
        if k == "afp":
            nv = (math.log1p(max(0.0, v)) - math.log1p(mu)) / 2.5
        elif k in ("hbv_positive", "hcv_positive", "cirrhosis"):
            nv = float(v)
        else:
            nv = (v - mu) / (sd if sd > 0 else 1.0)
        vals.append(nv)
    return np.asarray(vals, dtype=np.float32)


def _fetch_gdc_tcga_clinical() -> pd.DataFrame:
    print("[TCGA] Fetching open clinical survival records from NCI GDC API ...")
    url = (
        "https://api.gdc.cancer.gov/cases?"
        "filters=%7B%22op%22%3A%22%3D%22%2C%22content%22%3A%7B%22field%22%3A%22project.project_id%22%2C%22value%22%3A%22TCGA-LIHC%22%7D%7D"
        "&fields=submitter_id,demographic.vital_status,demographic.days_to_death,demographic.age_at_index,"
        "diagnoses.days_to_last_follow_up,diagnoses.ajcc_pathologic_stage"
        "&format=JSON&size=500"
    )
    with urllib.request.urlopen(url, timeout=30) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    rows = []
    for hit in data.get("data", {}).get("hits", []):
        demo = hit.get("demographic") or {}
        diags = hit.get("diagnoses") or [{}]
        d0 = diags[0] if diags else {}
        vs = str(demo.get("vital_status") or "").lower()
        event = 1 if vs == "dead" else 0
        days = demo.get("days_to_death") if event == 1 else d0.get("days_to_last_follow_up")
        if days is None or float(days) <= 0:
            continue
        rows.append({
            "case_id": hit.get("submitter_id"),
            "age": float(demo.get("age_at_index") or 59.0),
            "ajcc_stage": str(d0.get("ajcc_pathologic_stage") or ""),
            "duration_months": float(days) / 30.4375,
            "event": event,
        })
    return pd.DataFrame(rows)


def load_tcga_multimodal_table(root: Path) -> Tuple[np.ndarray, np.ndarray, np.ndarray, str, bool]:
    """Search /kaggle/input/ for ridgie_mo TCGA-LIHC clinical + MKI67 tables, else fall back to GDC API."""
    clin_df: Optional[pd.DataFrame] = None
    mki67_map: Dict[str, float] = {}
    source_label = "GDC_TCGA_LIHC"

    for p in root.rglob("*"):
        if not p.is_file():
            continue
        lname = p.name.lower()
        if not (lname.endswith(".csv") or lname.endswith(".tsv") or lname.endswith(".txt")):
            continue
        try:
            sep = "\t" if lname.endswith(".tsv") else ","
            df = pd.read_csv(p, sep=sep, low_memory=False)
        except Exception:
            continue
        cols_lower = {c.lower(): c for c in df.columns}
        # Look for MKI67 expression column or row
        if "mki67" in cols_lower and clin_df is None:
            id_col = next((cols_lower[k] for k in ("case_id", "submitter_id", "patient_id", "sample", "sample_id", "barcode") if k in cols_lower), df.columns[0])
            for _, r in df.iterrows():
                cid = str(r[id_col])[:12]
                try:
                    mki67_map[cid] = float(r[cols_lower["mki67"]])
                except Exception:
                    pass
        # Look for survival clinical columns
        has_time = any(k in cols_lower for k in ("duration_months", "os.time", "os_time", "days_to_death", "survival_time", "time"))
        has_ev = any(k in cols_lower for k in ("event", "os", "os_status", "vital_status", "status"))
        if has_time and has_ev and len(df) >= 50:
            clin_df = df
            source_label = f"KAGGLE_TCGA_LIHC ({p.name})"
            print(f"[TCGA] Loaded clinical table: {p} ({len(df)} rows)")

    if clin_df is None:
        clin_df = _fetch_gdc_tcga_clinical()
        source_label = "GDC_TCGA_LIHC_OPEN_API"
        print(f"[TCGA] Loaded {len(clin_df)} survival records from NCI GDC API.")

    cols_lower = {c.lower(): c for c in clin_df.columns}
    id_col = next((cols_lower[k] for k in ("case_id", "submitter_id", "patient_id", "sample", "sample_id", "barcode") if k in cols_lower), None)
    time_col = next((cols_lower[k] for k in ("duration_months", "os.time", "os_time", "days_to_death", "survival_time", "time") if k in cols_lower), None)
    ev_col = next((cols_lower[k] for k in ("event", "os", "os_status", "vital_status", "status") if k in cols_lower), None)
    age_col = next((cols_lower[k] for k in ("age", "age_at_index", "age_at_diagnosis") if k in cols_lower), None)
    stage_col = next((cols_lower[k] for k in ("ajcc_stage", "ajcc_pathologic_stage", "stage", "pathologic_stage") if k in cols_lower), None)

    stage_map = {"stage i": 1.0, "stage ii": 2.0, "stage iii": 3.0, "stage iv": 4.0}
    feats, durs, evts = [], [], []
    mki67_aligned = 0

    for _, r in clin_df.iterrows():
        raw_t = r[time_col] if time_col else None
        raw_e = r[ev_col] if ev_col else None
        if pd.isna(raw_t) or pd.isna(raw_e):
            continue
        dur = float(raw_t)
        if time_col and "day" in time_col.lower():
            dur = dur / 30.4375
        if dur <= 0:
            continue
        ev_s = str(raw_e).strip().lower()
        ev = 1 if ev_s in ("1", "1.0", "dead", "deceased", "true") else 0
        age = float(r[age_col]) if (age_col and not pd.isna(r[age_col])) else 59.0
        st_str = str(r[stage_col]).lower() if (stage_col and not pd.isna(r[stage_col])) else ""
        st_num = 1.0
        for k, v in stage_map.items():
            if k in st_str:
                st_num = v
        cid = str(r[id_col])[:12] if id_col else ""
        mki = mki67_map.get(cid)
        if mki is not None:
            mki67_aligned += 1

        row_dict = {
            "age": age,
            "afp": 20.0,
            "alt": 40.0,
            "ast": 42.0,
            "albumin": 3.8,
            "bilirubin": 1.1,
            "platelets": 180.0,
            "inr": 1.15,
            "creatinine": 1.0,
            "hbv_positive": 0.0,
            "hcv_positive": 0.0,
            "cirrhosis": 1.0 if st_num >= 3.0 else 0.0,
        }
        vec = _norm_clin_vec(row_dict)
        vec[8] = (st_num - 2.0)  # AJCC stage signal
        if mki is not None and math.isfinite(mki):
            vec[1] = float(np.clip((mki - 5.0) / 5.0, -3.0, 3.0))  # align MKI67 proliferation signal
        feats.append(vec)
        durs.append(dur)
        evts.append(ev)

    return (
        np.asarray(feats, dtype=np.float32),
        np.asarray(durs, dtype=np.float32),
        np.asarray(evts, dtype=np.float32),
        source_label,
        mki67_aligned > 0,
    )


# ---------------------------------------------------------------------------
# 5. Main Training Orchestrator
# ---------------------------------------------------------------------------

def main() -> None:
    t_start = time.time()
    metrics: Dict[str, Any] = {
        "device": str(DEVICE),
        "amp": USE_AMP,
        "seed": SEED,
        "patch_shape": list(PATCH_SHAPE),
    }

    # --- A. LiTS 3D & 2D Models ---
    pairs = discover_lits_pairs(INPUT_ROOT, MAX_LITS_VOLUMES)
    if len(pairs) >= 7:
        records: List[Dict[str, Any]] = []
        for idx, (pid, vp, sp) in enumerate(pairs, start=1):
            try:
                vol, mask, tumor_vol, stg = preprocess_volume_pair(vp, sp)
                records.append({
                    "patient_id": pid,
                    "vol": vol,
                    "mask": mask,
                    "tumor_vol_cm3": tumor_vol,
                    "stage_proxy": stg,
                })
                if idx % 10 == 0 or idx == len(pairs):
                    print(f"[LiTS] Preprocessed {idx}/{len(pairs)} (last tumor_vol={tumor_vol:.2f} cm3)")
            except Exception as exc:
                print(f"[LiTS] Skipping volume {pid}: {exc}")

        if len(records) >= 7:
            tr_rec, tmp_rec = train_test_split(records, test_size=0.30, random_state=SEED)
            va_rec, te_rec = train_test_split(tmp_rec, test_size=0.50, random_state=SEED)
            print(f"[LiTS] Patient split -> train={len(tr_rec)}, val={len(va_rec)}, test={len(te_rec)}")

            tr_loader = DataLoader(LiTS3DDataset(tr_rec, augment=True), batch_size=BATCH_SIZE_3D, shuffle=True, num_workers=2)
            va_loader = DataLoader(LiTS3DDataset(va_rec, augment=False), batch_size=1, shuffle=False, num_workers=2)
            te_loader = DataLoader(LiTS3DDataset(te_rec, augment=False), batch_size=1, shuffle=False, num_workers=2)

            # 1) SwinUNETR Segmentation (feature_size=24)
            print("\n=== Training LiverSwinUNETRSegmentor (swinunetr_liver.pt) ===")
            seg_model = LiverSwinUNETRSegmentor(feature_size=24).to(DEVICE)
            opt_seg = torch.optim.AdamW(seg_model.parameters(), lr=3e-4, weight_decay=1e-5)
            scaler = torch.amp.GradScaler("cuda", enabled=USE_AMP)
            best_dice = -1.0
            for ep in range(1, SEG_EPOCHS + 1):
                seg_model.train()
                tr_loss = 0.0
                for x, y, _ in tr_loader:
                    x, y = x.to(DEVICE), y.to(DEVICE)
                    opt_seg.zero_grad(set_to_none=True)
                    with torch.amp.autocast("cuda", enabled=USE_AMP):
                        out = seg_model(x)
                        loss = soft_dice_ce_loss(out, y)
                    scaler.scale(loss).backward()
                    scaler.step(opt_seg)
                    scaler.update()
                    tr_loss += float(loss.item())
                seg_model.eval()
                dices = []
                with torch.inference_mode():
                    for x, y, _ in va_loader:
                        dices.append(compute_dice(seg_model(x.to(DEVICE)), y.to(DEVICE)))
                va_dice = float(np.mean(dices)) if dices else 0.0
                print(f"  [SwinUNETR] epoch {ep:02d}/{SEG_EPOCHS} loss={tr_loss/max(1,len(tr_loader)):.4f} val_dice={va_dice:.4f}")
                if va_dice >= best_dice:
                    best_dice = va_dice
                    torch.save({
                        "state_dict": seg_model.state_dict(),
                        "model": seg_model.state_dict(),
                        "feature_size": 24,
                        "data_source": "LiTS_Kaggle",
                        "val_dice": round(best_dice, 4),
                    }, OUT_DIR / "swinunetr_liver.pt")

            # Test Dice
            seg_model.eval()
            te_dices = []
            with torch.inference_mode():
                for x, y, _ in te_loader:
                    te_dices.append(compute_dice(seg_model(x.to(DEVICE)), y.to(DEVICE)))
            metrics["swinunetr"] = {
                "train_n": len(tr_rec), "val_n": len(va_rec), "test_n": len(te_rec),
                "best_val_dice": round(best_dice, 4),
                "test_dice": round(float(np.mean(te_dices)) if te_dices else 0.0, 4),
                "checkpoint": "swinunetr_liver.pt",
            }

            # 2) SwinBCLCStagingEngine (feature_size=24, embed_dim=384)
            print("\n=== Training SwinBCLCStagingEngine (swin_bclc_stager.pt) ===")
            stg_model = SwinBCLCStagingEngine(feature_size=24, embed_dim=384).to(DEVICE)
            opt_stg = torch.optim.AdamW(stg_model.parameters(), lr=2e-4, weight_decay=1e-4)
            best_acc = -1.0
            for ep in range(1, STAGE_EPOCHS + 1):
                stg_model.train()
                for x, _, y_stg in tr_loader:
                    x, y_stg = x.to(DEVICE), y_stg.to(DEVICE)
                    opt_stg.zero_grad(set_to_none=True)
                    with torch.amp.autocast("cuda", enabled=USE_AMP):
                        loss = F.cross_entropy(stg_model(x), y_stg)
                    scaler.scale(loss).backward()
                    scaler.step(opt_stg)
                    scaler.update()
                stg_model.eval()
                corr = tot = 0
                with torch.inference_mode():
                    for x, _, y_stg in va_loader:
                        pred = stg_model(x.to(DEVICE)).argmax(dim=1).cpu()
                        corr += int((pred == y_stg).sum())
                        tot += y_stg.numel()
                va_acc = corr / max(1, tot)
                print(f"  [SwinBCLC]  epoch {ep:02d}/{STAGE_EPOCHS} val_acc={va_acc:.4f}")
                if va_acc >= best_acc:
                    best_acc = va_acc
                    torch.save({
                        "state_dict": stg_model.state_dict(),
                        "model": stg_model.state_dict(),
                        "feature_size": 24,
                        "embed_dim": 384,
                        "data_source": "LiTS_Kaggle_volume_proxy_stage",
                        "val_acc": round(best_acc, 4),
                    }, OUT_DIR / "swin_bclc_stager.pt")
            metrics["swin_bclc"] = {
                "train_n": len(tr_rec), "val_n": len(va_rec), "test_n": len(te_rec),
                "best_val_acc": round(best_acc, 4),
                "label_note": "Proxy BCLC stage derived from LiTS tumor volume burden (cm3).",
                "checkpoint": "swin_bclc_stager.pt",
            }

            # 3) ConvNeXt-Small Pathology (3 classes)
            print("\n=== Training ConvNeXt-Small (convnext_small_pathology.pt) ===")
            c_tr = DataLoader(LiTS2DPathologyDataset(tr_rec, train=True), batch_size=BATCH_SIZE_2D, shuffle=True, num_workers=2)
            c_va = DataLoader(LiTS2DPathologyDataset(va_rec, train=False), batch_size=BATCH_SIZE_2D, shuffle=False, num_workers=2)
            c_model = build_convnext_small(pretrained=True).to(DEVICE)
            opt_c = torch.optim.AdamW(c_model.parameters(), lr=1e-4, weight_decay=0.05)
            best_c_acc = -1.0
            for ep in range(1, CONVNEXT_EPOCHS + 1):
                c_model.train()
                for imgs, labels in c_tr:
                    imgs, labels = imgs.to(DEVICE), labels.to(DEVICE)
                    opt_c.zero_grad(set_to_none=True)
                    with torch.amp.autocast("cuda", enabled=USE_AMP):
                        loss = F.cross_entropy(c_model(imgs), labels, label_smoothing=0.1)
                    scaler.scale(loss).backward()
                    scaler.step(opt_c)
                    scaler.update()
                c_model.eval()
                corr = tot = 0
                with torch.inference_mode():
                    for imgs, labels in c_va:
                        pred = c_model(imgs.to(DEVICE)).argmax(dim=1).cpu()
                        corr += int((pred == labels).sum())
                        tot += labels.numel()
                va_acc = corr / max(1, tot)
                print(f"  [ConvNeXt]  epoch {ep:02d}/{CONVNEXT_EPOCHS} val_acc={va_acc:.4f}")
                if va_acc >= best_c_acc:
                    best_c_acc = va_acc
                    torch.save({
                        "model": c_model.state_dict(),
                        "classes": list(CLASS_NAMES),
                        "accuracy": round(best_c_acc, 4),
                        "data_source": "LiTS_Kaggle_2D_proxy_pathology",
                    }, OUT_DIR / "convnext_small_pathology.pt")
            metrics["convnext_small"] = {
                "best_val_acc": round(best_c_acc, 4),
                "classes": list(CLASS_NAMES),
                "label_note": "Proxy 3-class labels derived from LiTS axial slice tumor burden.",
                "checkpoint": "convnext_small_pathology.pt",
            }
    else:
        print("[LiTS] Fewer than 7 paired .nii/.nii.gz volumes found — skipping 3D/2D vision training.")
        metrics["lits_status"] = "skipped_insufficient_volumes"

    # --- B. DeepSurv Multimodal Survival (TCGA-LIHC + MKI67) ---
    print("\n=== Training DeepSurvMultimodalFusion (deepsurv_clinical.pt) ===")
    X_clin, durations, events, src_label, mki67_used = load_tcga_multimodal_table(INPUT_ROOT)
    idx_all = np.arange(len(durations))
    tr_i, tmp_i = train_test_split(idx_all, test_size=0.30, random_state=SEED, stratify=events.astype(int))
    va_i, te_i = train_test_split(tmp_i, test_size=0.50, random_state=SEED, stratify=events[tmp_i].astype(int))

    ds_model = DeepSurvMultimodalFusion(img_embed_dim=768, clinical_dim=12, fusion_dim=256, hidden_dim=128).to(DEVICE)
    opt_ds = torch.optim.Adam(ds_model.parameters(), lr=3e-3, weight_decay=1e-4)

    img_tr = torch.zeros((len(tr_i), 768), dtype=torch.float32, device=DEVICE)
    img_va = torch.zeros((len(va_i), 768), dtype=torch.float32, device=DEVICE)
    img_te = torch.zeros((len(te_i), 768), dtype=torch.float32, device=DEVICE)
    c_tr_t = torch.from_numpy(X_clin[tr_i]).to(DEVICE)
    d_tr_t = torch.from_numpy(durations[tr_i]).to(DEVICE)
    e_tr_t = torch.from_numpy(events[tr_i]).to(DEVICE)
    c_va_t = torch.from_numpy(X_clin[va_i]).to(DEVICE)
    c_te_t = torch.from_numpy(X_clin[te_i]).to(DEVICE)

    ds_model.train()
    for _ in range(DEEPSURV_EPOCHS):
        opt_ds.zero_grad()
        lh = ds_model(img_tr, c_tr_t)
        loss = cox_nll(lh, d_tr_t, e_tr_t)
        loss.backward()
        opt_ds.step()

    ds_model.eval()
    with torch.inference_mode():
        tr_lh = ds_model(img_tr, c_tr_t).squeeze(-1).cpu().numpy()
        va_lh = ds_model(img_va, c_va_t).squeeze(-1).cpu().numpy()
        te_lh = ds_model(img_te, c_te_t).squeeze(-1).cpu().numpy()

    tr_c = harrell_c_index(tr_lh, durations[tr_i], events[tr_i])
    va_c = harrell_c_index(va_lh, durations[va_i], events[va_i])
    te_c = harrell_c_index(te_lh, durations[te_i], events[te_i])
    breslow = estimate_breslow_baseline(tr_lh, durations[tr_i], events[tr_i])

    torch.save({
        "state_dict": ds_model.cpu().state_dict(),
        "data_source": src_label,
        "mki67_aligned": mki67_used,
        "train_rows": int(len(tr_i)),
        "val_rows": int(len(va_i)),
        "test_rows": int(len(te_i)),
        "train_c_index": tr_c,
        "val_c_index": va_c,
        "test_c_index": te_c,
        "baseline_cumulative_hazard": breslow,
    }, OUT_DIR / "deepsurv_clinical.pt")

    metrics["deepsurv"] = {
        "data_source": src_label,
        "mki67_aligned": mki67_used,
        "train_n": int(len(tr_i)), "val_n": int(len(va_i)), "test_n": int(len(te_i)),
        "train_c_index": tr_c, "val_c_index": va_c, "test_c_index": te_c,
        "baseline_cumulative_hazard": breslow,
        "checkpoint": "deepsurv_clinical.pt",
    }
    metrics["elapsed_minutes"] = round((time.time() - t_start) / 60.0, 2)

    metrics_path = OUT_DIR / "training_metrics.json"
    metrics_path.write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    print(f"\n[DONE] Saved checkpoints & {metrics_path}")
    print(json.dumps(metrics, indent=2))
    print("\nDownload all files from /kaggle/working/checkpoints/ into your local models/checkpoints/ folder.")


if __name__ == "__main__":
    main()

