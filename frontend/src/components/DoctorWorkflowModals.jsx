import React, { useEffect, useState } from 'react'
import { apiFetch } from '../apiClient'
import {
  CheckCircle2, MessageSquare, Send, X, FlaskConical,
  Paperclip, Mail, Phone, ShieldCheck, AlertCircle
} from 'lucide-react'

export function DoctorQueuesAndActions({
  onOpenPatient,
  onNotice,
  onRequestLabOpen,
}) {
  const [patients, setPatients] = useState([])
  const [pendingOrders, setPendingOrders] = useState([])
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    try {
      const [pRes, oRes] = await Promise.all([
        apiFetch('/api/patients'),
        apiFetch('/api/lab/orders'),
      ])
      if (pRes.ok) setPatients(await pRes.json())
      if (oRes.ok) {
        const orders = await oRes.json()
        setPendingOrders((Array.isArray(orders) ? orders : []).filter(o => o.status !== 'submitted_to_doctor' && o.status !== 'completed'))
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const unreviewed = patients.filter(p => p.review_status !== 'reviewed')
  const reviewed = patients.filter(p => p.review_status === 'reviewed')
  const underTx = patients.filter(p => p.treatment_status === 'under_treatment')

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Compact KPI Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
        <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: 14, padding: '12px 16px' }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: '#475569' }}>Unreviewed (From Lab)</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#B45309' }}>{loading ? '…' : unreviewed.length}</div>
        </div>
        <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: 14, padding: '12px 16px' }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: '#475569' }}>Reviewed by Me</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#059669' }}>{loading ? '…' : reviewed.length}</div>
        </div>
        <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: 14, padding: '12px 16px' }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: '#475569' }}>Under Treatment</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#1D4ED8' }}>{loading ? '…' : underTx.length}</div>
        </div>
        <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: 14, padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <button
            type="button"
            onClick={onRequestLabOpen}
            style={{ width: '100%', padding: '9px 12px', borderRadius: 10, border: 'none', background: '#0F172A', color: '#FFFFFF', fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
          >
            <FlaskConical size={14} /> + Request Lab / CT Scan
          </button>
        </div>
      </div>

      {/* Dual Queues */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 12 }}>
        <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: 14, padding: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#0F172A', marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>Unreviewed Patients (Sent by Lab)</span>
            {pendingOrders.length > 0 && (
              <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 7px', borderRadius: 999, background: '#EFF6FF', color: '#1E40AF' }}>
                {pendingOrders.length} pending lab order{pendingOrders.length === 1 ? '' : 's'}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {unreviewed.length === 0 ? (
              <div style={{ fontSize: 12, color: '#475569' }}>All lab submissions reviewed.</div>
            ) : unreviewed.map(p => (
              <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '7px 10px', borderRadius: 10, background: '#FFFBEB', border: '1px solid #FDE68A', fontSize: 12 }}>
                <div style={{ minWidth: 0 }}>
                  <strong>{p.name}</strong> <span style={{ color: '#475569' }}>({p.id} · AFP {p.afp ?? '—'})</span>
                  {p.ct_scan_attached && (
                    <span style={{ marginLeft: 6, padding: '1px 6px', borderRadius: 6, fontSize: 10.5, fontWeight: 700, background: '#ECFDF5', color: '#047857', border: '1px solid #6EE7B7' }}>
                      {p.ct_scan_filename}
                    </span>
                  )}
                </div>
                <button type="button" onClick={() => { onOpenPatient(p); if (onNotice) onNotice(`Opened ${p.name} in Workstation.`) }} style={{ flexShrink: 0, padding: '4px 9px', borderRadius: 7, border: '1px solid #059669', background: '#FFFFFF', color: '#047857', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
                  Open Case
                </button>
              </div>
            ))}
          </div>
        </div>

        <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: 14, padding: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#0F172A', marginBottom: 8 }}>Reviewed Patients (With Reports)</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {reviewed.length === 0 ? (
              <div style={{ fontSize: 12, color: '#475569' }}>No reviewed patients yet.</div>
            ) : reviewed.slice(0, 4).map(p => (
              <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '7px 10px', borderRadius: 10, background: '#F0FDFA', border: '1px solid #99F6E4', fontSize: 12 }}>
                <div><strong>{p.name}</strong> <span style={{ color: '#475569' }}>({p.override_stage || p.risk_tier})</span></div>
                <button type="button" onClick={() => onOpenPatient(p)} style={{ padding: '4px 9px', borderRadius: 7, border: '1px solid #CBD5E1', background: '#FFFFFF', color: '#334155', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
                  Review
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

export function RequestLabModal({ open, onClose, defaultPatientId, defaultPatientName, currentUser, onNotice, onOrderCreated }) {
  const [pid, setPid] = useState(defaultPatientId || `PT-${Math.floor(10500 + Math.random() * 89000)}`)
  const [pname, setPname] = useState(defaultPatientName || '')
  const [mrn, setMrn] = useState('')
  const [age, setAge] = useState('58')
  const [sex, setSex] = useState('Male')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [tests, setTests] = useState('Triphasic Abdominal CT, Serum AFP, ALBI / LFT Panel')
  const [priority, setPriority] = useState('urgent')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (defaultPatientId) setPid(defaultPatientId)
    if (defaultPatientName) setPname(defaultPatientName)
  }, [defaultPatientId, defaultPatientName])

  if (!open) return null

  const submit = async (e) => {
    e.preventDefault()
    if (!pid.trim() || !pname.trim()) {
      setError('Patient ID and Patient Name are required.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const testList = tests.split(',').map(s => s.trim()).filter(Boolean)
      const res = await apiFetch('/api/lab/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patient_id: pid.trim(),
          patient_name: pname.trim(),
          mrn: mrn.trim() || `MRN-${pid.trim()}`,
          age: Number(age) || 58,
          sex,
          phone: phone.trim(),
          email: email.trim(),
          requested_tests: testList,
          tests: testList,
          priority,
          clinical_notes: notes,
          notes,
          ordered_by: currentUser?.name || 'Consultant Hepatologist',
        }),
      })
      if (!res.ok) {
        let msg = `HTTP ${res.status}`
        try {
          const d = await res.json()
          msg = d.detail || msg
        } catch {}
        throw new Error(msg)
      }
      if (onNotice) onNotice(`Lab / CT order sent for ${pname} (${pid}).`)
      if (onOrderCreated) onOrderCreated()
      onClose()
    } catch (err) {
      setError(err?.message || 'Unable to send lab order.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <form onSubmit={submit} style={{ background: '#FFFFFF', borderRadius: 16, padding: 22, width: '100%', maxWidth: 480, display: 'flex', flexDirection: 'column', gap: 10, boxShadow: '0 20px 50px rgba(15,23,42,0.25)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: 16 }}>Request Lab / CT Scan</h3>
          <button type="button" onClick={onClose} style={{ background: 'transparent', border: 'none', cursor: 'pointer' }}><X size={18} /></button>
        </div>
        {error && <div style={{ padding: '8px 10px', borderRadius: 8, background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: 12 }}>{error}</div>}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <label style={{ fontSize: 12, fontWeight: 600 }}>Patient ID <input required value={pid} onChange={e => setPid(e.target.value)} style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }} /></label>
          <label style={{ fontSize: 12, fontWeight: 600 }}>MRN <input value={mrn} onChange={e => setMrn(e.target.value)} placeholder="Auto if blank" style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }} /></label>
        </div>
        <label style={{ fontSize: 12, fontWeight: 600 }}>Patient Name <input required value={pname} onChange={e => setPname(e.target.value)} placeholder="Full name" style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }} /></label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
          <label style={{ fontSize: 12, fontWeight: 600 }}>Age <input type="number" value={age} onChange={e => setAge(e.target.value)} style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }} /></label>
          <label style={{ fontSize: 12, fontWeight: 600 }}>Sex
            <select value={sex} onChange={e => setSex(e.target.value)} style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }}>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
            </select>
          </label>
          <label style={{ fontSize: 12, fontWeight: 600 }}>Priority
            <select value={priority} onChange={e => setPriority(e.target.value)} style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }}>
              <option value="routine">Routine</option>
              <option value="urgent">Urgent</option>
              <option value="stat">STAT</option>
            </select>
          </label>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <label style={{ fontSize: 12, fontWeight: 600 }}>Mobile <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="+91-..." style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }} /></label>
          <label style={{ fontSize: 12, fontWeight: 600 }}>Email <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="patient@..." style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }} /></label>
        </div>
        <label style={{ fontSize: 12, fontWeight: 600 }}>Tests (comma-separated) <input value={tests} onChange={e => setTests(e.target.value)} style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }} /></label>
        <label style={{ fontSize: 12, fontWeight: 600 }}>Clinical Notes <textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }} /></label>
        <button type="submit" disabled={busy} style={{ padding: '10px 14px', borderRadius: 10, border: 'none', background: '#059669', color: '#FFFFFF', fontWeight: 700, cursor: 'pointer' }}>
          {busy ? 'Sending…' : 'Send Order to Radiology & Pathology Lab'}
        </button>
      </form>
    </div>
  )
}

