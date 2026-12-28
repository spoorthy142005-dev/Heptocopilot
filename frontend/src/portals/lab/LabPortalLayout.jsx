import React, { useEffect, useState } from 'react'
import { API_BASE, apiFetch, downloadPdfReport, parseApiError } from '../../apiClient'
import {
  FlaskConical, LogOut, RefreshCw, Upload, Send, CheckCircle2,
  AlertTriangle, FileText, Download
} from 'lucide-react'

export default function LabPortalLayout({ user, onLogout, onSwitchPortal }) {
  const [orders, setOrders] = useState([])
  const [dispatchedPatients, setDispatchedPatients] = useState([])
  const [autoFillBadge, setAutoFillBadge] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [patientId, setPatientId] = useState(`PT-${Math.floor(10500 + Math.random() * 89000)}`)
  const [patientName, setPatientName] = useState('')
  const [mrn, setMrn] = useState(`MRN-${Math.floor(10000 + Math.random() * 89999)}`)
  const [age, setAge] = useState('58')
  const [gender, setGender] = useState('Male')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [etiology, setEtiology] = useState('Chronic Hepatitis B')
  const [cirrhosis, setCirrhosis] = useState(false)
  const [ecogStatus, setEcogStatus] = useState('0')
  const [afp, setAfp] = useState('')
  const [albumin, setAlbumin] = useState('')
  const [bilirubin, setBilirubin] = useState('')
  const [platelets, setPlatelets] = useState('')
  const [alt, setAlt] = useState('')
  const [ast, setAst] = useState('')
  const [inr, setInr] = useState('1.1')
  const [creatinine, setCreatinine] = useState('0.9')
  const [lesionDiameter, setLesionDiameter] = useState('24')
  const [mki67, setMki67] = useState('')
  const [ctFile, setCtFile] = useState(null)
  const [reportFile, setReportFile] = useState(null)
  const [activeOrderId, setActiveOrderId] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [lastResult, setLastResult] = useState(null)

  const loadData = async () => {
    setLoading(true)
    setError('')
    try {
      const [oRes, pRes] = await Promise.all([
        apiFetch('/api/lab/orders'),
        apiFetch('/api/patients'),
      ])
      if (oRes.ok) setOrders(await oRes.json())
      if (pRes.ok) {
        const pts = await pRes.json()
        setDispatchedPatients(Array.isArray(pts) ? pts : [])
      }
    } catch (err) {
      setError(err?.message || 'Unable to fetch lab orders.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadData() }, [])

  const handleReportUpload = async (e) => {
    const file = e.target.files?.[0] || null
    setReportFile(file)
    setAutoFillBadge('')
    if (!file) return
    const lower = file.name.toLowerCase()
    if (!lower.endsWith('.json') && !lower.endsWith('.csv')) return
    try {
      const raw = await file.text()
      let parsed = {}
      if (lower.endsWith('.json')) {
        const json = JSON.parse(raw)
        parsed = Array.isArray(json) ? (json[0] || {}) : (json || {})
      } else {
        const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
        if (lines.length >= 2) {
          const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, '').toLowerCase())
          const values = lines[1].split(',').map((v) => v.trim().replace(/^"|"$/g, ''))
          headers.forEach((h, i) => {
            if (values[i] !== undefined && values[i] !== '') parsed[h] = values[i]
          })
        }
      }
      const norm = {}
      Object.entries(parsed).forEach(([k, v]) => {
        norm[String(k).trim().toLowerCase()] = v
      })
      let count = 0
      const apply = (keys, setter) => {
        for (const k of keys) {
          if (norm[k] !== undefined && norm[k] !== null && String(norm[k]).trim() !== '') {
            setter(String(norm[k]).trim())
            count++
            return
          }
        }
      }
      apply(['patient_name', 'name'], setPatientName)
      apply(['mrn', 'hospital_mrn'], setMrn)
      apply(['age'], setAge)
      apply(['sex', 'gender'], (val) => {
        const s = String(val).toLowerCase()
        setGender(s.startsWith('f') ? 'Female' : 'Male')
      })
      apply(['phone', 'mobile'], setPhone)
      apply(['email'], setEmail)
      apply(['etiology'], setEtiology)
      apply(['cirrhosis'], (val) => {
        const s = String(val).toLowerCase()
        setCirrhosis(s === 'true' || s === 'yes' || s === '1' || s === 'present')
      })
      apply(['afp', 'serum_afp'], setAfp)
      apply(['albumin'], setAlbumin)
      apply(['bilirubin', 'total_bilirubin'], setBilirubin)
      apply(['platelets', 'platelet_count'], setPlatelets)
      apply(['alt'], setAlt)
      apply(['ast'], setAst)
      apply(['inr'], setInr)
      apply(['creatinine'], setCreatinine)
      apply(['mki67'], setMki67)
      apply(['lesion_diameter_mm', 'tumor_size_mm', 'diameter_mm'], setLesionDiameter)
      if (count > 0) {
        setAutoFillBadge(`Auto-populated ${count} lab fields from ${file.name}`)
      }
    } catch {
      setError(`Could not parse ${file.name}. Verify valid CSV/JSON format.`)
    }
  }

  const handleLoadOrder = (ord) => {
    setActiveOrderId(ord.id)
    setPatientId(ord.patient_id)
    setPatientName(ord.patient_name)
    if (ord.mrn) setMrn(ord.mrn)
    if (ord.age !== undefined && ord.age !== null) setAge(String(ord.age))
    if (ord.sex) setGender(ord.sex)
    if (ord.phone) setPhone(ord.phone)
    if (ord.email) setEmail(ord.email)
    setNotice(`Loaded order ${ord.id} for ${ord.patient_name}`)
    setTimeout(() => setNotice(''), 2500)
  }

  const handleIngestAndSubmit = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      if (!patientName.trim()) {
        setError('Please enter the patient full name before submitting.')
        setSubmitting(false)
        return
      }
      // First register/update full demographics & clinical history in SQLite
      await apiFetch('/api/patients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patient_id: patientId.trim(),
          name: patientName.trim(),
          age: Number(age) || 58,
          gender,
          mrn: mrn.trim() || undefined,
          phone: phone.trim() || undefined,
          email: email.trim() || undefined,
          etiology,
          cirrhosis: Boolean(cirrhosis),
          ecog_status: Number(ecogStatus) || 0,
          afp: Number(afp) || 0,
          albumin: Number(albumin) || 3.6,
          bilirubin: Number(bilirubin) || 1.2,
          platelets: Number(platelets) || 160,
          alt: Number(alt) || 45,
          ast: Number(ast) || 50,
          inr: Number(inr) || 1.1,
          creatinine: Number(creatinine) || 0.9,
          lesion_diameter_mm: Number(lesionDiameter) || 24,
          mki67: mki67 !== '' ? Number(mki67) : undefined,
          clinical_notes: `Submitted by Diagnostic Radiology & Clinical Pathology Lab (${etiology}).`,
        }),
      }).catch(() => {})

      let res
      if (ctFile) {
        const form = new FormData()
        form.append('ct_scan', ctFile)
        const qs = new URLSearchParams({
          patient_id: patientId,
          name: patientName.trim(),
          age: String(Number(age) || 58),
          gender,
          mrn: mrn.trim() || `MRN-${patientId}`,
          afp: String(Number(afp) || 0),
          albumin: String(Number(albumin) || 3.6),
          bilirubin: String(Number(bilirubin) || 1.2),
          platelets: String(Number(platelets) || 160),
          alt: String(Number(alt) || 45),
          ast: String(Number(ast) || 50),
          inr: String(Number(inr) || 1.1),
          creatinine: String(Number(creatinine) || 0.9),
          cirrhosis: String(Boolean(cirrhosis)),
          lesion_diameter_mm: String(Number(lesionDiameter) || 24),
          fast_mode: 'false',
        })
        res = await apiFetch(`/api/v1/analyze/upload?${qs.toString()}`, { method: 'POST', body: form })
      } else {
        res = await apiFetch('/api/v1/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            patient_id: patientId,
            name: patientName.trim(),
            age: Number(age) || 58,
            gender,
            mrn: mrn.trim() || `MRN-${patientId}`,
            afp: Number(afp) || 0,
            albumin: Number(albumin) || 3.6,
            bilirubin: Number(bilirubin) || 1.2,
            platelets: Number(platelets) || 160,
            alt: Number(alt) || 45,
            ast: Number(ast) || 50,
            inr: Number(inr) || 1.1,
            creatinine: Number(creatinine) || 0.9,
            cirrhosis: Boolean(cirrhosis),
            lesion_diameter_mm: Number(lesionDiameter) || 24,
            genomic_features: mki67 !== '' ? { MKI67: Number(mki67) } : undefined,
            fast_mode: false,
          }),
        })
      }
      if (!res.ok) throw new Error(await parseApiError(res))
      const data = await res.json()
      setLastResult(data)

      if (activeOrderId) {
        await apiFetch(`/api/lab/orders/${activeOrderId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'submitted_to_doctor', notes: `Ingested (${ctFile ? ctFile.name : 'biomarkers only'}${reportFile ? ` + ${reportFile.name}` : ''}).` }),
        })
      } else {
        await apiFetch(`/api/patients/${encodeURIComponent(patientId)}/review`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ review_status: 'unreviewed', treatment_status: 'pending_review', doctor_notes: `Submitted by ${user?.name || 'Radiology & Pathology Lab'} (${user?.license_id || 'NABL'}).` }),
        })
      }
      await loadData()
      setNotice(`Case ${patientId} normalized and sent to Hepatologist Unreviewed Queue.`)
    } catch (err) {
      setError(err?.message || 'Submission failed.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDownloadPdf = async () => {
    if (!lastResult) return
    try {
      await downloadPdfReport(
        '/api/v1/report/pdf',
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(lastResult) },
        `HepatoCopilot_Lab_${lastResult.patient_id}.pdf`
      )
    } catch (err) {
      setError(err?.message || 'PDF download failed.')
    }
  }

  const pendingOrders = orders.filter(
    (o) => o.status !== 'submitted_to_doctor' && o.status !== 'completed'
  )

  return (
    <div style={{ height: '100vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', background: 'linear-gradient(135deg, #F8FAFC 0%, rgba(239, 246, 255, 0.55) 50%, #F1F5F9 100%)', color: '#0F172A', fontFamily: 'Inter, system-ui, sans-serif' }}>
      {/* Fixed Top Header */}
      <header style={{ flexShrink: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 24px', background: '#0F172A', color: '#FFFFFF', borderBottom: '1px solid #1E293B', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 34, height: 34, borderRadius: 10, background: '#1D4ED8', color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <FlaskConical size={18} />
          </div>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800 }}>HepatoCopilot <span style={{ color: '#34D399' }}>Radiology &amp; Pathology Lab</span></div>
            <div style={{ fontSize: 11, color: '#CBD5E1' }}>{user?.name || 'Radiology & Pathology Lab'}{user?.license_id ? ` · ${user.license_id}` : ''}{user?.email ? ` · ${user.email}` : ''}</div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {onSwitchPortal && (
            <div style={{ display: 'inline-flex', background: '#1E293B', padding: 3, borderRadius: 10 }}>
              {[['hospital', 'Admin'], ['doctor', 'Hepatologist'], ['lab', 'Lab']].map(([key, label]) => (
                <button key={key} type="button" onClick={() => onSwitchPortal(key)} style={{ padding: '5px 12px', borderRadius: 8, border: 'none', fontSize: 12, fontWeight: 700, cursor: 'pointer', background: key === 'lab' ? '#1D4ED8' : 'transparent', color: '#FFFFFF' }}>
                  {label}
                </button>
              ))}
            </div>
          )}
          <button type="button" onClick={loadData} style={{ padding: '7px 12px', borderRadius: 10, border: '1px solid #334155', background: '#1E293B', color: '#FFFFFF', fontSize: 12, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <RefreshCw size={14} /> Refresh
          </button>
          <button type="button" onClick={onLogout} style={{ padding: '7px 12px', borderRadius: 10, border: '1px solid #334155', background: 'transparent', color: '#E2E8F0', fontSize: 12, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <LogOut size={14} /> Sign Out
          </button>
        </div>
      </header>

      {/* Independent 2-Pane Split Layout */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'grid', gridTemplateColumns: 'minmax(320px, 390px) minmax(0, 1fr)', gap: 18, padding: 18 }}>
        {/* LEFT PANE: Incoming Orders Queue (pinned independently) */}
        <aside style={{ height: '100%', overflowY: 'auto', paddingRight: 4, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <section style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: 16, padding: 18 }}>
            <h2 style={{ margin: '0 0 4px', fontSize: 15.5, fontWeight: 700 }}>Incoming Hepatologist Orders ({pendingOrders.length})</h2>
            <p style={{ margin: '0 0 12px', fontSize: 12, color: '#475569' }}>Select any open order to auto-fill patient details.</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {loading ? (
                <p style={{ fontSize: 12.5, color: '#475569' }}>Loading orders…</p>
              ) : pendingOrders.length === 0 ? (
                <div style={{ padding: 14, borderRadius: 12, background: '#F1F5F9', border: '1px dashed #CBD5E1', fontSize: 12, color: '#475569' }}>
                  No pending lab orders yet. Upload any patient scan on the right to submit directly to the Hepatologist queue.
                </div>
              ) : pendingOrders.map(ord => (
                <div key={ord.id} style={{ padding: 12, borderRadius: 12, background: activeOrderId === ord.id ? '#ECFDF5' : '#F8FAFC', border: `1px solid ${activeOrderId === ord.id ? '#059669' : '#CBD5E1'}` }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <strong style={{ fontSize: 13 }}>{ord.patient_name} ({ord.patient_id})</strong>
                    <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 10, fontWeight: 700, background: ord.status === 'submitted_to_doctor' ? '#ECFDF5' : '#FEF3C7', color: ord.status === 'submitted_to_doctor' ? '#047857' : '#B45309' }}>
                      {ord.status === 'submitted_to_doctor' ? 'Sent to Doctor' : 'Pending Lab'}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: '#475569', marginBottom: 6 }}>Ordered by {ord.requested_by} · {ord.tests?.join(', ')}</div>
                  <button type="button" onClick={() => handleLoadOrder(ord)} style={{ padding: '4px 10px', borderRadius: 8, border: '1px solid #CBD5E1', background: '#FFFFFF', fontSize: 11.5, fontWeight: 600, cursor: 'pointer' }}>
                    Load into Form
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Recently Dispatched Audit Log */}
          <section style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: 16, padding: 18 }}>
            <h2 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700 }}>Recently Dispatched to Hepatologist ({dispatchedPatients.length})</h2>
            <p style={{ margin: '0 0 12px', fontSize: 11.5, color: '#475569' }}>NABL audit log of persisted 3D CT volumes &amp; lab panels.</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {dispatchedPatients.length === 0 ? (
                <div style={{ padding: 12, borderRadius: 10, background: '#F8FAFC', border: '1px dashed #CBD5E1', fontSize: 11.5, color: '#64748B' }}>
                  No patient cases dispatched yet.
                </div>
              ) : dispatchedPatients.map((pt) => (
                <div key={pt.id} style={{ padding: 10, borderRadius: 10, background: '#F8FAFC', border: '1px solid #E2E8F0', fontSize: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3, gap: 6 }}>
                    <strong style={{ color: '#0F172A' }}>{pt.name} ({pt.mrn || pt.id})</strong>
                    <span style={{ padding: '2px 7px', borderRadius: 999, fontSize: 10, fontWeight: 700, background: pt.review_status === 'reviewed' ? '#ECFDF5' : '#FEF3C7', color: pt.review_status === 'reviewed' ? '#047857' : '#B45309', whiteSpace: 'nowrap' }}>
                      {pt.review_status === 'reviewed' ? 'Reviewed' : 'Awaiting Hepatologist'}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: '#475569' }}>
                    <span style={{ padding: '1px 6px', borderRadius: 6, fontWeight: 600, marginRight: 6, background: pt.ct_scan_attached ? '#ECFDF5' : '#F1F5F9', color: pt.ct_scan_attached ? '#047857' : '#64748B', border: `1px solid ${pt.ct_scan_attached ? '#A7F3D0' : '#CBD5E1'}` }}>
                      {pt.ct_scan_attached ? pt.ct_scan_filename : 'Labs Only'}
                    </span>
                    AFP: {pt.afp ?? '—'} ng/mL
                  </div>
                </div>
              ))}
            </div>
          </section>
        </aside>

        {/* RIGHT PANE: Ingestion Form + Instant Output & PDF */}
        <main style={{ height: '100%', overflowY: 'auto', paddingRight: 6, paddingBottom: 72, display: 'flex', flexDirection: 'column', gap: 18 }}>
          {error && <div style={{ padding: '10px 14px', borderRadius: 12, background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}><AlertTriangle size={16} /> {error}</div>}
          {notice && <div style={{ padding: '10px 14px', borderRadius: 12, background: '#ECFDF5', border: '1px solid #6EE7B7', color: '#047857', fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}><CheckCircle2 size={16} /> {notice}</div>}

          <form onSubmit={handleIngestAndSubmit} style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: 16, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 7 }}><Upload size={17} style={{ color: '#1D4ED8' }} /> Structured 3D CT &amp; Biomarker Ingestion</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
              {[
                ['Patient ID', patientId, setPatientId, 'text'],
                ['Hospital MRN', mrn, setMrn, 'text'],
                ['Patient Full Name', patientName, setPatientName, 'text'],
                ['Age (years)', age, setAge, 'number'],
                ['Registered Phone (SMS/WhatsApp)', phone, setPhone, 'tel'],
                ['Registered Email', email, setEmail, 'email'],
                ['Serum AFP (ng/mL)', afp, setAfp, 'number'],
                ['Albumin (g/dL)', albumin, setAlbumin, 'number'],
                ['Total Bilirubin (mg/dL)', bilirubin, setBilirubin, 'number'],
                ['Platelets (10³/µL)', platelets, setPlatelets, 'number'],
                ['ALT (U/L)', alt, setAlt, 'number'],
                ['AST (U/L)', ast, setAst, 'number'],
                ['INR', inr, setInr, 'number'],
                ['Creatinine (mg/dL)', creatinine, setCreatinine, 'number'],
                ['Max Lesion Diameter (mm)', lesionDiameter, setLesionDiameter, 'number'],
                ['MKI67 Expression (Optional)', mki67, setMki67, 'number'],
              ].map(([label, val, setter, type]) => (
                <label key={label} style={{ fontSize: 11.5, fontWeight: 600, color: '#334155', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {label}
                  <input type={type} step="any" value={val} onChange={e => setter(e.target.value)} style={{ padding: '8px 10px', borderRadius: 9, border: '1px solid #CBD5E1', fontSize: 13 }} />
                </label>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
              <label style={{ fontSize: 11.5, fontWeight: 600, color: '#334155', display: 'flex', flexDirection: 'column', gap: 4 }}>
                Biological Sex
                <select value={gender} onChange={e => setGender(e.target.value)} style={{ padding: '8px 10px', borderRadius: 9, border: '1px solid #CBD5E1', fontSize: 13 }}>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                </select>
              </label>
              <label style={{ fontSize: 11.5, fontWeight: 600, color: '#334155', display: 'flex', flexDirection: 'column', gap: 4 }}>
                Underlying Liver Disease / Etiology
                <select value={etiology} onChange={e => setEtiology(e.target.value)} style={{ padding: '8px 10px', borderRadius: 9, border: '1px solid #CBD5E1', fontSize: 13 }}>
                  <option value="Chronic Hepatitis B">Chronic Hepatitis B</option>
                  <option value="Chronic Hepatitis C">Chronic Hepatitis C</option>
                  <option value="MASLD / NASH">MASLD / NASH</option>
                  <option value="Alcohol-Associated Cirrhosis">Alcohol-Associated Cirrhosis</option>
                  <option value="Cryptogenic">Cryptogenic</option>
                </select>
              </label>
              <label style={{ fontSize: 11.5, fontWeight: 600, color: '#334155', display: 'flex', flexDirection: 'column', gap: 4 }}>
                ECOG Performance Status
                <select value={ecogStatus} onChange={e => setEcogStatus(e.target.value)} style={{ padding: '8px 10px', borderRadius: 9, border: '1px solid #CBD5E1', fontSize: 13 }}>
                  <option value="0">0 — Fully Active</option>
                  <option value="1">1 — Restricted Strenuous Activity</option>
                  <option value="2">2 — Ambulatory, Capable of Self-Care</option>
                  <option value="3">3 — Limited Self-Care</option>
                </select>
              </label>
              <label style={{ fontSize: 11.5, fontWeight: 600, color: '#334155', display: 'flex', alignItems: 'center', gap: 8, paddingTop: 18 }}>
                <input type="checkbox" checked={cirrhosis} onChange={e => setCirrhosis(e.target.checked)} />
                Cirrhosis Present
              </label>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              <label style={{ fontSize: 11.5, fontWeight: 600, display: 'flex', flexDirection: 'column', gap: 4, padding: 12, borderRadius: 10, background: '#F1F5F9', border: '1px dashed #94A3B8' }}>
                <span>Abdominal/Hepatic 3D CT Volume (.nii, .nii.gz, .dcm)</span>
                {ctFile && <span style={{ color: '#047857', fontSize: 11 }}>Selected file: {ctFile.name} ({(ctFile.size / (1024 * 1024)).toFixed(2)} MB)</span>}
                <input type="file" accept=".nii,.nii.gz,.gz,.dcm,application/octet-stream,*/*" onChange={e => setCtFile(e.target.files?.[0] || null)} style={{ fontSize: 11 }} />
              </label>
              <label style={{ fontSize: 11.5, fontWeight: 600, display: 'flex', flexDirection: 'column', gap: 4, padding: 12, borderRadius: 10, background: '#F1F5F9', border: '1px dashed #94A3B8' }}>
                <span>Lab Report (.csv, .json, .pdf)</span>
                {reportFile && <span style={{ color: '#1D4ED8', fontSize: 11 }}>Selected file: {reportFile.name}</span>}
                {autoFillBadge && (
                  <span style={{ display: 'inline-block', alignSelf: 'flex-start', padding: '2px 8px', borderRadius: 999, background: '#ECFDF5', border: '1px solid #6EE7B7', color: '#047857', fontSize: 11, fontWeight: 700 }}>
                    {autoFillBadge}
                  </span>
                )}
                <input type="file" accept=".csv,.json,.pdf" onChange={handleReportUpload} style={{ fontSize: 11 }} />
              </label>
            </div>

            <button type="submit" disabled={submitting} style={{ alignSelf: 'flex-start', padding: '10px 18px', borderRadius: 10, border: 'none', background: '#1D4ED8', color: '#FFFFFF', fontWeight: 700, fontSize: 13, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              <Send size={15} /> {submitting ? 'Uploading & Preprocessing 3D CT Volume...' : 'Normalize & Send to Hepatologist Queue'}
            </button>
          </form>

          {lastResult && (
            <section style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: 16, padding: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
              <div>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: '#059669' }}><FileText size={13} style={{ verticalAlign: 'middle' }} /> SUBMITTED TO DOCTOR UNREVIEWED QUEUE</div>
                <div style={{ fontSize: 17, fontWeight: 800, marginTop: 2 }}>{lastResult.patient_name} ({lastResult.patient_id})</div>
                <div style={{ fontSize: 12.5, color: '#475569', marginTop: 2 }}>
                  AFP: {lastResult.metrics?.afp} ng/mL · ALBI: {lastResult.metrics?.albi_grade} · LI-RADS: {lastResult.metrics?.lirads_category} · Risk: {lastResult.hazard_scores?.risk_tier}
                </div>
                <div style={{ fontSize: 11.5, marginTop: 4, fontWeight: 600, color: lastResult.ct_scan_attached ? '#047857' : '#64748B' }}>
                  {lastResult.ct_scan_attached
                    ? `Persisted 3D CT: ${lastResult.ct_scan_filename} (auto-loads for Doctor)`
                    : 'No 3D CT attached (biomarkers only)'}
                </div>
              </div>
              <button type="button" onClick={handleDownloadPdf} style={{ padding: '9px 14px', borderRadius: 10, border: '1px solid #1D4ED8', background: '#EFF6FF', color: '#1E40AF', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Download size={15} /> Download Lab Summary PDF
              </button>
            </section>
          )}
        </main>
      </div>
    </div>
  )
}
