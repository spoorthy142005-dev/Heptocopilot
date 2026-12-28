import React, { useState, useEffect, useCallback } from 'react'
import {
  AlertTriangle, Check, Copy, Download, FileText, Layers,
  Microscope, Play, RefreshCw, ShieldCheck, Stethoscope,
  Target, Upload, User, ZoomIn, Grid,
} from 'lucide-react'

import { apiFetch, downloadPdfReport, parseApiError } from '../apiClient'
import {
  DoctorQueuesAndActions,
  RequestLabModal,
  DispatchAndOverrideModal,
  SpecialistChatDrawer,
} from './DoctorWorkflowModals'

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
        padding: '2px 8px',
        borderRadius: '999px',
        fontSize: '10px',
        fontWeight: 700,
        letterSpacing: '0.2px',
        background: m.bg,
        color: m.color,
        border: `1px solid ${m.border}`,
        whiteSpace: 'nowrap',
      }}
    >
      {m.label}
    </span>
  )
}

function formatBase64Png(raw) {
  if (!raw || typeof raw !== 'string') return ''
  const cleaned = raw.replace(/\s+/g, '')
  if (!cleaned) return ''
  const payload = cleaned.replace(/^(?:data:image\/[^;]+;base64,)+/i, '')
  return payload ? `data:image/png;base64,${payload}` : ''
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
    mki67: 0.62,
    cirrhosis: true,
    lesion_diameter_mm: 28.5,
    arterial_hyperenhancement: true,
    washout: true,
    image: '/ct_scans/james_morrison_ct.jpg',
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
    mki67: 0.14,
    cirrhosis: false,
    lesion_diameter_mm: 16.0,
    arterial_hyperenhancement: false,
    washout: false,
    image: '/ct_scans/eleanor_vance_ct.jpg',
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
    mki67: 0.84,
    cirrhosis: true,
    lesion_diameter_mm: 48.0,
    arterial_hyperenhancement: true,
    washout: true,
    image: '/ct_scans/robert_chen_ct.jpg',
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
    mki67: 0.45,
    cirrhosis: false,
    lesion_diameter_mm: 24.0,
    arterial_hyperenhancement: true,
    washout: true,
    image: '/ct_scans/maria_santos_ct.jpg',
  },
]

const LANGUAGE_HEADERS = {
  en: {
    label: 'English',
    summary: 'Clinical Summary (Decision Support Only — Not Autonomous Diagnosis):',
    disclaimerLabel: 'Clinician Review Required',
    pfLabel: 'Patient-Friendly Summary',
  },
  hi: {
    label: 'हिन्दी (Hindi)',
    summary: 'नैदानिक सारांश (केवल चिकित्सक निर्णय सहायता — स्वायत्त निदान नहीं):',
    disclaimerLabel: 'योग्य चिकित्सक द्वारा सत्यापन आवश्यक है',
    pfLabel: 'रोगी-अनुकूल सरल सारांश',
  },
  kn: {
    label: 'ಕನ್ನಡ (Kannada)',
    summary: 'ಕ್ಲಿನಿಕಲ್ ಸಾರಾಂಶ (ವೈದ್ಯರ ನಿರ್ಧಾರ ಸಹಾಯಕ್ಕೆ ಮಾತ್ರ — ಸ್ವಯಂಚಾಲಿತ ರೋಗನಿರ್ಣಯವಲ್ಲ):',
    disclaimerLabel: 'ಅರ್ಹ ವೈದ್ಯರ ಪರಿಶೀಲನೆ ಅಗತ್ಯವಿದೆ',
    pfLabel: 'ರೋಗಿ-ಸ್ನೇಹಿ ಸರಳ ವಿವರಣೆ',
  },
  te: {
    label: 'తెలుగు (Telugu)',
    summary: 'క్లినికల్ సారాంశం (వైద్యుని నిర్ణయ సహాయానికి మాత్రమే — స్వతంత్ర నిర్ధారణ కాదు):',
    disclaimerLabel: 'నిపుణ వైద్యుని నిర్ధారణ అవసరం',
    pfLabel: 'రోగికి సులభమైన వివరణ',
  },
  ta: {
    label: 'தமிழ் (Tamil)',
    summary: 'மருத்துவ சுருக்கம் (மருத்துவர் முடிவு உதவிக்கு மட்டுமே — சுயாதீன நோயறிதல் அல்ல):',
    disclaimerLabel: 'தகுதியான மருத்துவரின் சரிபார்ப்பு அவசியம்',
    pfLabel: 'நோயாளிக்கு எளிய விளக்கம்',
  },
}

function mapBclcToAjccRef(bclcStage) {
  const s = String(bclcStage || '').toUpperCase()
  if (s.includes('0/A') || s.includes('STAGE 0') || s.includes('STAGE A')) return 'Stage I (ref)'
  if (s.includes('STAGE B')) return 'Stage II (ref)'
  if (s.includes('STAGE C')) return 'Stage III (ref)'
  if (s.includes('STAGE D')) return 'Stage IV (ref)'
  return '—'
}

