# HepatoCopilot – AI-Powered Liver Disease & Cancer Clinical Decision-Support Platform

A clinician decision-support prototype for hepatologists, radiologists, and tumor boards. **Not an autonomous diagnosis system** — all AI outputs require verification by a qualified clinician alongside patient history, imaging, and pathology.

## Project Structure

```text
backend/            FastAPI API server (/api/v1/analyze, /api/classify, /api/segment, /api/lirads-assess, /api/patient-risk, /api/patients/{id}/timeline/pdf)
frontend/           React 19 + Vite + Three.js multi-portal dashboard (Doctor, Hospital Admin, Lab Tech)
flutter_dashboard/  Companion Flutter UI scaffold
models/             nnU-Net v2 CLI wrapper, ConvNeXt-Small trainer/predictor, baseline scripts
dataset/            Local dataset placement directory (ignored for large medical volumes/weights)
```

## Setup & Running Locally

### Backend (FastAPI + Uvicorn)

```powershell
python -m pip install -r backend/requirements.txt
python -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

* API docs: `http://127.0.0.1:8000/docs`
* Optional training dependency (`nnunetv2` CLI): `python -m pip install -r models/requirements.txt`

### Frontend (React + Vite)

```powershell
cd frontend
npm install
npm run dev
```

* Dashboard: `http://localhost:5173/`
* Convenience launcher: `./start.ps1`

## Datasets & Checkpoints (Not Bundled in Git)

Large imaging volumes and trained checkpoints are excluded from version control (`.gitignore`):

1. **Clinical Tabular Data (UCI HCC Survival)**: Download `hcc-data.txt` and `hcc-description.txt` from the UCI Machine Learning Repository (HCC Survival dataset) and place them in `dataset/clinical/`. Used by `models/train_hcc_baseline.py`.
2. **3D CT Segmentation Volumes (LiTS / NIfTI)**: Place aligned `.nii.gz` scans under `dataset/images/` and masks under `dataset/labels/`, then follow `models/README.md` to prepare and train `nnUNetv2` (`nnUNet_raw`, `nnUNet_preprocessed`, `nnUNet_results`).
3. **Lesion Pathology Classifier (ConvNeXt-Small)**: Export patches to `classification-data/{train,val}/{HCC,Benign Hemangioma,Metastasis}/`, train with `models/convnext_classifier.py`, and save checkpoint to `models/checkpoints/convnext_small_pathology.pt`.
4. **TCGA-LIHC Clinical Survival & Optional Genomics**: Run `python scripts/fetch_datasets.py` to download open-access GDC TCGA-LIHC clinical survival metadata + UCI HCC Survival into ignored `data_cache/`. Run `python scripts/prepare_and_audit_data.py` to generate leakage-free split & bias audits (`data_cache/splits_audit.json`, `data_cache/bias_audit.json`), and `python models/train_deepsurv_tabular.py` to produce `models/checkpoints/deepsurv_clinical.pt` and `models/checkpoints/shap_surrogate.pkl`. Optional bulk TCGA-LIHC RNA-seq/mutation tables may be placed at `data_cache/tcga_lihc_genomics.tsv` or passed inline via `genomic_features`.

> **Demo / Prototype Disclosure:** When 3D imaging checkpoints are absent, `/api/classify`, `/api/segment`, and `/api/stage-tissue` return structured fallback payloads. In `/api/v1/analyze`, each module reports explicit provenance flags (`trained`, `untrained_weights`, or `fallback_demo`). RAG reporting uses FAISS retrieval over 9 curated guideline excerpts with deterministic template synthesis by default (optional env-gated LLM via `RAG_LLM_PROVIDER=openai|ollama`). KPI values labeled **Target Benchmark** in the UI are evaluation goals rather than validated clinical results.

## Deterministic Demo Fallback Path (For Live Review)

For repeatable, offline-safe walkthroughs without GPU or LiTS volumes:

1. Start backend (`python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000`) and frontend (`cd frontend && npm run dev`).
2. Open the **Predictions** cockpit (`http://localhost:5173/` → Doctor Portal → Predictions) with preset **`PT-10482` (James Morrison)** and `fast_mode=True` (default, no CT upload required).
3. Expected live outputs from `/api/v1/analyze`:
   - `module2_segmentation` & `module3_staging`: `weights_status = "fallback_demo"` (fast 3D CNN + sphere volume estimate)
   - `module4_prognosis`: `weights_status = "trained"` / `data_source = "GDC_TCGA_LIHC"` (if `deepsurv_clinical.pt` exists; else `untrained_weights`)
   - `module5_xai.tabular_shap`: `surrogate_source = "UCI_HCC"` (if `shap_surrogate.pkl` exists; else `synthetic_reference_fallback`) + base64 `axial`/`coronal`/`sagittal` Grad-CAM PNG overlays
   - `clinical_rules`: deterministic ACR LI-RADS v2018 (`LR-5`) and ALBI/FIB-4/APRI/Child-Pugh scores
   - `module6_rag`: deterministic `template_fallback` grounded in FAISS guideline retrieval + explicit non-autonomous disclaimer
4. Click **Download PDF** (calls `POST /api/v1/report/pdf`) to export the printable summary with provenance flags and disclaimer.
   *(Note: without an uploaded `.nii.gz`, the synthetic fallback CT volume uses `torch.randn`, so CNN logits/Grad-CAM pixels can vary slightly while lab scores, LI-RADS, SHAP, RAG pathway, and disclaimer remain deterministic.)*

## Verification

```powershell
python scripts/fetch_datasets.py
python scripts/prepare_and_audit_data.py
python models/train_deepsurv_tabular.py
python -m unittest discover -s backend -p "test_*.py"
cd frontend && npm run build
```