export function DispatchAndOverrideModal({
  open,
  mode, // 'dispatch' | 'override'
  onClose,
  patientId,
  patientName,
  aiStage,
  aiRisk,
  dispatchLog,
  onSaveOverride,
}) {
  const [stage, setStage] = useState(aiStage || 'Stage B')
  const [risk, setRisk] = useState(aiRisk || 'Intermediate Risk')
  const [remarks, setRemarks] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (aiStage) setStage(aiStage)
    if (aiRisk) setRisk(aiRisk)
  }, [aiStage, aiRisk])

  if (!open) return null

  const submitOverride = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      await onSaveOverride({ override_stage: stage, override_risk: risk, doctor_notes: remarks })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ background: '#FFFFFF', borderRadius: 16, padding: 22, width: '100%', maxWidth: 460, boxShadow: '0 20px 50px rgba(15,23,42,0.25)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 16, display: 'flex', alignItems: 'center', gap: 6 }}>
            {mode === 'dispatch' ? <><CheckCircle2 size={18} style={{ color: '#059669' }} /> Patient Report Dispatch</> : <><ShieldCheck size={18} style={{ color: '#0F172A' }} /> Cross-Verify / Doctor Override</>}
          </h3>
          <button type="button" onClick={onClose} style={{ background: 'transparent', border: 'none', cursor: 'pointer' }}><X size={18} /></button>
        </div>

        {mode === 'dispatch' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 12.5, color: '#475569' }}>
              <strong>{patientName} ({patientId})</strong> marked as <strong>Reviewed</strong>. Simulated multi-channel delivery log (sandbox mode):
            </div>
            {(dispatchLog || []).map((d, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderRadius: 10, background: '#F0FDFA', border: '1px solid #99F6E4', fontSize: 12.5 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                  {d.channel === 'Gmail' ? <Mail size={14} /> : <Phone size={14} />} {d.channel}
                </span>
                <span style={{ color: '#047857', fontWeight: 600 }}>✓ {d.status} ({d.recipient})</span>
              </div>
            ))}
            <div style={{ fontSize: 11, color: '#475569', display: 'flex', alignItems: 'center', gap: 5 }}>
              <AlertCircle size={13} /> Demo/sandbox delivery simulation — no external patient messages sent.
            </div>
            <button type="button" onClick={onClose} style={{ padding: '9px 14px', borderRadius: 10, border: 'none', background: '#0F172A', color: '#FFFFFF', fontWeight: 700, cursor: 'pointer' }}>Done</button>
          </div>
        ) : (
          <form onSubmit={submitOverride} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 12, color: '#475569' }}>Human-in-the-Loop Audit Trail for <strong>{patientName} ({patientId})</strong></div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>
              Verified BCLC Stage
              <select value={stage} onChange={e => setStage(e.target.value)} style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }}>
                <option value="Stage 0/A">Stage 0/A (Early)</option>
                <option value="Stage B">Stage B (Intermediate)</option>
                <option value="Stage C">Stage C (Advanced)</option>
                <option value="Stage D">Stage D (Terminal)</option>
              </select>
            </label>
            <label style={{ fontSize: 12, fontWeight: 600 }}>
              Verified Risk Tier
              <select value={risk} onChange={e => setRisk(e.target.value)} style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }}>
                <option value="Low Risk">Low Risk</option>
                <option value="Intermediate Risk">Intermediate Risk</option>
                <option value="High Risk">High Risk</option>
              </select>
            </label>
            <label style={{ fontSize: 12, fontWeight: 600 }}>
              Clinical Remarks / Justification
              <textarea rows={3} required value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="Enter clinical rationale for confirming or modifying AI output..." style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }} />
            </label>
            <button type="submit" disabled={busy} style={{ padding: '10px 14px', borderRadius: 10, border: 'none', background: '#059669', color: '#FFFFFF', fontWeight: 700, cursor: 'pointer' }}>
              {busy ? 'Saving Override…' : 'Confirm Override & Mark Reviewed'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}

