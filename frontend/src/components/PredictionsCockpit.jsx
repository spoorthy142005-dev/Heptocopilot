import React, { useState, useEffect, useCallback } from 'react'
import {
  Activity, BrainCircuit, Layers, Target, Sparkles, Stethoscope,
  AlertTriangle, CheckCircle2, ChevronRight, Upload, Play, RefreshCw,
  FileText, Download, Copy, Check, BarChart2, TrendingUp, ShieldAlert,
  HeartPulse, Microscope, Info, ArrowUpRight, ArrowDownRight, Clock,
  User, Database, Zap, Cpu, Award
} from 'lucide-react'

import { apiFetch, downloadPdfReport, parseApiError } from '../apiClient'

const WEIGHTS_BADGE_META = {
  trained: { label: 'trained', bg: 'rgba(16,185,129,0.14)', color: '#047857', border: 'rgba(16,185,129,0.35)' },
  untrained_weights: { label: 'untrained_weights', bg: 'rgba(245,158,11,0.14)', color: '#b45309', border: 'rgba(245,158,11,0.35)' },
  fallback_demo: { label: 'fallback_demo', bg: 'rgba(100,116,139,0.14)', color: '#334155', border: 'rgba(100,116,139,0.35)' },
}

function WeightsBadge({ status }) {
  if (!status) return null
  const m = WEIGHTS_BADGE_META[status] || WEIGHTS_BADGE_META.fallback_demo
  return (
    <span
      style={{
        display: 'inline-block',
        marginTop: '4px',
        padding: '1px 7px',
        borderRadius: '999px',
        fontSize: '10px',
        fontWeight: 700,
        letterSpacing: '0.2px',
        background: m.bg,
        color: m.color,
        border: `1px solid ${m.border}`,
      }}
    >
      {m.label}
    </span>
  )
}

const PRESET_PATIENTS = [
  {
    id: 'PT-10482',
    name: 'James Morrison',
    age: 58,
    gender: 'Male',
    mrn: 'MRN-88401',
    afp: 450.0,
    albumin: 3.2,
    bilirubin: 1.8,
    alt: 55.0,
    ast: 62.0,
    platelets: 120.0,
    inr: 1.25,
    creatinine: 1.1,
    cirrhosis: true,
    lesion_diameter_mm: 28.5,
    arterial_hyperenhancement: true,
    washout: true,
    image: '/ct_scans/james_morrison_ct.jpg',
    expectedStage: 'BCLC Stage B (Intermediate)',
  },
  {
    id: 'PT-10476',
    name: 'Eleanor Vance',
    age: 64,
    gender: 'Female',
    mrn: 'MRN-88219',
    afp: 18.0,
    albumin: 4.1,
    bilirubin: 0.8,
    alt: 28.0,
    ast: 32.0,
    platelets: 210.0,
    inr: 1.05,
    creatinine: 0.9,
    cirrhosis: false,
    lesion_diameter_mm: 16.0,
    arterial_hyperenhancement: false,
    washout: false,
    image: '/ct_scans/eleanor_vance_ct.jpg',
    expectedStage: 'BCLC Stage 0/A (Early)',
  },
  {
    id: 'PT-10471',
    name: 'Robert Chen',
    age: 51,
    gender: 'Male',
    mrn: 'MRN-88104',
    afp: 980.0,
    albumin: 2.8,
    bilirubin: 2.9,
    alt: 78.0,
    ast: 92.0,
    platelets: 85.0,
    inr: 1.55,
    creatinine: 1.4,
    cirrhosis: true,
    lesion_diameter_mm: 48.0,
    arterial_hyperenhancement: true,
    washout: true,
    image: '/ct_scans/robert_chen_ct.jpg',
    expectedStage: 'BCLC Stage C (Advanced)',
  },
  {
    id: 'PT-10469',
    name: 'Maria Santos',
    age: 49,
    gender: 'Female',
    mrn: 'MRN-88055',
    afp: 280.0,
    albumin: 3.5,
    bilirubin: 1.4,
    alt: 44.0,
    ast: 50.0,
    platelets: 155.0,
    inr: 1.18,
    creatinine: 1.0,
    cirrhosis: false,
    lesion_diameter_mm: 24.0,
    arterial_hyperenhancement: true,
    washout: true,
    image: '/ct_scans/maria_santos_ct.jpg',
    expectedStage: 'BCLC Stage B (Intermediate)',
  }
]