export default function PredictionsCockpit({ onNotice, currentUser }) {
  const [selectedPreset, setSelectedPreset] = useState(null)
  const [patientId, setPatientId] = useState('')
  const [patientName, setPatientName] = useState('')
  const [age, setAge] = useState(58)
  const [gender, setGender] = useState('Male')
  const [mrn, setMrn] = useState('')

  // Lab & optional genomic biomarkers
  const [afp, setAfp] = useState(PRESET_PATIENTS[0].afp)
  const [albumin, setAlbumin] = useState(PRESET_PATIENTS[0].albumin)
  const [bilirubin, setBilirubin] = useState(PRESET_PATIENTS[0].bilirubin)
  const [alt, setAlt] = useState(PRESET_PATIENTS[0].alt)
  const [ast, setAst] = useState(PRESET_PATIENTS[0].ast)
  const [platelets, setPlatelets] = useState(PRESET_PATIENTS[0].platelets)
  const [inr, setInr] = useState(PRESET_PATIENTS[0].inr)
  const [creatinine, setCreatinine] = useState(PRESET_PATIENTS[0].creatinine)
  const [mki67, setMki67] = useState(PRESET_PATIENTS[0].mki67)
  const [cirrhosis, setCirrhosis] = useState(PRESET_PATIENTS[0].cirrhosis)
  const [diameterMm, setDiameterMm] = useState(PRESET_PATIENTS[0].lesion_diameter_mm)
  const [aphe, setAphe] = useState(PRESET_PATIENTS[0].arterial_hyperenhancement)
  const [washout, setWashout] = useState(PRESET_PATIENTS[0].washout)

  // CT upload vs preset volume (default strictly real uploaded/persisted CT with trained 3D weights)
  const [usePresetVolume, setUsePresetVolume] = useState(false)
  const [ctFile, setCtFile] = useState(null)
  const [attachedScanFilename, setAttachedScanFilename] = useState('')
  const [previewUrl, setPreviewUrl] = useState(PRESET_PATIENTS[0].image)

  // 2D Grad-CAM slice viewer controls
  const [camPlane, setCamPlane] = useState('axial')
  const [camGridView, setCamGridView] = useState(true)
  const [camZoom, setCamZoom] = useState(1)
  const [blend, setBlend] = useState(100)

  // RAG summary controls
  const [lang, setLang] = useState('en')
  const [copiedReport, setCopiedReport] = useState(false)

  // Execution state
  const [loading, setLoading] = useState(false)
  const [analysisResult, setAnalysisResult] = useState(null)
  const [apiError, setApiError] = useState('')
  const [healthInfo, setHealthInfo] = useState(null)
  const [useTrained3D, setUseTrained3D] = useState(true)
  const [reqLabOpen, setReqLabOpen] = useState(false)
  const [reviewModalMode, setReviewModalMode] = useState(null) // 'dispatch' | 'override' | null
  const [dispatchLog, setDispatchLog] = useState([])
  const [queueKey, setQueueKey] = useState(0)

  const handleSelectPreset = useCallback((pt) => {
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
    setMki67(pt.mki67)
    setCirrhosis(pt.cirrhosis)
    setDiameterMm(pt.lesion_diameter_mm)
    setAphe(pt.arterial_hyperenhancement)
    setWashout(pt.washout)
    setUsePresetVolume(true)
    setCtFile(null)
    setPreviewUrl(pt.image)
    setApiError('')
    if (onNotice) onNotice(`Loaded preset case: ${pt.name} (${pt.id})`)
  }, [onNotice])

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setCtFile(file)
    setAttachedScanFilename(file.name)
    setUsePresetVolume(false)
    setUseTrained3D(true) // force real preprocessing -> segmentation -> staging -> Grad-CAM pipeline
    if (onNotice) onNotice(`Uploaded CT active (fast_mode OFF): ${file.name} (${(file.size / (1024 * 1024)).toFixed(2)} MB)`)
  }

  const runSixModuleAnalysis = useCallback(async () => {
    setLoading(true)
    setApiError('')
    const t0 = performance.now()
    try {
      let res
      if (!usePresetVolume && ctFile) {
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
        form.append('fast_mode', String(!useTrained3D))
        form.append('language', lang)
        form.append('ct_scan', ctFile)
        const qs = new URLSearchParams({
          patient_id: patientId,
          name: patientName,
          age: String(age),
          gender,
          mrn,
          afp: String(afp),
          albumin: String(albumin),
          bilirubin: String(bilirubin),
          alt: String(alt),
          ast: String(ast),
          platelets: String(platelets),
          inr: String(inr),
          creatinine: String(creatinine),
          cirrhosis: String(cirrhosis),
          lesion_diameter_mm: String(diameterMm),
          arterial_hyperenhancement: String(aphe),
          washout: String(washout),
          fast_mode: String(!useTrained3D),
          language: lang,
        })
        res = await apiFetch(`/api/v1/analyze/upload?${qs.toString()}`, { method: 'POST', body: form })
      } else {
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
          fast_mode: !useTrained3D,
          language: lang,
          ...(mki67 !== '' && Number.isFinite(Number(mki67)) ? { genomic_features: { MKI67: Number(mki67) } } : {}),
        }
        res = await apiFetch('/api/v1/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      }

      const elapsed = Math.round(performance.now() - t0)
      if (!res.ok) {
        throw new Error(await parseApiError(res))
      }
      const data = await res.json()
      setAnalysisResult(data)
      if (onNotice) {
        onNotice(`6-Module analysis completed in ${elapsed} ms (${data.stage_predictions?.bclc_stage || 'Stage ready'}).`)
      }
    } catch (err) {
      const msg = err.message || 'Analysis failed.'
      setApiError(msg)
      if (onNotice) onNotice(`Analysis error: ${msg}`)
    } finally {
      setLoading(false)
    }
  }, [usePresetVolume, ctFile, patientId, patientName, age, gender, mrn, afp, albumin, bilirubin, alt, ast, platelets, inr, creatinine, mki67, cirrhosis, diameterMm, aphe, washout, lang, useTrained3D, onNotice])

  useEffect(() => {
    apiFetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setHealthInfo(d) })
      .catch(() => {})
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const [translating, setTranslating] = useState(false)

  const handleLanguageChange = async (newLang) => {
    setLang(newLang)
    if (!analysisResult) return
    setTranslating(true)
    setApiError('')
    try {
      const m = analysisResult.metrics || {}
      const st = analysisResult.stage_predictions || analysisResult.modules?.module3_staging || {}
      const hz = analysisResult.hazard_scores || analysisResult.modules?.module4_prognosis || {}
      const res = await apiFetch('/api/langchain-rag', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: patientName,
          mrn,
          age: Number(age) || 58,
          gender,
          afp: Number(afp) || 0,
          lirads: m.lirads_category || 'LR-5',
          bclc_stage: st.bclc_stage || 'Stage B',
          lesion_volume_cm3: Number(m.lesion_volume_cm3) || Number(((4 / 3) * Math.PI * Math.pow((Number(diameterMm) || 24) / 20, 3)).toFixed(2)),
          hazard_score: Number(hz.hazard_ratio) || 1.0,
          albi_grade: m.albi_grade || 'Grade 2',
          child_pugh: `Class ${m.child_pugh_class || 'A'}`,
          language: newLang,
        }),
      })
      if (!res.ok) throw new Error(await parseApiError(res))
      const ragData = await res.json()
      const translatedText = ragData.langchain_report || ragData.grounded_narrative || ''
      setAnalysisResult((prev) => {
        if (!prev) return prev
        return {
          ...prev,
          language: ragData.language || newLang,
          clinical_report_text: translatedText || prev.clinical_report_text,
          patient_friendly_summary: ragData.patient_friendly_summary || prev.patient_friendly_summary,
          disclaimer: ragData.disclaimer || prev.disclaimer,
          modules: {
            ...(prev.modules || {}),
            module6_rag: {
              ...((prev.modules || {}).module6_rag || {}),
              language: ragData.language || newLang,
              language_name: ragData.language_name,
              clinical_pathway: ragData.clinical_pathway || prev.modules?.module6_rag?.clinical_pathway,
              primary_recommendation: ragData.primary_recommendation || prev.modules?.module6_rag?.primary_recommendation,
              grounded_narrative: translatedText || prev.modules?.module6_rag?.grounded_narrative,
              patient_friendly_summary: ragData.patient_friendly_summary || '',
              grounding_confidence: ragData.grounding_confidence ?? prev.modules?.module6_rag?.grounding_confidence,
              synthesis_mode: ragData.synthesis_mode || prev.modules?.module6_rag?.synthesis_mode,
              disclaimer: ragData.disclaimer || prev.modules?.module6_rag?.disclaimer,
            },
          },
        }
      })
      if (onNotice) onNotice(`Report translated to ${LANGUAGE_HEADERS[newLang]?.label || newLang}.`)
    } catch (err) {
      setApiError(err.message || 'Report translation failed.')
    } finally {
      setTranslating(false)
    }
  }

  const handleCopyReport = () => {
    const text = analysisResult?.clinical_report_text
    if (!text) return
    navigator.clipboard.writeText(text)
    setCopiedReport(true)
    setTimeout(() => setCopiedReport(false), 2000)
    if (onNotice) onNotice('Clinical report copied to clipboard.')
  }

  const handleAcceptAndDispatch = async () => {
    if (!analysisResult) return
    try {
      const r = await apiFetch(`/api/patients/${encodeURIComponent(patientId)}/review`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          review_status: 'reviewed',
          treatment_status: 'under_treatment',
          reviewed_by: currentUser?.name || 'Consultant Hepatologist',
          override_stage: analysisResult.stage_predictions?.bclc_stage,
          override_risk: analysisResult.hazard_scores?.risk_tier,
          doctor_notes: 'AI output accepted after clinician review.',
          dispatch_channels: ['WhatsApp', 'SMS', 'Gmail'],
        }),
      })
      if (r.ok) {
        const saved = await r.json()
        setDispatchLog(saved.dispatch_log || [])
        setQueueKey((k) => k + 1)
        setReviewModalMode('dispatch')
        await handleDownloadPdf()
      }
    } catch (err) {
      setApiError(err.message || 'Dispatch failed.')
    }
  }

  const handleSaveOverride = async ({ override_stage, override_risk, doctor_notes }) => {
    const r = await apiFetch(`/api/patients/${encodeURIComponent(patientId)}/review`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        review_status: 'reviewed',
        treatment_status: 'under_treatment',
        reviewed_by: currentUser?.name || 'Consultant Hepatologist',
        override_stage,
        override_risk,
        doctor_notes,
        dispatch_channels: ['WhatsApp', 'SMS', 'Gmail'],
      }),
    })
    if (r.ok) {
      const saved = await r.json()
      setDispatchLog(saved.dispatch_log || [])
      setQueueKey((k) => k + 1)
      setReviewModalMode('dispatch')
      if (onNotice) onNotice(`Doctor override saved for ${patientName} (${override_stage}).`)
    }
  }

  const handleOpenPatientFromQueue = useCallback(async (pt) => {
    if (!pt) return
    // 1. Immediately clear previous patient CT/Grad-CAM so stale slices never bleed across patients
    setAnalysisResult(null)
    setCtFile(null)
    setApiError('')
    setLoading(true)

    const match = PRESET_PATIENTS.find((x) => x.id === pt.id)
    const nextName = pt.name || match?.name || pt.id
    const nextAge = pt.age ?? match?.age ?? 58
    const nextGender = pt.gender || match?.gender || 'Male'
    const nextMrn = pt.mrn || match?.mrn || `MRN-${pt.id}`
    const nextAfp = pt.afp ?? match?.afp ?? 250
    const nextAlbumin = pt.albumin ?? match?.albumin ?? 3.6
    const nextBilirubin = pt.bilirubin ?? match?.bilirubin ?? 1.5
    const nextAlt = pt.alt ?? match?.alt ?? 45
    const nextAst = pt.ast ?? match?.ast ?? 50
    const nextPlatelets = pt.platelets ?? match?.platelets ?? 160
    const nextInr = pt.inr ?? match?.inr ?? 1.2
    const nextCreatinine = pt.creatinine ?? match?.creatinine ?? 1.0
    const nextMki67 = pt.mki67 ?? match?.mki67 ?? ''
    const nextCirrhosis = Boolean(pt.cirrhosis ?? match?.cirrhosis ?? false)
    const nextDiameter = pt.lesion_diameter_mm ?? match?.lesion_diameter_mm ?? 24.5
    const nextAphe = Boolean(pt.arterial_hyperenhancement ?? match?.arterial_hyperenhancement ?? true)
    const nextWashout = Boolean(pt.washout ?? match?.washout ?? true)
    const nextAttachedName = pt.ct_scan_filename || ''

    // 2. Populate clinical biomarkers & persisted CT badge
    setPatientId(pt.id)
    setPatientName(nextName)
    setAge(nextAge)
    setGender(nextGender)
    setMrn(nextMrn)
    setAfp(nextAfp)
    setAlbumin(nextAlbumin)
    setBilirubin(nextBilirubin)
    setAlt(nextAlt)
    setAst(nextAst)
    setPlatelets(nextPlatelets)
    setInr(nextInr)
    setCreatinine(nextCreatinine)
    setMki67(nextMki67)
    setCirrhosis(nextCirrhosis)
    setDiameterMm(nextDiameter)
    setAphe(nextAphe)
    setWashout(nextWashout)
    setAttachedScanFilename(nextAttachedName)
    setUsePresetVolume(!pt.ct_scan_attached)
    setUseTrained3D(true)

    if (onNotice) {
      onNotice(
        pt.ct_scan_attached
          ? `Loading persisted 3D CT (${nextAttachedName}) & running analysis for ${nextName}...`
          : `Running clinical analysis for ${nextName} (${pt.id})...`
      )
    }

    // 3. Automatically trigger /api/v1/analyze (backend auto-loads stored ct_scan_path if attached)
    const t0 = performance.now()
    try {
      const payload = {
        patient_id: pt.id,
        name: nextName,
        age: Number(nextAge),
        gender: nextGender,
        mrn: nextMrn,
        afp: Number(nextAfp),
        albumin: Number(nextAlbumin),
        bilirubin: Number(nextBilirubin),
        alt: Number(nextAlt),
        ast: Number(nextAst),
        platelets: Number(nextPlatelets),
        inr: Number(nextInr),
        creatinine: Number(nextCreatinine),
        cirrhosis: nextCirrhosis,
        lesion_diameter_mm: Number(nextDiameter),
        arterial_hyperenhancement: nextAphe,
        washout: nextWashout,
        fast_mode: false,
        language: lang,
        ...(nextMki67 !== '' && Number.isFinite(Number(nextMki67)) ? { genomic_features: { MKI67: Number(nextMki67) } } : {}),
      }
      const res = await apiFetch('/api/v1/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const elapsed = Math.round(performance.now() - t0)
      if (!res.ok) throw new Error(await parseApiError(res))
      const data = await res.json()
      setAnalysisResult(data)
      if (data.ct_scan_filename) setAttachedScanFilename(data.ct_scan_filename)
      if (onNotice) {
        onNotice(
          data.ct_scan_attached
            ? `Loaded ${data.ct_scan_filename} & analyzed ${nextName} in ${elapsed} ms.`
            : `Analyzed ${nextName} in ${elapsed} ms (no 3D CT scan attached).`
        )
      }
    } catch (err) {
      const msg = err.message || 'Auto-analysis failed.'
      setApiError(msg)
      if (onNotice) onNotice(`Analysis error: ${msg}`)
    } finally {
      setLoading(false)
    }
  }, [lang, onNotice])

  const handleDownloadPdf = async () => {
    if (!analysisResult) return
    setApiError('')
    try {
      const { filename } = await downloadPdfReport(
        '/api/v1/report/pdf',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...analysisResult,
            language: lang,
            target_language: lang,
            patient_friendly_summary:
              analysisResult.patient_friendly_summary ||
              analysisResult.modules?.module6_rag?.patient_friendly_summary ||
              '',
          }),
        },
        `HepatoCopilot_Report_${analysisResult.patient_id || patientId}.pdf`
      )
      if (onNotice) onNotice(`Downloaded PDF: ${filename}`)
    } catch (err) {
      const msg = err.message || 'PDF export failed.'
      setApiError(msg)
      if (onNotice) onNotice(`PDF export failed: ${msg}`)
    }
  }

  // Safely unwrap API contract fields
  const metrics = analysisResult?.metrics || {}
  const modules = analysisResult?.modules || {}
  const segMod = modules.module2_segmentation || {}
  const stageMod = modules.module3_staging || {}
  const stageData = analysisResult?.stage_predictions || stageMod
  const prognosis = analysisResult?.hazard_scores || modules.module4_prognosis || {}
  const xai = modules.module5_xai || {}
  const gradcam = xai.gradcam_3d || {}
  const shap = xai.tabular_shap || {}
  const rag = modules.module6_rag || {}
  const clinicalRules = modules.clinical_rules || {}

  const bclcStage = stageData.bclc_stage || '—'
  const ajccRef = mapBclcToAjccRef(bclcStage)
  const hazardRatio = prognosis.hazard_ratio != null ? Number(prognosis.hazard_ratio).toFixed(2) : '—'
  const riskTier = prognosis.risk_tier || 'Pending'
  const medianMonths = prognosis.median_survival_months != null ? `${prognosis.median_survival_months} mo` : '—'
  const lesionVol = metrics.lesion_volume_cm3 != null ? `${metrics.lesion_volume_cm3} cm³` : '—'
  const lesionVoxels = metrics.lesion_voxel_count != null ? Number(metrics.lesion_voxel_count).toLocaleString() : '—'
  const hepaticVol = segMod.hepatic_volume_cm3 != null ? `${segMod.hepatic_volume_cm3} cm³` : '—'

  const sp = prognosis.survival_probabilities || {}
  const survivalCurve = Array.isArray(prognosis.survival_curve) ? prognosis.survival_curve : []
  const shapRows = (shap.feature_attributions || shap.top_risk_drivers || []).slice(0, 6)
  const langMeta = LANGUAGE_HEADERS[lang] || LANGUAGE_HEADERS.en

  const orthoAliases = xai.ortho_slices || {}
  const sliceItems = [
    {
      key: 'axial',
      label: 'Axial',
      origBadge: 'AXIAL · ORIGINAL',
      camBadge: 'AXIAL · GRAD-CAM',
      rawSrc: formatBase64Png(gradcam?.raw_axial || orthoAliases?.raw_axial),
      src: formatBase64Png(gradcam?.axial || gradcam?.axial_slice_png || orthoAliases?.axial || xai?.axial),
    },
    {
      key: 'coronal',
      label: 'Coronal',
      origBadge: 'CORONAL · ORIGINAL',
      camBadge: 'CORONAL · GRAD-CAM',
      rawSrc: formatBase64Png(gradcam?.raw_coronal || orthoAliases?.raw_coronal),
      src: formatBase64Png(gradcam?.coronal || gradcam?.coronal_slice_png || orthoAliases?.coronal || xai?.coronal),
    },
    {
      key: 'sagittal',
      label: 'Sagittal',
      origBadge: 'SAGITTAL · ORIGINAL',
      camBadge: 'SAGITTAL · GRAD-CAM',
      rawSrc: formatBase64Png(gradcam?.raw_sagittal || orthoAliases?.raw_sagittal),
      src: formatBase64Png(gradcam?.sagittal || gradcam?.sagittal_slice_png || orthoAliases?.sagittal || xai?.sagittal),
    },
  ]
  const activeSlice = sliceItems.find((s) => s.key === camPlane) || sliceItems[0]

  return (
    <div className="predictions-cockpit-shell" style={{ flex: 1, minHeight: 0, height: '100%', overflow: 'hidden', display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* ─── Clean Top Action Bar ───────────────────────────────────────────── */}
      <section
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '12px',
          padding: '12px 18px',
          borderRadius: '16px',
          background: '#ffffff',
          border: '1px solid #CBD5E1',
          boxShadow: '0 1px 3px rgba(15,23,42,0.06)',
          flexShrink: 0,
        }}
      >
        <div>

          <h1 style={{ margin: '4px 0 2px', fontSize: '20px', color: '#0f172a' }}>
            {patientName} <span style={{ fontSize: '14px', fontWeight: 500, color: '#475569' }}>({patientId} · {mrn})</span>
          </h1>
          <div style={{ fontSize: '12px', color: '#475569' }}>
            Mode: <strong>{healthInfo?.auth_mode || 'demo'}</strong> · Store: <strong>{healthInfo?.persistence_mode || 'in_memory'}</strong> · API: <strong>{healthInfo ? 'Online' : 'Connecting…'}</strong> · Clinician review required
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>


          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '7px 10px',
              borderRadius: '10px',
              border: `1px solid ${useTrained3D ? '#10b981' : '#cbd5e1'}`,
              background: useTrained3D ? 'rgba(16,185,129,0.1)' : '#f8fafc',
              color: useTrained3D ? '#047857' : '#334155',
              fontSize: '11.5px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
            title="Toggle between fast demo 3D CNN (instant) and loaded trained SwinUNETR / SwinBCLC checkpoints"
          >
            <input
              type="checkbox"
              checked={useTrained3D}
              onChange={(e) => setUseTrained3D(e.target.checked)}
            />
            <span>Use Trained 3D Weights</span>
          </label>

          <select
            aria-label="Report language"
            value={lang}
            disabled={translating}
            onChange={(e) => handleLanguageChange(e.target.value)}
            style={{
              padding: '8px 10px',
              borderRadius: '10px',
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              color: '#0f172a',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {Object.entries(LANGUAGE_HEADERS).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </select>

          <button
            type="button"
            onClick={runSixModuleAnalysis}
            disabled={loading}
            className="primary-button"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '9px 16px' }}
          >
            {loading ? <RefreshCw size={15} className="spin-icon" /> : <Play size={15} />}
            <span>{loading ? 'Uploading & Preprocessing 3D CT Volume...' : 'Run 6-Module Analysis'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={!analysisResult}
            style={{
              padding: '9px 14px',
              borderRadius: '10px',
              border: '1px solid #1D4ED8',
              background: '#f0f9ff',
              color: '#1E40AF',
              fontSize: '12px',
              fontWeight: 700,
              cursor: analysisResult ? 'pointer' : 'not-allowed',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              opacity: analysisResult ? 1 : 0.6,
            }}
          >
            <Download size={15} /> Download Clinical PDF
          </button>
        </div>
      </section>

      {/* ─── Main Layout: Left Column (Module 1) + Right 2x2 Grid (Modules 2–6) ─ */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflow: 'hidden',
          display: 'grid',
          gridTemplateColumns: 'minmax(320px, 370px) minmax(0, 1fr)',
          gap: '18px',
        }}
      >
        {/* LEFT PANE — Independent Vertical Scroll (Layer 1: CT Upload, Biomarkers & Rules) */}
        <section
          style={{
            height: '100%',
            overflowY: 'auto',
            background: '#ffffff',
            border: '1px solid #CBD5E1',
            borderRadius: '16px',
            padding: '20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            boxShadow: '0 1px 3px rgba(15,23,42,0.06)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', borderBottom: '1px solid #f1f5f9', paddingBottom: '10px' }}>
            <Microscope size={17} color="#1D4ED8" />
            <div>
              <h2 style={{ margin: 0, fontSize: '14px', color: '#0f172a' }}>Layer 1 · Ingestion &amp; Preprocessing ([-100, +250] HU)</h2>
              <span style={{ fontSize: '11px', color: '#475569' }}>CT upload, labs, genomic marker &amp; scores</span>
            </div>
          </div>

          {/* Upload / Preset Toggle */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '10px', background: '#f8fafc', borderRadius: '10px', border: '1px solid #CBD5E1' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', fontWeight: 600, color: '#334155', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={usePresetVolume}
                onChange={(e) => setUsePresetVolume(e.target.checked)}
              />
              <span>Use Preset Volume (fast_mode)</span>
            </label>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '11px',
                color: '#1E40AF',
                cursor: 'pointer',
                padding: '7px 10px',
                borderRadius: '8px',
                border: '1px dashed #7dd3fc',
                background: '#f0f9ff',
              }}
            >
              <Upload size={14} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {ctFile ? ctFile.name : 'Upload CT (.nii / .nii.gz / .dcm)'}
              </span>
              <input type="file" accept=".nii,.nii.gz,.gz,.dcm,application/octet-stream,*/*" style={{ display: 'none' }} onChange={handleFileUpload} />
              {(ctFile || attachedScanFilename) && (
                <div style={{ marginTop: 6, fontSize: 11, color: '#047857', fontWeight: 700 }}>
                  {ctFile ? `Selected CT: ${ctFile.name} (${(ctFile.size / (1024 * 1024)).toFixed(2)} MB)` : `Attached CT: ${attachedScanFilename} (auto-loaded)`}
                </div>
              )}
            </label>
          </div>

          {/* Lab & Genomic Inputs */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            {[
              { label: 'AFP (ng/mL)', value: afp, set: setAfp, step: '0.1' },
              { label: 'Albumin (g/dL)', value: albumin, set: setAlbumin, step: '0.1' },
              { label: 'Bilirubin (mg/dL)', value: bilirubin, set: setBilirubin, step: '0.1' },
              { label: 'Platelets (×10³/µL)', value: platelets, set: setPlatelets, step: '1' },
              { label: 'ALT (U/L)', value: alt, set: setAlt, step: '1' },
              { label: 'AST (U/L)', value: ast, set: setAst, step: '1' },
              { label: 'INR', value: inr, set: setInr, step: '0.01' },
              { label: 'MKI67 (expr)', value: mki67, set: setMki67, step: '0.01' },
            ].map((f) => (
              <label key={f.label} style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '11px', fontWeight: 600, color: '#475569' }}>
                <span>{f.label}</span>
                <input
                  type="number"
                  step={f.step}
                  value={f.value}
                  onChange={(e) => f.set(e.target.value === '' ? '' : Number(e.target.value))}
                  style={{ padding: '6px 8px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '12px', color: '#0f172a' }}
                />
              </label>
            ))}
          </div>

          {/* Imaging Morphometry & LI-RADS Criteria */}
          <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '11px', fontWeight: 600, color: '#475569' }}>
              <span>Max Lesion Diameter (mm)</span>
              <input
                type="number"
                step="0.5"
                value={diameterMm}
                onChange={(e) => setDiameterMm(Number(e.target.value))}
                style={{ padding: '6px 8px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '12px' }}
              />
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', fontSize: '11px', color: '#334155' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', cursor: 'pointer' }}>
                <input type="checkbox" checked={aphe} onChange={(e) => setAphe(e.target.checked)} /> APHE
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', cursor: 'pointer' }}>
                <input type="checkbox" checked={washout} onChange={(e) => setWashout(e.target.checked)} /> Washout
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', cursor: 'pointer' }}>
                <input type="checkbox" checked={cirrhosis} onChange={(e) => setCirrhosis(e.target.checked)} /> Cirrhosis
              </label>
            </div>
          </div>

          {/* Deterministic Clinical Rule Badges */}
          <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: '10px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '8px' }}>
              Deterministic Clinical Scores
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              <span style={{ padding: '4px 8px', borderRadius: '7px', fontSize: '11px', fontWeight: 700, background: 'rgba(239,68,68,0.1)', color: '#b91c1c', border: '1px solid rgba(239,68,68,0.25)' }}>
                ACR LI-RADS: {clinicalRules.lirads_category || '—'}
              </span>
              <span style={{ padding: '4px 8px', borderRadius: '7px', fontSize: '11px', fontWeight: 600, background: '#f1f5f9', color: '#1e293b', border: '1px solid #CBD5E1' }}>
                ALBI: {clinicalRules.albi_score ?? '—'} ({clinicalRules.albi_grade || '—'})
              </span>
              <span style={{ padding: '4px 8px', borderRadius: '7px', fontSize: '11px', fontWeight: 600, background: '#f1f5f9', color: '#1e293b', border: '1px solid #CBD5E1' }}>
                FIB-4: {clinicalRules.fib4_index ?? '—'}
              </span>
              <span style={{ padding: '4px 8px', borderRadius: '7px', fontSize: '11px', fontWeight: 600, background: '#f1f5f9', color: '#1e293b', border: '1px solid #CBD5E1' }}>
                APRI: {clinicalRules.apri_score ?? '—'}
              </span>
              <span style={{ padding: '4px 8px', borderRadius: '7px', fontSize: '11px', fontWeight: 600, background: '#f1f5f9', color: '#1e293b', border: '1px solid #CBD5E1' }}>
                Child-Pugh: {clinicalRules.child_pugh_class || '—'} ({clinicalRules.child_pugh_points ?? '—'} pts)
              </span>
            </div>
          </div>
        </section>

        {/* RIGHT PANE — Independent Vertical Scroll (Symmetrical Clinical Card Stack) */}
        <div
          style={{
            height: '100%',
            overflowY: 'auto',
            paddingRight: '6px',
            paddingBottom: '88px',
            display: 'flex',
            flexDirection: 'column',
            gap: '20px',
            minWidth: 0,
          }}
        >
          {!analysisResult && !loading && (
            <div style={{ padding: '24px 20px', borderRadius: 16, background: '#FFFFFF', border: '1.5px dashed #CBD5E1', textAlign: 'center' }}>
              <div style={{ fontSize: 15, fontWeight: 800, color: '#0F172A', marginBottom: 6 }}>
                Select a Patient Case or Upload a 3D Liver CT Scan (.nii / .nii.gz)
              </div>
              <div style={{ fontSize: 12.5, color: '#475569' }}>
                Select a patient from the Unreviewed / Reviewed Queue, register via New Patient Intake, or upload an Abdominal/Hepatic 3D CT Volume on the left to begin real-time multi-modal analysis.
              </div>
            </div>
          )}
      {/* Dual Queues & KPIs (Unreviewed from Lab / Reviewed with Reports) */}
      <DoctorQueuesAndActions
        key={queueKey}
        onOpenPatient={handleOpenPatientFromQueue}
        onNotice={onNotice}
        onRequestLabOpen={() => setReqLabOpen(true)}
      />

      {/* Human-in-the-Loop Verification & Multi-Channel Dispatch Bar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '10px', padding: '10px 14px', borderRadius: '12px', background: '#FFFFFF', border: '1px solid #E2E8F0' }}>
        <span style={{ fontSize: '12px', fontWeight: 600, color: '#334155' }}>
          Doctor Review & Sign-Off for <strong>{patientName}</strong> ({patientId})
        </span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <button
            type="button"
            disabled={!analysisResult}
            onClick={handleAcceptAndDispatch}
            style={{ padding: '7px 12px', borderRadius: '9px', border: 'none', background: analysisResult ? '#059669' : '#CBD5E1', color: '#FFFFFF', fontSize: '12px', fontWeight: 700, cursor: analysisResult ? 'pointer' : 'not-allowed' }}
          >
            Accept AI Output &amp; Generate Report
          </button>
          <button
            type="button"
            disabled={!analysisResult}
            onClick={() => setReviewModalMode('override')}
            style={{ padding: '7px 12px', borderRadius: '9px', border: '1px solid #0F172A', background: '#FFFFFF', color: '#0F172A', fontSize: '12px', fontWeight: 700, cursor: analysisResult ? 'pointer' : 'not-allowed' }}
          >
            Cross-Verify / Doctor Override
          </button>
        </div>
      </div>

      {/* Clean Clinical Empty-State Banner (No hardcoded quick cases or reused static scans) */}
      {!analysisResult && (
        <div
          style={{
            padding: '14px 18px',
            borderRadius: '14px',
            background: '#FFFFFF',
            border: '1px dashed #1D4ED8',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            color: '#0F172A',
          }}
        >
          <Upload size={20} style={{ color: '#1D4ED8', flexShrink: 0 }} />
          <div>
            <div style={{ fontSize: '13.5px', fontWeight: 700 }}>Ready for Patient CT &amp; Clinical Data Upload</div>
            <div style={{ fontSize: '12px', color: '#475569' }}>
              Upload a patient&apos;s <code>.nii</code>, <code>.nii.gz</code>, or <code>.dcm</code> 3D CT scan below, enter their lab biomarkers, and click <strong>Run 6-Module Analysis</strong>.
            </div>
          </div>
        </div>
      )}

      {/* Non-crashing HTTP 400 / 401 Alert Banner */}
      {apiError && (
        <div
          role="alert"
          style={{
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

          {/* ROW 1: 2 Equal-Height Side-by-Side Cards (Segmentation/Staging + DeepSurv/SHAP) */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '20px', alignItems: 'stretch' }}>
          {/* CARD 1: Modules 2 & 3 — Segmentation, Pathology & Staging */}
          <section style={{ background: '#ffffff', border: '1px solid #CBD5E1', borderRadius: '16px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
              <div>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#1D4ED8', display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <Layers size={14} /> LAYER 2 &amp; LAYER 3 · ISOLATION &amp; STAGING
                </div>
                <h3 style={{ margin: '2px 0 0', fontSize: '15px', color: '#0f172a' }}>Segmentation &amp; Staging</h3>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
                <WeightsBadge status={segMod.weights_status} />
                <WeightsBadge status={stageMod.weights_status} />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '6px' }}>
              <div style={{ padding: '7px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #CBD5E1' }}>
                <div style={{ fontSize: '9px', color: '#475569', fontWeight: 700 }}>LIVER VOL</div>
                <strong style={{ fontSize: '12.5px', color: '#0f172a' }}>{hepaticVol}</strong>
              </div>
              <div style={{ padding: '7px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #CBD5E1' }}>
                <div style={{ fontSize: '9px', color: '#475569', fontWeight: 700 }}>LESION VOL</div>
                <strong style={{ fontSize: '12.5px', color: '#0f172a' }}>{lesionVol}</strong>
              </div>
              <div style={{ padding: '7px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #CBD5E1' }}>
                <div style={{ fontSize: '9px', color: '#475569', fontWeight: 700 }}>DIAMETER</div>
                <strong style={{ fontSize: '12.5px', color: '#0f172a' }}>{diameterMm} mm</strong>
              </div>
              <div style={{ padding: '7px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #CBD5E1' }}>
                <div style={{ fontSize: '9px', color: '#475569', fontWeight: 700 }}>VOXELS</div>
                <strong style={{ fontSize: '12.5px', color: '#0f172a' }}>{lesionVoxels}</strong>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', borderRadius: '8px', background: '#f0f9ff', border: '1px solid #bae6fd', fontSize: '12px' }}>
              <span><strong>BCLC:</strong> {bclcStage}</span>
              <span><strong>AJCC:</strong> {ajccRef}</span>
            </div>

            <div style={{ fontSize: '11px', color: '#475569' }}>
              Pathology classes (reference): <strong>HCC / Benign / Metastatic</strong> · Active LI-RADS: <strong>{clinicalRules.lirads_category || '—'}</strong>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {Object.entries(stageData.stage_probabilities || {}).map(([stg, prob]) => {
                const pct = Math.round(Number(prob || 0) * 100)
                return (
                  <div key={stg} style={{ display: 'grid', gridTemplateColumns: '64px 1fr 34px', alignItems: 'center', gap: '8px', fontSize: '11px' }}>
                    <span style={{ fontWeight: 600, color: '#334155' }}>{stg}</span>
                    <div style={{ height: '7px', background: '#CBD5E1', borderRadius: '999px', overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, height: '100%', background: stg.includes('0/A') ? '#10b981' : stg.includes('B') ? '#f59e0b' : '#ef4444' }} />
                    </div>
                    <span style={{ textAlign: 'right', color: '#475569' }}>{pct}%</span>
                  </div>
                )
              })}
            </div>
          </section>

          {/* CARD 3: Modules 4 & 5B — DeepSurv Prognosis & SHAP */}
          <section style={{ background: '#ffffff', border: '1px solid #CBD5E1', borderRadius: '16px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
              <div>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#1D4ED8' }}>LAYER 3 &amp; 4B · PROGNOSIS &amp; SHAP</div>
                <h3 style={{ margin: '2px 0 0', fontSize: '15px', color: '#0f172a' }}>DeepSurv &amp; SHAP</h3>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
                <WeightsBadge status={modules.module4_prognosis?.weights_status} />
                <WeightsBadge status={shap.weights_status} />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '6px', textAlign: 'center' }}>
              <div style={{ padding: '6px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #CBD5E1' }}>
                <div style={{ fontSize: '9px', color: '#475569', fontWeight: 700 }}>HR ({riskTier})</div>
                <strong style={{ fontSize: '13px', color: riskTier.includes('High') ? '#dc2626' : '#0f172a' }}>{hazardRatio}</strong>
              </div>
              {[
                { label: '1-YR', val: sp['1_year_pct'] },
                { label: '3-YR', val: sp['3_year_pct'] },
                { label: '5-YR', val: sp['5_year_pct'] },
              ].map((h) => (
                <div key={h.label} style={{ padding: '6px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #CBD5E1' }}>
                  <div style={{ fontSize: '9px', color: '#475569', fontWeight: 700 }}>{h.label}</div>
                  <strong style={{ fontSize: '13px', color: '#1D4ED8' }}>{typeof h.val === 'number' ? `${h.val.toFixed(1)}%` : '—'}</strong>
                </div>
              ))}
            </div>

            {(() => {
              const rawCurve = Array.isArray(survivalCurve) ? survivalCurve : []
              const normalizedPts = rawCurve
                .map((pt, idx) => {
                  if (typeof pt === 'number') {
                    const mo = rawCurve.length > 1 ? (idx / (rawCurve.length - 1)) * 60 : 0
                    const pct = pt <= 1.01 ? pt * 100 : pt
                    return { month: mo, pct: Math.min(100, Math.max(0, pct)) }
                  }
                  const mo = Number(pt?.month ?? pt?.months ?? pt?.time ?? pt?.t ?? idx * 12)
                  const rawVal = Number(pt?.survival_pct ?? pt?.pct ?? pt?.probability ?? pt?.survival ?? pt?.s)
                  const pct = Number.isFinite(rawVal) ? (rawVal <= 1.01 && rawVal > 0 ? rawVal * 100 : rawVal) : NaN
                  return Number.isFinite(mo) && Number.isFinite(pct)
                    ? { month: Math.min(60, Math.max(0, mo)), pct: Math.min(100, Math.max(0, pct)) }
                    : null
                })
                .filter(Boolean)
                .sort((a, b) => a.month - b.month)

              const pts =
                normalizedPts.length >= 2
                  ? normalizedPts
                  : [
                      { month: 0, pct: 100 },
                      { month: 12, pct: typeof sp['1_year_pct'] === 'number' ? sp['1_year_pct'] : 80 },
                      { month: 36, pct: typeof sp['3_year_pct'] === 'number' ? sp['3_year_pct'] : 55 },
                      { month: 60, pct: typeof sp['5_year_pct'] === 'number' ? sp['5_year_pct'] : 35 },
                    ]

              const tierLow = String(riskTier || '').toLowerCase()
              const curveColor = tierLow.includes('low') ? '#059669' : tierLow.includes('high') ? '#DC2626' : '#D97706'
              const fillColor = tierLow.includes('low') ? 'rgba(5,150,105,0.16)' : tierLow.includes('high') ? 'rgba(220,38,38,0.15)' : 'rgba(217,119,6,0.16)'
              const toX = (m) => 30 + (Math.min(60, Math.max(0, m)) / 60) * 276
              const toY = (p) => 10 + (1 - Math.min(100, Math.max(0, p)) / 100) * 56
              const lineStr = pts.map((pt) => `${toX(pt.month).toFixed(1)},${toY(pt.pct).toFixed(1)}`).join(' ')
              const areaStr = `M${toX(pts[0].month).toFixed(1)},66 L${pts.map((pt) => `${toX(pt.month).toFixed(1)},${toY(pt.pct).toFixed(1)}`).join(' L')} L${toX(pts[pts.length - 1].month).toFixed(1)},66 Z`

              const milestonePts = [0, 12, 36, 60].map((mo) => {
                if (mo === 0) return { month: 0, pct: 100 }
                const exact = pts.find((pt) => Math.abs(pt.month - mo) < 1)
                if (exact) return exact
                const fallbackPct =
                  mo === 12 ? sp['1_year_pct'] : mo === 36 ? sp['3_year_pct'] : sp['5_year_pct']
                return typeof fallbackPct === 'number' ? { month: mo, pct: fallbackPct } : null
              }).filter(Boolean)

              return (
                <svg viewBox="0 0 320 86" style={{ width: '100%', height: '92px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #CBD5E1' }}>
                  {[0, 50, 100].map((tick) => {
                    const y = toY(tick)
                    return (
                      <g key={tick}>
                        <line x1="30" y1={y} x2="306" y2={y} stroke="#CBD5E1" strokeDasharray="3 3" />
                        <text x="26" y={y + 3} fontSize="8" fill="#475569" textAnchor="end">{tick}%</text>
                      </g>
                    )
                  })}
                  {[0, 12, 36, 60].map((mo) => (
                    <text key={mo} x={toX(mo)} y="80" fontSize="8.5" fontWeight="600" fill="#475569" textAnchor="middle">{mo}m</text>
                  ))}
                  <path d={areaStr} fill={fillColor} />
                  <polyline fill="none" stroke={curveColor} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" points={lineStr} />
                  {milestonePts.map((mp) => (
                    <circle key={mp.month} cx={toX(mp.month)} cy={toY(mp.pct)} r="3.6" fill={curveColor} stroke="#FFFFFF" strokeWidth="1.5">
                      <title>{mp.month}m: {mp.pct.toFixed(1)}%</title>
                    </circle>
                  ))}
                </svg>
              )
            })()}

            <div style={{ fontSize: '11px', fontWeight: 700, color: '#334155' }}>
              Median Survival: {medianMonths} · Ranked SHAP Biomarkers
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
              {shapRows.map((d, idx) => {
                const sv = Number(d.shap_value ?? 0)
                const isRisk = sv > 0 || String(d.impact || '').toLowerCase().includes('risk')
                const relPct = Number(d.relative_importance_pct)
                const widthPct = Number.isFinite(relPct) && relPct > 0 ? Math.min(100, Math.max(6, Math.round(relPct))) : Math.min(100, Math.round(Math.abs(sv) * 100))
                return (
                  <div key={idx} style={{ display: 'grid', gridTemplateColumns: '115px 1fr 52px', alignItems: 'center', gap: '6px', fontSize: '10.5px' }}>
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: '#334155' }}>{d.feature_name}</span>
                    <div style={{ height: '6px', background: '#CBD5E1', borderRadius: '999px', overflow: 'hidden' }}>
                      <div style={{ width: `${widthPct}%`, height: '100%', background: isRisk ? '#ef4444' : '#10b981' }} />
                    </div>
                    <span style={{ textAlign: 'right', fontWeight: 700, color: isRisk ? '#b91c1c' : '#047857' }}>
                      {isRisk ? '+' : '-'}{Math.abs(sv).toFixed(2)}
                    </span>
                  </div>
                )
              })}
            </div>
          </section>
          </div>

          {/* ROW 2: Full-Width Card (Paired Original CT vs. 3D Grad-CAM) */}
          {/* CARD 2: Module 5A — 2D Grad-CAM Ortho-Slices (No WebGL) */}
          <section style={{ background: '#ffffff', border: '1px solid #CBD5E1', borderRadius: '16px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
              <div>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#1D4ED8', display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <Target size={14} /> STEP 4A · AI VISUAL PROOF (3D GRAD-CAM)
                </div>
                <h3 style={{ margin: '2px 0 0', fontSize: '15px', color: '#0f172a' }}>2D Grad-CAM Heatmaps</h3>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
                <WeightsBadge status={gradcam.weights_status} />
                {gradcam.target_model && (
                  <span style={{ fontSize: '9.5px', fontWeight: 700, padding: '2px 7px', borderRadius: '999px', background: '#f0f9ff', color: '#1E40AF', border: '1px solid #bae6fd' }}>
                    {gradcam.target_model}
                  </span>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: '4px' }}>
                {sliceItems.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => { setCamGridView(false); setCamPlane(s.key) }}
                    style={{
                      padding: '4px 9px',
                      fontSize: '11px',
                      fontWeight: 600,
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      cursor: 'pointer',
                      background: !camGridView && camPlane === s.key ? '#1D4ED8' : '#f8fafc',
                      color: !camGridView && camPlane === s.key ? '#ffffff' : '#334155',
                    }}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: '4px' }}>
                <button
                  type="button"
                  onClick={() => setCamGridView((g) => !g)}
                  style={{
                    padding: '4px 8px',
                    fontSize: '11px',
                    fontWeight: 600,
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    cursor: 'pointer',
                    background: camGridView ? '#0f172a' : '#f8fafc',
                    color: camGridView ? '#ffffff' : '#334155',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <Grid size={12} /> All 3
                </button>
                <button
                  type="button"
                  onClick={() => setCamZoom((z) => (z === 1 ? 1.5 : z === 1.5 ? 2 : 1))}
                  style={{
                    padding: '4px 8px',
                    fontSize: '11px',
                    fontWeight: 600,
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    cursor: 'pointer',
                    background: '#f8fafc',
                    color: '#334155',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <ZoomIn size={12} /> {camZoom}×
                </button>
              </div>
            </div>

            {camGridView ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {ctFile && !usePresetVolume && (
              <div style={{ padding: '6px 10px', borderRadius: '8px', background: '#ECFDF5', border: '1px solid #6EE7B7', color: '#047857', fontSize: '11px', fontWeight: 700 }}>
                Active CT: {ctFile.name} ({(ctFile.size / (1024 * 1024)).toFixed(2)} MB) · Real 3D Pipeline
              </div>
            )}
                {/* Row 1: Original Grayscale CT */}
                <div style={{ fontSize: '10px', fontWeight: 700, color: '#475569', letterSpacing: '0.4px' }}>ROW 1 · ORIGINAL CT ANATOMY</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '8px' }}>
                  {sliceItems.map((s) => (
                    <div key={`raw-${s.key}`} style={{ borderRadius: '10px', background: '#0B1120', border: '1px solid #1E293B', padding: '5px', display: 'flex', flexDirection: 'column' }}>
                      <span style={{ alignSelf: 'flex-start', fontSize: '8.5px', fontWeight: 700, letterSpacing: '0.3px', padding: '2px 5px', borderRadius: '4px', background: '#1E293B', color: '#E2E8F0', marginBottom: '4px' }}>
                        {s.origBadge}
                      </span>
                      {s.rawSrc ? (
                        <img
                          src={s.rawSrc}
                          alt={s.origBadge}
                          style={{ width: '100%', height: '128px', objectFit: 'contain', borderRadius: '6px', display: 'block', transform: `scale(${camZoom})`, transition: 'transform 0.2s ease' }}
                        />
                      ) : (
                        <div style={{ height: '128px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94A3B8', fontSize: '10px' }}>Loading…</div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Row 2: Grad-CAM Heatmap Overlays */}
                <div style={{ fontSize: '10px', fontWeight: 700, color: '#1D4ED8', letterSpacing: '0.4px', marginTop: '2px' }}>ROW 2 · GRAD-CAM HEATMAP OVERLAY</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '8px' }}>
                  {sliceItems.map((s) => (
                    <div key={`cam-${s.key}`} style={{ borderRadius: '10px', background: '#0B1120', border: '1px solid #1E293B', padding: '5px', display: 'flex', flexDirection: 'column' }}>
                      <span style={{ alignSelf: 'flex-start', fontSize: '8.5px', fontWeight: 700, letterSpacing: '0.3px', padding: '2px 5px', borderRadius: '4px', background: '#1D4ED8', color: '#FFFFFF', marginBottom: '4px' }}>
                        {s.camBadge}
                      </span>
                      {s.src ? (
                        <img
                          src={s.src}
                          alt={s.camBadge}
                          style={{ width: '100%', height: '128px', objectFit: 'contain', borderRadius: '6px', display: 'block', opacity: Math.max(0.5, blend / 100), transform: `scale(${camZoom})`, transition: 'transform 0.2s ease' }}
                        />
                      ) : (
                        <div style={{ height: '128px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94A3B8', fontSize: '10px' }}>Loading…</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px' }}>
                <div style={{ borderRadius: '10px', background: '#0B1120', minHeight: '220px', border: '1px solid #1E293B', display: 'flex', flexDirection: 'column', padding: '8px' }}>
                  <span style={{ alignSelf: 'flex-start', fontSize: '9.5px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', background: '#1E293B', color: '#F8FAFC', marginBottom: '6px' }}>{activeSlice.origBadge}</span>
                  {activeSlice.rawSrc ? <img src={activeSlice.rawSrc} alt={activeSlice.origBadge} style={{ width: '100%', minHeight: '185px', flex: 1, objectFit: 'contain', borderRadius: '6px', transform: `scale(${camZoom})` }} /> : <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94A3B8', fontSize: '11px' }}>Loading…</div>}
                </div>
                <div style={{ borderRadius: '10px', background: '#0B1120', minHeight: '220px', border: '1px solid #1E293B', display: 'flex', flexDirection: 'column', padding: '8px' }}>
                  <span style={{ alignSelf: 'flex-start', fontSize: '9.5px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', background: '#1D4ED8', color: '#FFFFFF', marginBottom: '6px' }}>{activeSlice.camBadge}</span>
                  {activeSlice.src ? <img src={activeSlice.src} alt={activeSlice.camBadge} style={{ width: '100%', minHeight: '185px', flex: 1, objectFit: 'contain', borderRadius: '6px', opacity: Math.max(0.5, blend / 100), transform: `scale(${camZoom})` }} /> : <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94A3B8', fontSize: '11px' }}>Loading…</div>}
                </div>
              </div>
            )}

            {/* Jet Colormap Legend */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '10.5px', fontWeight: 600, color: '#334155' }}>
              <span>Low Attention</span>
              <div style={{ flex: 1, height: '8px', borderRadius: '999px', background: 'linear-gradient(90deg, #0000FF 0%, #00FFFF 33%, #FFFF00 66%, #FF0000 100%)', border: '1px solid #CBD5E1' }} />
              <span>Peak Lesion Activation</span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', fontSize: '11px', color: '#475569' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flex: 1 }}>
                <span>Contrast {blend}%</span>
                <input type="range" min="25" max="100" value={blend} onChange={(e) => setBlend(Number(e.target.value))} style={{ flex: 1 }} />
              </label>
              <span>
                {gradcam.hotspot_coords
                  ? `Z:${gradcam.hotspot_coords.depth_idx} Y:${gradcam.hotspot_coords.height_idx} X:${gradcam.hotspot_coords.width_idx}`
                  : 'Hotspot: —'}
              </span>
            </div>
          </section>

          {/* ROW 3: Full-Width Card (Guideline-Grounded RAG Synthesis, Multi-Language & PDF) */}
          {/* CARD 4: Module 6 — RAG Clinical Synthesis & Disclaimer */}
          <section style={{ background: '#ffffff', border: '1px solid #CBD5E1', borderRadius: '16px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#1D4ED8', display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <FileText size={14} /> LAYER 4C · RAG SYNTHESIS &amp; PDF
                </div>
                <h3 style={{ margin: '2px 0 0', fontSize: '15px', color: '#0f172a' }}>Guideline-Grounded Synthesis</h3>
              </div>

              <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                <select
                  aria-label="Summary language label"
                  value={lang}
                  disabled={translating}
                  onChange={(e) => handleLanguageChange(e.target.value)}
                  style={{ padding: '4px 6px', fontSize: '11px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#f8fafc' }}
                >
                  {Object.entries(LANGUAGE_HEADERS).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
                <button type="button" onClick={handleCopyReport} disabled={!analysisResult} style={{ padding: '4px 8px', fontSize: '11px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#f8fafc', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  {copiedReport ? <Check size={12} /> : <Copy size={12} />} {copiedReport ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {typeof rag.grounding_confidence === 'number' && (
                <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '10px', fontWeight: 700, background: 'rgba(16,185,129,0.14)', color: '#047857', border: '1px solid rgba(16,185,129,0.35)' }}>
                  Grounding Confidence: {(rag.grounding_confidence * 100).toFixed(1)}%
                </span>
              )}
              {rag.synthesis_mode && (
                <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '10px', fontWeight: 600, background: '#f1f5f9', color: '#334155', border: '1px solid #CBD5E1' }}>
                  {rag.synthesis_mode}
                </span>
              )}
              <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '10px', fontWeight: 600, background: '#f0f9ff', color: '#1E40AF', border: '1px solid #bae6fd' }}>
                <Stethoscope size={10} style={{ verticalAlign: 'middle', marginRight: '3px' }} />
                {rag.clinical_pathway || 'Pathway pending'}
              </span>
            </div>

            <div style={{ fontSize: '11px', color: '#0f172a', fontWeight: 600 }}>
              {langMeta.summary} {translating ? '(Translating…)' : ''}
            </div>

            {(rag.patient_friendly_summary || analysisResult?.patient_friendly_summary) && (
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: '8px',
                  background: 'rgba(2,132,199,0.07)',
                  border: '1px solid rgba(2,132,199,0.2)',
                  fontSize: '11px',
                  lineHeight: 1.45,
                  color: '#0c4a6e',
                }}
              >
                <strong>{langMeta.pfLabel}:</strong>{' '}
                {rag.patient_friendly_summary || analysisResult?.patient_friendly_summary}
              </div>
            )}

            <pre
              style={{
                margin: 0,
                padding: '10px',
                borderRadius: '8px',
                background: '#f8fafc',
                border: '1px solid #CBD5E1',
                fontSize: '10.5px',
                lineHeight: 1.45,
                maxHeight: '150px',
                overflowY: 'auto',
                whiteSpace: 'pre-wrap',
                color: '#1e293b',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              }}
            >
              {analysisResult?.clinical_report_text || rag.grounded_narrative || 'Click "Run 6-Module Analysis" to generate a cited guideline summary.'}
            </pre>

            <div
              style={{
                padding: '7px 10px',
                borderRadius: '8px',
                background: 'rgba(245,158,11,0.1)',
                border: '1px solid rgba(245,158,11,0.35)',
                fontSize: '10.5px',
                color: '#92400e',
              }}
            >
              <strong>{langMeta.disclaimerLabel}:</strong>{' '}
              {rag.disclaimer || analysisResult?.disclaimer || 'Clinician decision support only — NOT an autonomous diagnosis.'}
            </div>
          </section>
        </div>
      </div>

      <RequestLabModal
        open={reqLabOpen}
        onClose={() => setReqLabOpen(false)}
        defaultPatientId={patientId}
        defaultPatientName={patientName}
        currentUser={currentUser}
        onNotice={onNotice}
        onOrderCreated={() => setQueueKey((k) => k + 1)}
      />

      <DispatchAndOverrideModal
        open={Boolean(reviewModalMode)}
        mode={reviewModalMode}
        onClose={() => setReviewModalMode(null)}
        patientId={patientId}
        patientName={patientName}
        aiStage={bclcStage}
        aiRisk={riskTier}
        dispatchLog={dispatchLog}
        onSaveOverride={handleSaveOverride}
      />

      <SpecialistChatDrawer patientId={patientId} patientName={patientName} />
    </div>
  )
}
