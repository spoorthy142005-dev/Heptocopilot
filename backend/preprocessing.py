"""
Module 1: 3D Ingestion & Preprocessing Engine for HepatoCopilot.

Processes volumetric CT scans (NIfTI / DICOM) using TorchIO:
- Smart label detection: if an anatomical segmentation mask ({0, 1, 2}) is supplied
  (e.g., dataset/samples/sample_lits_103.nii), maps 0 -> -100 HU, 1 -> +60 HU (liver),
  and 2 -> +140 HU (tumor lesion) for clean anatomical contrast.
- Intensity Windowing: Liver/HCC window [-100, +250] HU
- Isotropic Resampling: Uniform 1.0mm x 1.0mm x 1.0mm voxel grid
- Intensity Normalization: Z-Score standardization ignoring background (< -100 HU)
- Formats output to 5D PyTorch tensor [1, 1, Depth, Height, Width]
"""

from __future__ import annotations

from pathlib import Path
from typing import Dict, Optional, Tuple, Union

import numpy as np
import torch

_SAMPLE_VOLUME_CACHE: Dict[str, Tuple[torch.Tensor, np.ndarray, str]] = {}


def _is_label_volume(arr: np.ndarray) -> bool:
    """Return True if array looks like a discrete anatomical label mask (e.g., {0, 1, 2})."""
    a_min, a_max = float(np.nanmin(arr)), float(np.nanmax(arr))
    if a_min < 0.0 or a_max > 10.0:
        return False
    sample = arr.ravel()[:: max(1, arr.size // 50000)]
    uniq = np.unique(sample)
    return len(uniq) <= 6 and np.all(np.isclose(uniq, np.round(uniq)))


def _map_labels_to_hu(arr: np.ndarray) -> np.ndarray:
    """Map LiTS discrete label values {0, 1, 2} to representative Hounsfield Units."""
    hu = np.full(arr.shape, -100.0, dtype=np.float32)
    hu[np.round(arr) == 1] = 60.0   # real liver parenchyma
    hu[np.round(arr) >= 2] = 140.0  # real tumor lesion
    return hu


def load_cached_sample_lits_volume(
    sample_path: Union[str, Path],
    target_shape: Tuple[int, int, int] = (64, 96, 96),
) -> Tuple[torch.Tensor, np.ndarray, str]:
    """Load, smart-map, resize to Kaggle training shape (64, 96, 96), Z-normalize, and cache."""
    import nibabel as nib
    from scipy.ndimage import zoom as nd_zoom

    p = Path(sample_path).resolve()
    key = f"{p}:{target_shape}"
    if key in _SAMPLE_VOLUME_CACHE:
        t, m, label_mode = _SAMPLE_VOLUME_CACHE[key]
        return t.clone(), m, label_mode

    img = nib.load(str(p))
    raw = np.asarray(img.dataobj, dtype=np.float32)
    # Transpose NIfTI [W, H, D] -> [D, H, W]
    raw = np.transpose(raw, (2, 1, 0))

    if _is_label_volume(raw):
        hu = _map_labels_to_hu(raw)
        liver_mask = (np.round(raw) >= 1).astype(np.float32)
        mode = "label_to_hu"
    else:
        hu = np.clip(raw, -100.0, 250.0)
        liver_mask = (hu > -90.0).astype(np.float32)
        mode = "raw_ct_hu"

    # Crop tightly around foreground anatomy with padding so liver fills the frame crisply
    fg_idx = np.argwhere(liver_mask > 0.5)
    if len(fg_idx) > 0:
        z0, y0, x0 = np.maximum(0, fg_idx.min(axis=0) - 8)
        z1, y1, x1 = np.minimum(hu.shape, fg_idx.max(axis=0) + 9)
        hu = hu[z0:z1, y0:y1, x0:x1]
        liver_mask = liver_mask[z0:z1, y0:y1, x0:x1]

    factors = [t / max(1, s) for t, s in zip(target_shape, hu.shape)]
    hu_r = nd_zoom(hu, factors, order=1).astype(np.float32)
    mask_r = (nd_zoom(liver_mask, factors, order=0) > 0.5).astype(np.float32)

    fg = hu_r > -95.0
    if np.any(fg):
        mu = float(hu_r[fg].mean())
        sd = float(hu_r[fg].std())
        vol = np.where(fg, (hu_r - mu) / max(sd, 1e-4), -1.6).astype(np.float32)
    else:
        vol = np.zeros_like(hu_r, dtype=np.float32)

    tensor_5d = torch.from_numpy(vol).unsqueeze(0).unsqueeze(0)  # [1, 1, D, H, W]
    _SAMPLE_VOLUME_CACHE[key] = (tensor_5d, mask_r, mode)
    return tensor_5d.clone(), mask_r, mode


def preprocess_3d_ct(
    input_nifti_path: Union[str, Path],
    output_nifti_path: Optional[Union[str, Path]] = None,
    max_shape: Optional[Tuple[int, int, int]] = None,
) -> torch.Tensor:
    """
    Load and preprocess a 3D CT volume for deep learning models.

    Args:
        input_nifti_path: Path to raw input CT file (.nii, .nii.gz) or DICOM directory.
        output_nifti_path: Optional destination path to save preprocessed NIfTI volume.

    Returns:
        torch.Tensor: 5D PyTorch tensor with shape [1, 1, Depth, Height, Width] (float32).
    """
    import torchio as tio

    input_path = Path(input_nifti_path)
    if not input_path.exists():
        raise FileNotFoundError(f"Input CT volume not found: {input_path}")

    # Fast memory-safe nibabel path for large .nii / .nii.gz uploads (avoids multi-GB tio.Resample OOM)
    lname = input_path.name.lower()
    if max_shape is not None and (lname.endswith(".nii") or lname.endswith(".nii.gz")):
        import nibabel as nib
        from scipy.ndimage import zoom as nd_zoom

        img = nib.load(str(input_path))
        arr = np.asarray(img.dataobj, dtype=np.float32)
        if arr.ndim == 4:
            arr = arr[..., 0]
        if arr.ndim != 3:
            raise ValueError(f"Expected 3D NIfTI volume, got shape {arr.shape}")
        # NIfTI [W, H, D] -> [D, H, W]
        arr = np.transpose(arr, (2, 1, 0))
        if _is_label_volume(arr):
            hu = _map_labels_to_hu(arr)
        else:
            hu = np.clip(arr, -100.0, 250.0)
        # Resize directly to target shape if larger than max_shape
        td, th, tw = max_shape
        if arr.shape[0] * arr.shape[1] * arr.shape[2] > td * th * tw:
            factors = [t / max(1, s) for t, s in zip(max_shape, hu.shape)]
            hu = nd_zoom(hu, factors, order=1).astype(np.float32)
        fg = hu > -98.0
        if np.any(fg):
            mu = float(hu[fg].mean())
            sd = float(hu[fg].std())
            norm = np.where(fg, (hu - mu) / max(sd, 1e-4), -1.6).astype(np.float32)
        else:
            norm = np.zeros_like(hu, dtype=np.float32)
        return torch.from_numpy(norm).unsqueeze(0).unsqueeze(0)

    # 1. Load raw 3D CT volume (NIfTI or DICOM series)
    image = tio.ScalarImage(input_path)
    raw_np = image.data.float().numpy()

    # Smart mapping if a discrete label mask ({0, 1, 2}) is uploaded
    if _is_label_volume(raw_np):
        mapped = _map_labels_to_hu(raw_np)
        image = tio.ScalarImage(tensor=torch.from_numpy(mapped), affine=image.affine)

    # 2. Build preprocessing pipeline
    transform = tio.Compose([
        tio.Clamp(out_min=-100.0, out_max=250.0),
        tio.Resample(target=(1.0, 1.0, 1.0)),
        tio.ZNormalization(masking_method=lambda x: x > -100.0),
    ])

    transformed_image = transform(image)

    # 3. Optional persistence of preprocessed NIfTI volume with updated 1mm affine
    if output_nifti_path is not None:
        out_path = Path(output_nifti_path)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        transformed_image.save(out_path)

    # 4. Format to 5D PyTorch Tensor [1, 1, Depth, Height, Width]
    raw_data = transformed_image.data.float()  # shape: [1, W, H, D]
    tensor_5d = raw_data.permute(0, 3, 2, 1).unsqueeze(0)  # shape: [1, 1, D, H, W]

    return tensor_5d


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Preprocess 3D CT volume for HepatoCopilot")
    parser.add_argument("--input", required=True, help="Input NIfTI volume path or DICOM folder")
    parser.add_argument("--output", default=None, help="Optional output NIfTI file path")
    args = parser.parse_args()

    processed_tensor = preprocess_3d_ct(args.input, args.output)
    print(f"Preprocessed 5D Tensor Shape: {list(processed_tensor.shape)}")
    print(f"Tensor Dtype: {processed_tensor.dtype}")
    print(f"Intensity Range: min={processed_tensor.min():.4f}, max={processed_tensor.max():.4f}")