export default function PredictionsCockpit({ onNotice }) {
  const [selectedPreset, setSelectedPreset] = useState(PRESET_PATIENTS[0])
  const [patientId, setPatientId] = useState(PRESET_PATIENTS[0].id)
  const [patientName, setPatientName] = useState(PRESET_PATIENTS[0].name)
  const [age, setAge] = useState(PRESET_PATIENTS[0].age)
  const [gender, setGender] = useState(PRESET_PATIENTS[0].gender)
  const [mrn, setMrn] = useState(PRESET_PATIENTS[0].mrn)

  // Clinical biomarkers
  const [afp, setAfp] = useState(PRESET_PATIENTS[0].afp)
  const [albumin, setAlbumin] = useState(PRESET_PATIENTS[0].albumin)
  const [bilirubin, setBilirubin] = useState(PRESET_PATIENTS[0].bilirubin)
  const [alt, setAlt] = useState(PRESET_PATIENTS[0].alt)
  const [ast, setAst] = useState(PRESET_PATIENTS[0].ast)
  const [platelets, setPlatelets] = useState(PRESET_PATIENTS[0].platelets)
  const [inr, setInr] = useState(PRESET_PATIENTS[0].inr)
  const [creatinine, setCreatinine] = useState(PRESET_PATIENTS[0].creatinine)
  const [cirrhosis, setCirrhosis] = useState(PRESET_PATIENTS[0].cirrhosis)
  const [diameterMm, setDiameterMm] = useState(PRESET_PATIENTS[0].lesion_diameter_mm)
  const [aphe, setAphe] = useState(PRESET_PATIENTS[0].arterial_hyperenhancement)
  const [washout, setWashout] = useState(PRESET_PATIENTS[0].washout)

  // Uploaded CT volume or image
  const [ctFile, setCtFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState(PRESET_PATIENTS[0].image)
  const [blend, setBlend] = useState(65)
  const [camPlane, setCamPlane] = useState('axial')
  const [copiedReport, setCopiedReport] = useState(false)

  // Pipeline execution state
  const [loading, setLoading] = useState(false)
  const [analysisResult, setAnalysisResult] = useState(null)
  const [telemetry, setTelemetry] = useState(null)
  const [apiError, setApiError] = useState('')
  const [healthInfo, setHealthInfo] = useState(null)
  const [activeTab, setActiveTab] = useState('overview')

  // Load a preset patient into inputs
  const handleSelectPreset = (pt) => {
    setSelectedPreset(pt)
    setPatientId(pt.id)
    setPatientName(pt.name)
    setAge(pt.age)
    setGender(pt.gender)
    setMrn(pt.mrn)
    setAfp(pt.afp)
    setAlbumin(pt.albumin)
    setBilirubin(pt.bilirubin)
    setAlt(pt.alt)
    setAst(pt.ast)
    setPlatelets(pt.platelets)
    setInr(pt.inr)
    setCreatinine(pt.creatinine)
    setCirrhosis(pt.cirrhosis)
    setDiameterMm(pt.lesion_diameter_mm)
    setAphe(pt.arterial_hyperenhancement)
    setWashout(pt.washout)
    setCtFile(null)
    setPreviewUrl(pt.image)
    if (onNotice) onNotice(`Loaded patient case: ${pt.name} (${pt.id})`)
  }

  // Handle local file upload (.nii, .nii.gz, .dcm, or .jpg/.png)
  const handleFileUpload = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setCtFile(file)
    if (file.type.startsWith('image/')) {
      const url = URL.createObjectURL(file)
      setPreviewUrl(url)
    } else {
      // For NIfTI files, keep preset preview or show volumetric icon
      setPreviewUrl(selectedPreset?.image || '/ct_scans/james_morrison_ct.jpg')
    }
    if (onNotice) onNotice(`Attached volumetric CT file: ${file.name} (${(file.size / 1024).toFixed(1)} KB)`)
  }

  // Master Unified Pipeline Trigger (/api/v1/analyze)
  const runMasterPipeline = useCallback(async () => {
    setLoading(true)
    setApiError('')
    const t0 = performance.now()

    try {
      let res
      if (ctFile) {
        // Multipart Form Data mode
        const form = new FormData()
        form.append('patient_id', patientId)
        form.append('name', patientName)
        form.append('age', String(age))
        form.append('gender', gender)
        form.append('mrn', mrn)
        form.append('afp', String(afp))
        form.append('albumin', String(albumin))
        form.append('bilirubin', String(bilirubin))
        form.append('alt', String(alt))
        form.append('ast', String(ast))
        form.append('platelets', String(platelets))
        form.append('inr', String(inr))
        form.append('creatinine', String(creatinine))
        form.append('cirrhosis', String(cirrhosis))
        form.append('lesion_diameter_mm', String(diameterMm))
        form.append('arterial_hyperenhancement', String(aphe))
        form.append('washout', String(washout))
        form.append('ct_file', ctFile)

        res = await apiFetch('/api/v1/analyze', {
          method: 'POST',
          body: form,
        })
      } else {
        // JSON payload mode
        const payload = {
          patient_id: patientId,
          name: patientName,
          age: Number(age),
          gender,
          mrn,
          afp: Number(afp),
          albumin: Number(albumin),
          bilirubin: Number(bilirubin),
          alt: Number(alt),
          ast: Number(ast),
          platelets: Number(platelets),
          inr: Number(inr),
          creatinine: Number(creatinine),
          cirrhosis: Boolean(cirrhosis),
          lesion_diameter_mm: Number(diameterMm),
          arterial_hyperenhancement: Boolean(aphe),
          washout: Boolean(washout),
        }

        res = await apiFetch('/api/v1/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      }

      const elapsed = Math.round(performance.now() - t0)

      if (res.ok) {
        const data = await res.json()
        setAnalysisResult(data)
        setTelemetry({
          latencyMs: elapsed,
          status: '200 OK',
          timestamp: new Date().toLocaleTimeString(),
          engine: 'FastAPI v0.110 · PyTorch 2.2 · FAISS',
          modulesRun: 6,
        })
        if (onNotice) {
          onNotice(`Master Multimodal Pipeline complete in ${elapsed}ms! Stage: ${data.stage_predictions?.bclc_stage || data.modules?.module3_staging?.bclc_stage}`)
        }
      } else {
        const msg = await parseApiError(res)
        setTelemetry({
          latencyMs: elapsed,
          status: `HTTP ${res.status}`,
          timestamp: new Date().toLocaleTimeString(),
          engine: 'FastAPI',
          modulesRun: 0,
        })
        throw new Error(msg)
      }
    } catch (err) {
      const msg = err.message || 'Failed to execute multimodal pipeline.'
      setApiError(msg)
      console.error('Error invoking /api/v1/analyze:', err)
      if (onNotice) onNotice(`Pipeline error: ${msg}`)
    } finally {
      setLoading(false)
    }
  }, [ctFile, patientId, patientName, age, gender, mrn, afp, albumin, bilirubin, alt, ast, platelets, inr, creatinine, cirrhosis, diameterMm, aphe, washout, onNotice])

  // Automatically trigger baseline analysis on initial mount
  useEffect(() => {
    apiFetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setHealthInfo(d) })
      .catch(() => {})
    runMasterPipeline()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const handleCopyReport = () => {
    if (!analysisResult?.clinical_report_text) return
    navigator.clipboard.writeText(analysisResult.clinical_report_text)
    setCopiedReport(true)
    setTimeout(() => setCopiedReport(false), 2500)
    if (onNotice) onNotice('Clinical RAG Report copied to clipboard!')
  }

  const handleDownloadPdf = async () => {
    if (!analysisResult) return
    setApiError('')
    try {
      const { filename } = await downloadPdfReport(
        '/api/v1/report/pdf',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(analysisResult),
        },
        `HepatoCopilot_Report_${analysisResult.patient_id || patientId}.pdf`
      )
      if (onNotice) onNotice(`Downloaded clinical decision-support PDF: ${filename}`)
    } catch (err) {
      const msg = err.message || 'PDF export failed.'
      setApiError(msg)
      if (onNotice) onNotice(`PDF export failed: ${msg}`)
    }
  }

  // Extract nested or top-level fields cleanly
  const metrics = analysisResult?.metrics || {}
  const stageData = analysisResult?.stage_predictions || analysisResult?.modules?.module3_staging || {}
  const prognosis = analysisResult?.hazard_scores || analysisResult?.modules?.module4_prognosis || {}
  const xai = analysisResult?.modules?.module5_xai || {}
  const rag = analysisResult?.modules?.module6_rag || {}
  const clinicalRules = analysisResult?.modules?.clinical_rules || {}

  const bclcStage = stageData.bclc_stage || 'Stage B'
  const hazardRatio = prognosis.hazard_ratio ? Number(prognosis.hazard_ratio).toFixed(2) : '1.34'
  const riskTier = prognosis.risk_tier || 'Intermediate'
  const medianMonths = prognosis.median_survival_months || '28.4'
  const lesionVol = metrics.lesion_volume_cm3 || 12.14

  return (
    <div className="predictions-cockpit-shell">
      {/* ─── Header & Telemetry Bar ────────────────────────────────────────── */}
      <section className="cockpit-header">
        <div className="header-titles">
          <div className="badge-system-live">
            <span className="live-pulse-dot" />
            <span>UNIFIED FASTAPI MULTIMODAL PIPELINE · /api/v1/analyze</span>
          </div>
          <h1>AI Predictions & Grounded Multimodal Cockpit</h1>
          <p>
            End-to-end execution of Modules 1–6: 3D CT Preprocessing, SwinUNETR Segmentation, Swin BCLC Staging, DeepSurv Prognosis, Dual XAI, and Grounded Clinical RAG.
          </p>
        </div>

        {/* Telemetry pill */}
        <div className="telemetry-card">
          <div className="telemetry-item">
            <span className="telemetry-label"><Cpu size={14} /> FRAMEWORK</span>
            <span className="telemetry-value">PyTorch 2.2 + FAISS</span>
          </div>
          <div className="telemetry-item">
            <span className="telemetry-label"><Zap size={14} /> LATENCY</span>
            <span className="telemetry-value">{telemetry ? `${telemetry.latencyMs} ms` : 'Ready'}</span>
          </div>
          <div className="telemetry-item">
            <span className="telemetry-label"><Activity size={14} /> STATUS</span>
            <span className="telemetry-value" style={{ color: telemetry?.status?.startsWith('HTTP ') ? '#ef4444' : '#10b981' }}>{telemetry?.status || 'Online'}</span>
          </div>
          {healthInfo && (
            <div className="telemetry-item">
              <span className="telemetry-label"><Database size={14} /> MODE</span>
              <span className="telemetry-value" style={{ fontSize: '11px' }}>
                {healthInfo.auth_mode || 'demo'} · {healthInfo.persistence_mode || 'in_memory'}
              </span>
            </div>
          )}
        </div>
      </section>

      {/* ─── Preset Patient Quick Switch Bar ──────────────────────────────── */}
      {apiError && (
        <div
          role="alert"
          style={{
            marginBottom: '12px',
            padding: '10px 14px',
            borderRadius: '10px',
            background: 'rgba(239,68,68,0.08)',
            border: '1px solid rgba(239,68,68,0.35)',
            color: '#991b1b',
            fontSize: '13px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <AlertTriangle size={16} />
          <span style={{ flex: 1 }}>{apiError}</span>
          <button type="button" onClick={() => setApiError('')} style={{ background: 'transparent', border: 'none', color: '#991b1b', cursor: 'pointer', fontWeight: 700 }}>
            ×
          </button>
        </div>
      )}

      <div className="preset-patients-bar">
        <span className="preset-label"><User size={15} /> CLINICAL CASE:</span>
        <div className="preset-pills">
          {PRESET_PATIENTS.map((pt) => (
            <button
              key={pt.id}
              className={`preset-pill ${selectedPreset?.id === pt.id ? 'active' : ''}`}
              onClick={() => handleSelectPreset(pt)}
            >
              <strong>{pt.name}</strong>
              <span>({pt.id} · {pt.gender === 'Female' ? '♀' : '♂'} · AFP {pt.afp})</span>
            </button>
          ))}
        </div>
      </div>

      {/* ─── Main Two-Column Layout: Inputs / Controls vs Live Output ───────── */}
      <div className="cockpit-grid">
        {/* LEFT COLUMN: Input Configuration & Ingestion */}
        <div className="cockpit-input-panel">
          <div className="panel-card-title">
            <Microscope size={18} />
            <h2>Patient Biomarkers & CT Ingestion</h2>
          </div>

          <form onSubmit={(e) => { e.preventDefault(); runMasterPipeline(); }} className="biomarker-form">
            {/* Demographics Row */}
            <div className="form-row-2">
              <div className="input-group">
                <label>Patient ID / MRN</label>
                <input
                  type="text"
                  value={`${patientId} (${mrn})`}
                  onChange={(e) => setPatientId(e.target.value)}
                />
              </div>
              <div className="input-group">
                <label>Age & Gender</label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input
                    type="number"
                    style={{ width: '80px' }}
                    value={age}
                    onChange={(e) => setAge(Number(e.target.value))}
                  />
                  <select value={gender} onChange={(e) => setGender(e.target.value)}>
                    <option value="Male">♂ Male</option>
                    <option value="Female">♀ Female</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Biomarker Grid */}
            <div className="biomarker-inputs-grid">
              <div className="input-group">
                <label>AFP (ng/mL)</label>
                <input
                  type="number"
                  step="0.1"
                  value={afp}
                  onChange={(e) => setAfp(Number(e.target.value))}
                />
              </div>
              <div className="input-group">
                <label>Albumin (g/dL)</label>
                <input
                  type="number"
                  step="0.1"
                  value={albumin}
                  onChange={(e) => setAlbumin(Number(e.target.value))}
                />
              </div>
              <div className="input-group">
                <label>Bilirubin (mg/dL)</label>
                <input
                  type="number"
                  step="0.1"
                  value={bilirubin}
                  onChange={(e) => setBilirubin(Number(e.target.value))}
                />
              </div>
              <div className="input-group">
                <label>ALT (U/L)</label>
                <input
                  type="number"
                  step="1"
                  value={alt}
                  onChange={(e) => setAlt(Number(e.target.value))}
                />
              </div>
              <div className="input-group">
                <label>AST (U/L)</label>
                <input
                  type="number"
                  step="1"
                  value={ast}
                  onChange={(e) => setAst(Number(e.target.value))}
                />
              </div>
              <div className="input-group">
                <label>Platelets (10⁹/L)</label>
                <input
                  type="number"
                  step="1"
                  value={platelets}
                  onChange={(e) => setPlatelets(Number(e.target.value))}
                />
              </div>
            </div>

            {/* Imaging & Morphometry Attributes */}
            <div className="form-subheading">Imaging Morphometry & LI-RADS Criteria</div>
            <div className="morphometry-row">
              <div className="input-group" style={{ flex: 1 }}>
                <label>Max Lesion Diameter (mm)</label>
                <input
                  type="number"
                  step="0.5"
                  value={diameterMm}
                  onChange={(e) => setDiameterMm(Number(e.target.value))}
                />
              </div>

              <div className="checkbox-toggles" style={{ flex: 2 }}>
                <label className="toggle-chip">
                  <input
                    type="checkbox"
                    checked={aphe}
                    onChange={(e) => setAphe(e.target.checked)}
                  />
                  <span>Arterial Enhancement (APHE)</span>
                </label>
                <label className="toggle-chip">
                  <input
                    type="checkbox"
                    checked={washout}
                    onChange={(e) => setWashout(e.target.checked)}
                  />
                  <span>Venous Washout</span>
                </label>
                <label className="toggle-chip">
                  <input
                    type="checkbox"
                    checked={cirrhosis}
                    onChange={(e) => setCirrhosis(e.target.checked)}
                  />
                  <span>Underlying Cirrhosis</span>
                </label>
              </div>
            </div>

            {/* Volumetric CT Scan File Upload */}
            <div className="ct-upload-box">
              <label className="ct-file-label">
                <Upload size={18} />
                <div className="ct-upload-text">
                  <strong>{ctFile ? ctFile.name : 'Attach Volumetric CT Scan (.nii / .nii.gz / .dcm)'}</strong>
                  <span>{ctFile ? `${(ctFile.size / 1024).toFixed(1)} KB uploaded` : 'Optional. If omitted, standard clinical scan will be evaluated.'}</span>
                </div>
                <input
                  type="file"
                  accept=".nii,.nii.gz,.dcm"
                  style={{ display: 'none' }}
                  onChange={handleFileUpload}
                />
              </label>
            </div>

            {/* Submit Action */}
            <button
              type="submit"
              className="run-pipeline-btn"
              disabled={loading}
            >
              {loading ? (
                <>
                  <RefreshCw size={18} className="spin-icon" />
                  <span>Executing Multimodal Neural Pipeline...</span>
                </>
              ) : (
                <>
                  <Play size={18} />
                  <span>RUN MASTER MULTIMODAL AI PIPELINE (/api/v1/analyze)</span>
                </>
              )}
            </button>
          </form>
        </div>

        {/* RIGHT COLUMN: Live Model Visualizations & Metrics */}
        <div className="cockpit-results-panel">
          {/* Top Metric Summary Cards */}
          <div className="result-metrics-banner">
            <div className="banner-metric">
              <span className="banner-label">BCLC STAGE PREDICTION</span>
              <strong className="banner-value stage-val">{bclcStage}</strong>
              <span className="banner-sub">Module 3 · Swin BCLC Staging</span>
              <WeightsBadge status={analysisResult?.modules?.module3_staging?.weights_status} />
            </div>

            <div className="banner-metric">
              <span className="banner-label">PROGNOSTIC HAZARD RATIO</span>
              <strong className="banner-value" style={{ color: riskTier === 'High' ? '#ef4444' : riskTier === 'Intermediate' ? '#f59e0b' : '#10b981' }}>
                HR {hazardRatio}
              </strong>
              <span className="banner-sub">Module 4 · DeepSurv Late-Fusion</span>
              <WeightsBadge status={analysisResult?.modules?.module4_prognosis?.weights_status} />
            </div>

            <div className="banner-metric">
              <span className="banner-label">EST. MEDIAN SURVIVAL</span>
              <strong className="banner-value survival-val">{medianMonths} mo</strong>
              <span className="banner-sub">Cox Proportional Hazards</span>
            </div>

            <div className="banner-metric">
              <span className="banner-label">3D LESION BURDEN</span>
              <strong className="banner-value volume-val">{lesionVol} cm³</strong>
              <span className="banner-sub">Module 2 · SwinUNETR Mask</span>
              <WeightsBadge status={analysisResult?.modules?.module2_segmentation?.weights_status} />
            </div>
          </div>

          {/* Tab Navigation for Detailed Inspection */}
          <div className="cockpit-tabs">
            <button
              className={`tab-btn ${activeTab === 'overview' ? 'active' : ''}`}
              onClick={() => setActiveTab('overview')}
            >
              <BrainCircuit size={15} /> 3D Staging & Survival
            </button>
            <button
              className={`tab-btn ${activeTab === 'xai' ? 'active' : ''}`}
              onClick={() => setActiveTab('xai')}
            >
              <Target size={15} /> Dual XAI (Grad-CAM & SHAP)
            </button>
            <button
              className={`tab-btn ${activeTab === 'rag' ? 'active' : ''}`}
              onClick={() => setActiveTab('rag')}
            >
              <FileText size={15} /> Grounded Clinical RAG Report
            </button>
          </div>

          {/* TAB 1: 3D Staging & DeepSurv Survival */}
          {activeTab === 'overview' && (
            <div className="tab-pane-content">
              {/* Swin Transformer 4-Class Probability Breakdown */}
              <div className="card-section">
                <div className="card-section-header">
                  <h3>Swin Transformer BCLC Disease Stage Distribution</h3>
                  <span className="model-chip">768-dim Spatial Embeddings</span>
                </div>
                <div className="prob-bars-stack">
                  {stageData.stage_probabilities ? (
                    Object.entries(stageData.stage_probabilities).map(([stg, prob]) => {
                      const pct = Math.round(prob * 100)
                      return (
                        <div key={stg} className="prob-bar-row">
                          <span className="stage-name">{stg}</span>
                          <div className="bar-track">
                            <div
                              className="bar-fill"
                              style={{
                                width: `${pct}%`,
                                background: stg.includes('0/A') ? '#10b981' : stg.includes('B') ? '#f59e0b' : '#ef4444'
                              }}
                            />
                          </div>
                          <span className="pct-val">{pct}%</span>
                        </div>
                      )
                    })
                  ) : (
                    <>
                      <div className="prob-bar-row">
                        <span className="stage-name">Stage 0/A</span>
                        <div className="bar-track"><div className="bar-fill" style={{ width: '12%', background: '#10b981' }} /></div>
                        <span className="pct-val">12%</span>
                      </div>
                      <div className="prob-bar-row">
                        <span className="stage-name">Stage B</span>
                        <div className="bar-track"><div className="bar-fill" style={{ width: '74%', background: '#f59e0b' }} /></div>
                        <span className="pct-val">74%</span>
                      </div>
                      <div className="prob-bar-row">
                        <span className="stage-name">Stage C</span>
                        <div className="bar-track"><div className="bar-fill" style={{ width: '10%', background: '#ef4444' }} /></div>
                        <span className="pct-val">10%</span>
                      </div>
                      <div className="prob-bar-row">
                        <span className="stage-name">Stage D</span>
                        <div className="bar-track"><div className="bar-fill" style={{ width: '4%', background: '#94a3b8' }} /></div>
                        <span className="pct-val">4%</span>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* DeepSurv Survival Horizon Gauges */}
              <div className="card-section" style={{ marginTop: '16px' }}>
                <div className="card-section-header">
                  <h3>DeepSurv Multimodal Survival Probability Horizon</h3>
                  <span className="model-chip">Cox Proportional Hazards</span>
                </div>

                {(() => {
                  const sp = prognosis.survival_probabilities || {}
                  const horizons = [
                    { label: '1-Year (12m)', pct: sp['1_year_pct'] },
                    { label: '3-Year (36m)', pct: sp['3_year_pct'] },
                    { label: '5-Year (60m)', pct: sp['5_year_pct'] },
                  ]
                  const curve = Array.isArray(prognosis.survival_curve) ? prognosis.survival_curve : []
                  const svgW = 360
                  const svgH = 110
                  const padL = 32
                  const padR = 12
                  const padT = 10
                  const padB = 22
                  const plotW = svgW - padL - padR
                  const plotH = svgH - padT - padB
                  const linePts = curve.map((pt) => {
                    const x = padL + (Math.min(60, Math.max(0, Number(pt.month) || 0)) / 60) * plotW
                    const y = padT + (1 - Math.min(100, Math.max(0, Number(pt.survival_pct) || 0)) / 100) * plotH
                    return `${x.toFixed(1)},${y.toFixed(1)}`
                  }).join(' ')
                  return (
                    <>
                      <div className="survival-gauges-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                        {horizons.map((h) => {
                          const hasVal = typeof h.pct === 'number' && Number.isFinite(h.pct)
                          const clamped = hasVal ? Math.min(100, Math.max(0, h.pct)) : 0
                          return (
                            <div key={h.label} className="gauge-item">
                              <span className="gauge-time">{h.label}</span>
                              <strong className="gauge-pct">{hasVal ? `${h.pct.toFixed(1)}%` : '—'}</strong>
                              <div className="gauge-mini-bar">
                                <div className="gauge-fill" style={{ width: `${clamped}%` }} />
                              </div>
                            </div>
                          )
                        })}
                      </div>
                      {curve.length > 1 && (
                        <div style={{ marginTop: '14px', padding: '10px 12px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
                          <div style={{ fontSize: '11px', fontWeight: 600, color: '#475569', marginBottom: '6px' }}>
                            60-Month Survival Probability Curve S(t|x)
                          </div>
                          <svg viewBox={`0 0 ${svgW} ${svgH}`} style={{ width: '100%', height: '120px', display: 'block' }}>
                            {[0, 50, 100].map((tick) => {
                              const y = padT + (1 - tick / 100) * plotH
                              return (
                                <g key={tick}>
                                  <line x1={padL} y1={y} x2={svgW - padR} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
                                  <text x={padL - 6} y={y + 3} fontSize="9" fill="#64748b" textAnchor="end">{tick}%</text>
                                </g>
                              )
                            })}
                            {[0, 12, 36, 60].map((mo) => {
                              const x = padL + (mo / 60) * plotW
                              return (
                                <text key={mo} x={x} y={svgH - 6} fontSize="9" fill="#64748b" textAnchor="middle">{mo}m</text>
                              )
                            })}
                            <polyline fill="none" stroke="#0284c7" strokeWidth="2.5" points={linePts} />
                            {curve.map((pt, i) => {
                              const x = padL + (Math.min(60, Math.max(0, Number(pt.month) || 0)) / 60) * plotW
                              const y = padT + (1 - Math.min(100, Math.max(0, Number(pt.survival_pct) || 0)) / 100) * plotH
                              return (
                                <circle key={i} cx={x} cy={y} r="2.8" fill="#0284c7">
                                  <title>{`${pt.month}m: ${pt.survival_pct}%`}</title>
                                </circle>
                              )
                            })}
                          </svg>
                        </div>
                      )}
                    </>
                  )
                })()}

                {/* Clinical Rules & Reserve Scores */}
                <div className="scores-summary-row" style={{ marginTop: '16px' }}>
                  <div className="chip-score">
                    <span>ALBI Grade:</span> <strong>{clinicalRules.albi_grade || 'Grade 2'} ({clinicalRules.albi_score || -2.1})</strong>
                  </div>
                  <div className="chip-score">
                    <span>Child-Pugh:</span> <strong>Class {clinicalRules.child_pugh_class || 'A'} ({clinicalRules.child_pugh_points || 5} pts)</strong>
                  </div>
                  <div className="chip-score">
                    <span>FIB-4 Index:</span> <strong>{clinicalRules.fib4_index || 2.8}</strong>
                  </div>
                  <div className="chip-score">
                    <span>LI-RADS:</span> <strong style={{ color: '#ef4444' }}>{clinicalRules.lirads_category || 'LR-5'}</strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Dual Explainable AI (3D Grad-CAM & Tabular SHAP) */}
          {activeTab === 'xai' && (
            <div className="tab-pane-content">
              <div className="xai-dual-grid">
                {/* 3D Grad-CAM Slice Viewer */}
                <div className="xai-subcard">
                  <div className="subcard-header">
                    <h4>3D Volumetric Grad-CAM Activation <WeightsBadge status={xai.gradcam_3d?.weights_status} /></h4>
                    <span className="peak-badge">Hotspot Peak: {xai.gradcam_3d?.peak_attention_intensity || 0.94}</span>
                  </div>

                  <div style={{ display: 'flex', gap: '6px', marginBottom: '8px' }}>
                    {['axial', 'coronal', 'sagittal'].map((plane) => (
                      <button
                        key={plane}
                        type="button"
                        onClick={() => setCamPlane(plane)}
                        style={{
                          padding: '4px 10px',
                          fontSize: '11px',
                          fontWeight: 600,
                          borderRadius: '6px',
                          border: '1px solid #cbd5e1',
                          cursor: 'pointer',
                          textTransform: 'capitalize',
                          background: camPlane === plane ? '#0284c7' : '#f8fafc',
                          color: camPlane === plane ? '#ffffff' : '#334155',
                        }}
                      >
                        {plane}
                      </button>
                    ))}
                  </div>
                  <div className="gradcam-screen-box">
                    <img
                      src={previewUrl || '/ct_scans/james_morrison_ct.jpg'}
                      alt={`${camPlane} CT slice`}
                      className="base-ct-img"
                    />
                    {(() => {
                      const camSrc =
                        camPlane === 'axial'
                          ? xai.gradcam_3d?.axial_slice_png
                          : camPlane === 'coronal'
                            ? xai.gradcam_3d?.coronal_slice_png
                            : xai.gradcam_3d?.sagittal_slice_png
                      if (!camSrc) {
                        return (
                          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(15,23,42,0.45)', color: '#f8fafc', fontSize: '11px', padding: '12px', textAlign: 'center' }}>
                            Run analysis to generate live 3D Grad-CAM slice heatmap ({camPlane}).
                          </div>
                        )
                      }
                      return (
                        <img
                          src={camSrc}
                          alt={`Grad-CAM ${camPlane} heatmap`}
                          style={{
                            position: 'absolute',
                            inset: 0,
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                            opacity: blend / 100,
                            pointerEvents: 'none',
                            mixBlendMode: 'screen',
                          }}
                        />
                      )
                    })()}
                    <div className="coordinates-tag">
                      {(() => {
                        const c = xai.gradcam_3d?.hotspot_coords
                        if (!c) return 'Hotspot: pending run'
                        if (Array.isArray(c)) return `Hotspot (Z, Y, X): ${c.join(', ')}`
                        return `Hotspot — Z: ${c.depth_idx ?? '-'}, Y: ${c.height_idx ?? '-'}, X: ${c.width_idx ?? '-'}`
                      })()}
                    </div>
                  </div>

                  <div className="blend-slider-wrap">
                    <label>
                      <span>Raw CT</span>
                      <span>Heatmap Opacity: {blend}%</span>
                      <span>Grad-CAM</span>
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={blend}
                      onChange={(e) => setBlend(Number(e.target.value))}
                    />
                  </div>
                </div>

                {/* Tabular TreeSHAP Feature Attributions */}
                <div className="xai-subcard">
                  <div className="subcard-header">
                    <h4>TreeSHAP Biomarker Attributions <WeightsBadge status={xai.tabular_shap?.weights_status} /></h4>
                    <span className="peak-badge">Predicted Risk: {xai.tabular_shap?.predicted_risk_pct ? `${Math.round(xai.tabular_shap.predicted_risk_pct)}%` : '78%'}</span>
                  </div>

                  <div className="shap-drivers-list">
                    {(xai.tabular_shap?.feature_attributions?.slice(0, 6) || xai.tabular_shap?.top_risk_drivers || []).map((driver, idx) => {
                      const sv = Number(driver.shap_value ?? 0)
                      const isRisk = sv > 0 || String(driver.impact || '').toLowerCase().includes('risk')
                      const absScore = Math.abs(sv)
                      const relPct = Number(driver.relative_importance_pct)
                      const pct = Number.isFinite(relPct) && relPct > 0
                        ? Math.min(100, Math.max(4, Math.round(relPct)))
                        : Math.min(100, Math.round(absScore * 100))
                      const valLabel = driver.value !== undefined ? ` (${driver.value}${driver.unit ? ` ${driver.unit}` : ''})` : ''
                      return (
                        <div key={idx} className="shap-driver-item">
                          <div className="driver-top">
                            <span className="driver-name">{driver.feature_name}{valLabel}</span>
                            <span className={`driver-val ${isRisk ? 'risk' : 'protective'}`}>
                              {isRisk ? `+${absScore.toFixed(3)}` : `-${absScore.toFixed(3)}`} {Number.isFinite(relPct) ? `(${relPct.toFixed(1)}%)` : ''}
                            </span>
                          </div>
                          <div className="shap-bar-track">
                            <div
                              className="shap-bar-fill"
                              style={{
                                width: `${pct}%`,
                                background: isRisk ? '#ef4444' : '#10b981'
                              }}
                            />
                          </div>
                        </div>
                      )
                    })}
                    {!(xai.tabular_shap?.feature_attributions?.length || xai.tabular_shap?.top_risk_drivers?.length) && (
                      <p style={{ fontSize: '12px', color: '#64748b', margin: '8px 0' }}>
                        Run the multimodal pipeline to compute live SHAP biomarker attributions.
                      </p>
                    )}
                  </div>

                  {xai.tabular_shap?.clinical_summary && (
                    <p className="shap-summary-quote">
                      "{xai.tabular_shap.clinical_summary}"
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Grounded Clinical RAG Report */}
          {activeTab === 'rag' && (
            <div className="tab-pane-content">
              <div className="rag-report-container">
                <div className="rag-report-header">
                  <div>
                    <span className="rag-pathway-badge">
                      <Stethoscope size={14} /> {rag.clinical_pathway || 'Locoregional / Systemic Therapy Pathway'}
                    </span>
                    <h3 style={{ marginTop: '8px', color: '#1e1b4b' }}>Grounded Decision Support Summary</h3>
                    <p className="rag-primary-rec">
                      <strong>Primary Recommendation:</strong> {rag.primary_recommendation || 'Multidisciplinary Tumor Board referral for transarterial chemoembolization (TACE).'}
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button className="copy-report-btn" onClick={handleCopyReport}>
                      {copiedReport ? <Check size={14} /> : <Copy size={14} />}
                      <span>{copiedReport ? 'Copied' : 'Copy Report'}</span>
                    </button>
                    <button className="copy-report-btn" onClick={handleDownloadPdf} disabled={!analysisResult}>
                      <Download size={14} />
                      <span>Download PDF</span>
                    </button>
                  </div>
                </div>

                {/* Evidence Badges */}
                <div className="guideline-chips-row">
                  <span className="guideline-chip">AASLD 2023 Practice Guidelines</span>
                  <span className="guideline-chip">EASL 2022 Clinical Practice</span>
                  <span className="guideline-chip">ACR LI-RADS v2018</span>
                  <span className="guideline-chip">BCLC 2022 Algorithm</span>
                  {typeof rag.grounding_confidence === 'number' && (
                    <span className="guideline-chip" style={{ background: 'rgba(16,185,129,0.12)', color: '#047857', borderColor: 'rgba(16,185,129,0.35)' }}>
                      Grounding Confidence: {(rag.grounding_confidence * 100).toFixed(1)}%
                    </span>
                  )}
                  {rag.synthesis_mode && (
                    <span className="guideline-chip">
                      Mode: {rag.synthesis_mode}
                    </span>
                  )}
                </div>

                {/* Narrative Text */}
                <div className="rag-narrative-text">
                  <pre>{analysisResult?.clinical_report_text || rag.grounded_narrative || 'Grounded clinical decision report generated via FAISS vector retrieval.'}</pre>
                </div>
                <p style={{ marginTop: '10px', fontSize: '11px', color: '#475569' }}>
                  <strong>Disclaimer:</strong> {rag.disclaimer || analysisResult?.disclaimer || 'Clinician decision support only — NOT an autonomous diagnosis. All outputs require qualified clinical verification.'}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