export function SpecialistChatDrawer({ patientId, patientName }) {
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [attachment, setAttachment] = useState(null)

  const loadMsgs = async () => {
    const r = await apiFetch('/api/chat/messages')
    if (r.ok) setMessages(await r.json())
  }

  useEffect(() => { if (open) loadMsgs() }, [open])

  const sendMsg = async (e) => {
    e.preventDefault()
    if (!draft.trim() && !attachment) return
    const res = await apiFetch('/api/chat/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: currentUser?.name || 'Consultant Hepatologist',
        role: 'Hepatology & Liver Oncology',
        text: draft.trim() || `Shared attachment for ${patientName}`,
        attachment,
      }),
    })
    if (res.ok) {
      const m = await res.json()
      setMessages(prev => [...prev, m])
      setDraft('')
      setAttachment(null)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        style={{
          position: 'fixed',
          bottom: 22,
          right: 22,
          zIndex: 900,
          padding: '12px 18px',
          borderRadius: 999,
          border: 'none',
          background: '#0F172A',
          color: '#FFFFFF',
          fontSize: 13,
          fontWeight: 700,
          cursor: 'pointer',
          boxShadow: '0 10px 28px rgba(15,23,42,0.28)',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <MessageSquare size={16} /> Doctor Consult Chat
      </button>

      {open && (
        <div style={{ position: 'fixed', bottom: 76, right: 22, width: 340, maxWidth: 'calc(100vw - 32px)', height: 430, background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: 16, boxShadow: '0 18px 46px rgba(15,23,42,0.22)', zIndex: 950, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div style={{ padding: '12px 14px', background: '#0F172A', color: '#FFFFFF', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700 }}>Tumor-Board Doctor Consult Chat</div>
              <div style={{ fontSize: 10.5, opacity: 0.8 }}>Active case: {patientName} ({patientId})</div>
            </div>
            <button type="button" onClick={() => setOpen(false)} style={{ background: 'transparent', border: 'none', color: '#FFFFFF', cursor: 'pointer' }}><X size={16} /></button>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 8, background: '#F1F5F9' }}>
            {messages.map(m => (
              <div key={m.id} style={{ padding: '8px 10px', borderRadius: 10, background: '#FFFFFF', border: '1px solid #CBD5E1', fontSize: 12 }}>
                <div style={{ fontWeight: 700, fontSize: 11, color: '#059669' }}>{m.sender}</div>
                <div style={{ color: '#0F172A', marginTop: 2 }}>{m.text}</div>
                {m.attachment && (
                  <div style={{ marginTop: 5, fontSize: 10.5, padding: '3px 7px', borderRadius: 6, background: '#F0FDFA', color: '#047857', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Paperclip size={11} /> {m.attachment.label}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div style={{ padding: '6px 10px', display: 'flex', gap: 6, borderTop: '1px solid #CBD5E1', background: '#FFFFFF' }}>
            <button type="button" onClick={() => setAttachment({ type: 'report_pdf', label: `${patientId}_Report.pdf` })} style={{ fontSize: 10.5, padding: '3px 7px', borderRadius: 6, border: '1px solid #CBD5E1', background: '#F1F5F9', cursor: 'pointer' }}>+ PDF</button>
            <button type="button" onClick={() => setAttachment({ type: 'gradcam_slice', label: `${patientId}_GradCAM.png` })} style={{ fontSize: 10.5, padding: '3px 7px', borderRadius: 6, border: '1px solid #CBD5E1', background: '#F1F5F9', cursor: 'pointer' }}>+ Grad-CAM</button>
            {attachment && <span style={{ fontSize: 10.5, color: '#059669', alignSelf: 'center' }}>Attached: {attachment.label}</span>}
          </div>

          <form onSubmit={sendMsg} style={{ display: 'flex', gap: 6, padding: 10, borderTop: '1px solid #CBD5E1', background: '#FFFFFF' }}>
            <input value={draft} onChange={e => setDraft(e.target.value)} placeholder="Message tumor board…" style={{ flex: 1, padding: '7px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12 }} />
            <button type="submit" style={{ padding: '7px 11px', borderRadius: 8, border: 'none', background: '#059669', color: '#FFFFFF', cursor: 'pointer' }}><Send size={14} /></button>
          </form>
        </div>
      )}
    </>
  )
}

