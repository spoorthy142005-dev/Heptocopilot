import React, { useEffect, useState } from 'react'
import { API_BASE, apiFetch } from '../../apiClient'
import {
  Building2, Users, Activity, ShieldCheck, LogOut, RefreshCw,
  AlertTriangle, CheckCircle2, UserPlus, Stethoscope, FlaskConical, Server
} from 'lucide-react'

export default function HospitalPortalLayout({ user, onLogout, onSwitchPortal }) {
  const [patients, setPatients] = useState([])
  const [credentials, setCredentials] = useState([])
  const [health, setHealth] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [credRole, setCredRole] = useState('doctor')
  const [credName, setCredName] = useState('')
  const [credLicense, setCredLicense] = useState('')
  const [credQual, setCredQual] = useState('DM Hepatology')
  const [credDept, setCredDept] = useState('Liver Transplant & Oncology')
  const [credEmail, setCredEmail] = useState('')
  const [credPhone, setCredPhone] = useState('')
  const [credPassword, setCredPassword] = useState('')
  const [issuedBanner, setIssuedBanner] = useState(null)
  const [copiedCred, setCopiedCred] = useState(false)
  const [savingCred, setSavingCred] = useState(false)

  const handleGenerateTempPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$'
    let out = 'HC-'
    for (let i = 0; i < 10; i++) out += chars[Math.floor(Math.random() * chars.length)]
    setCredPassword(out)
  }

  const loadLiveData = async () => {
    setLoading(true)
    setError('')
    try {
      const [pRes, cRes, hRes] = await Promise.all([
        apiFetch('/api/patients'),
        apiFetch('/api/admin/credentials'),
        apiFetch('/api/health'),
      ])
      if (pRes.ok) setPatients(await pRes.json())
      if (cRes.ok) setCredentials(await cRes.json())
      if (hRes.ok) setHealth(await hRes.json())
    } catch (err) {
      setError(err?.message || 'Unable to load hospital telemetry.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadLiveData() }, [])

  const handleAddCredential = async (e) => {
    e.preventDefault()
    if (!credName.trim() || !credLicense.trim() || !credEmail.trim()) {
      setError('Name, License / Lab ID, and Email are required.')
      return
    }
    setSavingCred(true)
    setError('')
    try {
      const res = await apiFetch('/api/admin/credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: credRole,
          name: credName,
          license_id: credLicense,
          email: credEmail,
          phone: credPhone,
          qualification: credQual,
          department: credDept,
          password: credPassword || undefined,
        }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const created = await res.json()
      setCredentials((prev) => [created, ...prev])
      setIssuedBanner({
        name: created.name,
        email: created.email,
        license_id: created.license_id,
        password: created.provisional_password || credPassword,
        role: created.role,
        phone: created.phone || credPhone,
        channels: created.dispatch_channels || ['Institutional Email', 'SMS'],
      })
      setCopiedCred(false)
      setCredName('')
      setCredLicense('')
      setCredEmail('')
      setCredPhone('')
      setCredPassword('')
      setNotice(`Verified ${created.role.toUpperCase()}: ${created.name} (${created.license_id})`)
      setTimeout(() => setNotice(''), 3500)
    } catch (err) {
      setError(err?.message || 'Failed to save credential.')
    } finally {
      setSavingCred(false)
    }
  }

  const handleToggleCredential = async (cred) => {
    const nextStatus = cred.status === 'verified' ? 'suspended' : 'verified'
    setError('')
    try {
      const res = await apiFetch(`/api/admin/credentials/${encodeURIComponent(cred.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const updated = await res.json()
      setCredentials((prev) => prev.map((c) => (c.id === cred.id ? updated : c)))
      setNotice(`${updated.name} (${updated.license_id}) is now ${updated.status}.`)
      setTimeout(() => setNotice(''), 3500)
    } catch (err) {
      setError(err?.message || 'Failed to update credential status.')
    }
  }

  const totalScreened = patients.length
  const reviewedCount = patients.filter(p => p.review_status === 'reviewed').length
  const awaitingCount = patients.filter(p => p.review_status !== 'reviewed').length
  const highRiskCount = patients.filter(p => String(p.risk_tier || '').toLowerCase() === 'high').length
  const modRiskCount = patients.filter(p => String(p.risk_tier || '').toLowerCase() === 'moderate').length
  const lowRiskCount = patients.filter(p => String(p.risk_tier || '').toLowerCase() === 'low').length
  const riskTotal = Math.max(1, highRiskCount + modRiskCount + lowRiskCount)
  const underTreatmentCount = patients.filter(p => p.treatment_status === 'under_treatment').length
  const verifiedDoctors = credentials.filter(c => c.role === 'doctor' && c.status === 'verified').length
  const activeLabs = credentials.filter(c => c.role === 'lab' && c.status === 'verified').length
  const funnelMax = Math.max(1, totalScreened)

  const kpis = [
    { label: 'Total HCC Screened', value: totalScreened, sub: 'Live registry', Icon: Users, accent: '#0F172A' },
    { label: 'Reviewed by Doctor', value: reviewedCount, sub: `${totalScreened ? Math.round((reviewedCount / totalScreened) * 100) : 0}% complete`, Icon: CheckCircle2, accent: '#059669' },
    { label: 'Under Treatment', value: underTreatmentCount, sub: 'Active HCC pathway', Icon: Activity, accent: '#1D4ED8' },
    { label: 'Licensed Hepatologists', value: verifiedDoctors, sub: 'Verified MD accounts', Icon: Stethoscope, accent: '#059669' },
    { label: 'Active Doctors & Labs', value: verifiedDoctors + activeLabs, sub: `${verifiedDoctors} MD · ${activeLabs} Lab`, Icon: FlaskConical, accent: '#0F172A' },
  ]

  return (
    <div style={{ height: '100vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', background: '#F3F4F6', color: '#0F172A', fontFamily: 'Inter, system-ui, sans-serif' }}>
      {/* Fixed Top Admin Header */}
      <header style={{ flexShrink: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 24px', background: '#0F172A', color: '#FFFFFF', borderBottom: '1px solid #1E293B', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 34, height: 34, borderRadius: 10, background: '#1D4ED8', color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Building2 size={18} />
          </div>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800 }}>HepatoCopilot <span style={{ color: '#34D399' }}>Hospital Administration</span></div>
            <div style={{ fontSize: 11, color: '#CBD5E1' }}>{user?.name || 'Hospital Administrator'}{user?.email ? ` · ${user.email}` : ''} · Verified Operations</div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {onSwitchPortal && (
            <div style={{ display: 'inline-flex', background: '#1E293B', padding: 3, borderRadius: 10 }}>
              {[['hospital', 'Admin'], ['doctor', 'Hepatologist'], ['lab', 'Lab']].map(([key, label]) => (
                <button key={key} type="button" onClick={() => onSwitchPortal(key)} style={{ padding: '5px 12px', borderRadius: 8, border: 'none', fontSize: 12, fontWeight: 700, cursor: 'pointer', background: key === 'hospital' ? '#1D4ED8' : 'transparent', color: '#FFFFFF' }}>
                  {label}
                </button>
              ))}
            </div>
          )}
          <button type="button" onClick={loadLiveData} style={{ padding: '7px 12px', borderRadius: 10, border: '1px solid #334155', background: '#1E293B', color: '#FFFFFF', fontSize: 12, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <RefreshCw size={14} /> Refresh
          </button>
          <button type="button" onClick={onLogout} style={{ padding: '7px 12px', borderRadius: 10, border: '1px solid #334155', background: 'transparent', color: '#E2E8F0', fontSize: 12, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <LogOut size={14} /> Sign Out
          </button>
        </div>
      </header>

      {/* Independent 2-Pane Split Workspace */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'grid', gridTemplateColumns: 'minmax(290px, 340px) minmax(0, 1fr)', gap: 18, padding: 18 }}>
        {/* LEFT PANE: 5 KPI Cards + System & Checkpoint Health */}
        <aside style={{ height: '100%', overflowY: 'auto', paddingRight: 4, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {kpis.map(({ label, value, sub, Icon, accent }) => (
              <div key={label} style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: 14, padding: '14px 16px', boxShadow: '0 1px 3px rgba(15,23,42,0.05)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: '#475569' }}>{label}</span>
                  <Icon size={16} style={{ color: accent }} />
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 4 }}>
                  <span style={{ fontSize: 24, fontWeight: 800, color: '#0F172A' }}>{loading ? '…' : value}</span>
                  <span style={{ fontSize: 11, color: '#475569' }}>{sub}</span>
                </div>
              </div>
            ))}
          </div>

          <section style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: 14, padding: 16 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#0F172A', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
              <Server size={14} style={{ color: '#1D4ED8' }} /> System &amp; Checkpoints
            </div>
            <div style={{ fontSize: 11.5, color: '#334155', display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div>API: <strong>{API_BASE}</strong></div>
              <div>Mode: <strong>{health?.auth_mode || '—'}</strong> · Store: <strong>{health?.persistence_mode || '—'}</strong></div>
              <div>PyTorch: <strong>{health?.torch_version || '—'}</strong></div>
            </div>
            {health?.checkpoints && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                {Object.entries(health.checkpoints).map(([k, ok]) => (
                  <span key={k} style={{ padding: '2px 8px', borderRadius: 999, fontSize: 10.5, fontWeight: 700, background: ok ? '#ECFDF5' : '#FEF3C7', color: ok ? '#047857' : '#B45309', border: `1px solid ${ok ? '#6EE7B7' : '#FCD34D'}` }}>
                    {k}: {ok ? 'ready' : 'missing'}
                  </span>
                ))}
              </div>
            )}
          </section>
        </aside>

        {/* RIGHT PANE: Screening Funnel, License Registry & Patient Cohort */}
        <main style={{ height: '100%', overflowY: 'auto', paddingRight: 6, paddingBottom: 72, display: 'flex', flexDirection: 'column', gap: 18 }}>
          {error && <div style={{ padding: '10px 14px', borderRadius: 12, background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}><AlertTriangle size={16} /> {error}</div>}
          {notice && <div style={{ padding: '10px 14px', borderRadius: 12, background: '#ECFDF5', border: '1px solid #6EE7B7', color: '#047857', fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}><ShieldCheck size={16} /> {notice}</div>}

          {/* Screening Funnel + Live Risk Stratification */}
          <section style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: 16, padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
              <div>
                <h2 style={{ margin: '0 0 4px', fontSize: 16, fontWeight: 700 }}>HCC Patient Screening Funnel</h2>
                <p style={{ margin: 0, fontSize: 12.5, color: '#475569' }}>Live Screened vs. Reviewed by Hepatologist vs. Under Active Treatment</p>
              </div>
              <span style={{
                padding: '5px 12px',
                borderRadius: 999,
                fontSize: 11.5,
                fontWeight: 700,
                background: awaitingCount > 0 ? '#FEF3C7' : '#ECFDF5',
                color: awaitingCount > 0 ? '#B45309' : '#047857',
                border: `1px solid ${awaitingCount > 0 ? '#FCD34D' : '#6EE7B7'}`,
              }}>
                {awaitingCount > 0 ? `${awaitingCount} Awaiting Hepatologist Sign-Off` : 'All Cases Signed Off'}
              </span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {[
                { label: 'Total HCC Screened', val: totalScreened, color: '#0F172A' },
                { label: 'Reviewed by Hepatologist', val: reviewedCount, color: '#059669' },
                { label: 'Under Active Treatment', val: underTreatmentCount, color: '#1D4ED8' },
              ].map((row) => {
                const pct = Math.max(4, Math.round((row.val / funnelMax) * 100))
                return (
                  <div key={row.label}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, fontWeight: 600, marginBottom: 5 }}>
                      <span>{row.label}</span>
                      <span>{row.val} ({Math.round((row.val / funnelMax) * 100)}%)</span>
                    </div>
                    <div style={{ height: 12, borderRadius: 999, background: '#E2E8F0', overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, height: '100%', background: row.color, borderRadius: 999 }} />
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Live Risk Stratification Bar */}
            <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid #E2E8F0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: '#0F172A' }}>Live Risk Stratification</span>
                <div style={{ display: 'flex', gap: 12, fontSize: 11.5, fontWeight: 600 }}>
                  <span style={{ color: '#DC2626' }}>High Risk: {highRiskCount}</span>
                  <span style={{ color: '#D97706' }}>Moderate Risk: {modRiskCount}</span>
                  <span style={{ color: '#059669' }}>Low Risk: {lowRiskCount}</span>
                </div>
              </div>
              <div style={{ height: 10, borderRadius: 999, background: '#E2E8F0', overflow: 'hidden', display: 'flex' }}>
                {highRiskCount > 0 && <div style={{ width: `${(highRiskCount / riskTotal) * 100}%`, background: '#DC2626' }} title={`High Risk: ${highRiskCount}`} />}
                {modRiskCount > 0 && <div style={{ width: `${(modRiskCount / riskTotal) * 100}%`, background: '#F59E0B' }} title={`Moderate Risk: ${modRiskCount}`} />}
                {lowRiskCount > 0 && <div style={{ width: `${(lowRiskCount / riskTotal) * 100}%`, background: '#059669' }} title={`Low Risk: ${lowRiskCount}`} />}
              </div>
            </div>
          </section>

          {/* License Registry (2-Column Medical Credentialing Intake + Table) */}
          <section style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: 16, padding: 20 }}>
            <h2 style={{ margin: '0 0 4px', fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 7 }}><UserPlus size={17} /> License &amp; Credential Registry ({credentials.length})</h2>
            <p style={{ margin: '0 0 14px', fontSize: 11.5, color: '#475569' }}>
              Format: <code>KMC-HCC-XXXXX</code> / <code>NMC-XXXXX</code> for Hepatologists · <code>NABL-LAB-XXXX</code> for Labs · Passwords are stored strictly as salted PBKDF2-SHA256 hashes.
            </p>

            {issuedBanner && (
              <div style={{ marginBottom: 14, padding: '12px 14px', borderRadius: 12, background: '#ECFDF5', border: '1px solid #6EE7B7', color: '#065F46', fontSize: 12.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <div style={{ fontWeight: 800, marginBottom: 3 }}>Onboarding Dispatch Confirmed ({(issuedBanner.channels || ['Institutional Email', 'SMS']).join(' & ')}) — {issuedBanner.name}</div>
                  <div style={{ fontFamily: 'ui-monospace, monospace', fontSize: 12 }}>
                    Email: <strong>{issuedBanner.email}</strong> · License: <strong>{issuedBanner.license_id}</strong> · Temp Password: <strong>{issuedBanner.password}</strong>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(`Email: ${issuedBanner.email}\nLicense: ${issuedBanner.license_id}\nPassword: ${issuedBanner.password}`)
                    setCopiedCred(true)
                  }}
                  style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #059669', background: '#FFFFFF', color: '#047857', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}
                >
                  {copiedCred ? 'Copied!' : 'Copy Credentials'}
                </button>
              </div>
            )}

            <form onSubmit={handleAddCredential} style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16, marginBottom: 18, padding: 16, borderRadius: 12, background: '#F8FAFC', border: '1px solid #E2E8F0', boxSizing: 'border-box', overflow: 'hidden' }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 11.5, fontWeight: 600, color: '#334155', minWidth: 0 }}>
                Role Type
                <select
                  value={credRole}
                  onChange={e => {
                    const r = e.target.value
                    setCredRole(r)
                    setCredQual(r === 'lab' ? 'NABL ISO 15189 Accredited' : 'DM Hepatology')
                    setCredDept(r === 'lab' ? 'Diagnostic Radiology & Pathology' : 'Liver Transplant & Oncology')
                  }}
                  style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '9px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12.5, background: '#FFFFFF' }}
                >
                  <option value="doctor">Consultant Hepatologist (MD/DM)</option>
                  <option value="lab">Radiology &amp; Pathology Lab (NABL)</option>
                </select>
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 11.5, fontWeight: 600, color: '#334155', minWidth: 0 }}>
                {credRole === 'lab' ? 'Lab Facility Name' : 'Full Name / Lab Facility'}
                <input value={credName} onChange={e => setCredName(e.target.value)} placeholder={credRole === 'lab' ? 'Apollo Hepatic Diagnostics' : 'Dr. Kavitha Rao, DM'} style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '9px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12.5, background: '#FFFFFF' }} />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 11.5, fontWeight: 600, color: '#334155', minWidth: 0 }}>
                Medical Council / NABL Registration ID
                <input value={credLicense} onChange={e => setCredLicense(e.target.value)} placeholder={credRole === 'lab' ? 'NABL-LAB-XXXX' : 'KMC-HCC-XXXXX / NMC-XXXXX'} style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '9px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12.5, background: '#FFFFFF', fontFamily: 'ui-monospace, monospace' }} />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 11.5, fontWeight: 600, color: '#334155', minWidth: 0 }}>
                Qualification &amp; Department
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 8, width: '100%', minWidth: 0 }}>
                  <input value={credQual} onChange={e => setCredQual(e.target.value)} placeholder="DM Hepatology" style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '9px 9px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12, background: '#FFFFFF' }} />
                  <input value={credDept} onChange={e => setCredDept(e.target.value)} placeholder="Department" style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '9px 9px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12, background: '#FFFFFF' }} />
                </div>
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 11.5, fontWeight: 600, color: '#334155', minWidth: 0 }}>
                Institutional Email &amp; Mobile Number
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1fr)', gap: 8, width: '100%', minWidth: 0 }}>
                  <input type="email" value={credEmail} onChange={e => setCredEmail(e.target.value)} placeholder="name@hepatocopilot.org" style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '9px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12, background: '#FFFFFF' }} />
                  <input type="tel" value={credPhone} onChange={e => setCredPhone(e.target.value)} placeholder="+91-98450-XXXXX" style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '9px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12, background: '#FFFFFF' }} />
                </div>
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 11.5, fontWeight: 600, color: '#334155', minWidth: 0 }}>
                Provisional Login Password
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', minWidth: 0 }}>
                  <input value={credPassword} onChange={e => setCredPassword(e.target.value)} placeholder="Auto-generate or enter password" style={{ flex: 1, width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '9px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12, background: '#FFFFFF', fontFamily: 'ui-monospace, monospace' }} />
                  <button type="button" onClick={handleGenerateTempPassword} style={{ flexShrink: 0, padding: '9px 12px', borderRadius: 8, border: '1px solid #CBD5E1', background: '#FFFFFF', color: '#0F172A', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                    Generate
                  </button>
                </div>
              </label>

              <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', paddingTop: 2 }}>
                <button type="submit" disabled={savingCred} style={{ padding: '10px 20px', borderRadius: 10, border: 'none', background: '#1D4ED8', color: '#FFFFFF', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>
                  {savingCred ? 'Verifying & Issuing…' : 'Verify License & Issue Credentials'}
                </button>
              </div>
            </form>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                <thead>
                  <tr style={{ textAlign: 'left', borderBottom: '1px solid #CBD5E1', color: '#475569', fontSize: 11.5 }}>
                    <th style={{ padding: '7px 6px' }}>Name</th>
                    <th style={{ padding: '7px 6px' }}>Qualification / Department</th>
                    <th style={{ padding: '7px 6px' }}>License ID</th>
                    <th style={{ padding: '7px 6px' }}>Email</th>
                    <th style={{ padding: '7px 6px' }}>Status</th>
                    <th style={{ padding: '7px 6px', textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {credentials.map(c => {
                    const isVerified = c.status === 'verified'
                    return (
                      <tr key={c.id} style={{ borderBottom: '1px solid #E2E8F0' }}>
                        <td style={{ padding: '8px 6px', fontWeight: 600 }}>{c.name}</td>
                        <td style={{ padding: '8px 6px', color: '#334155', fontSize: 11.5 }}>
                          <div>{c.qualification || (c.role === 'lab' ? 'NABL Accredited' : 'MD/DM Hepatology')}</div>
                          <div style={{ color: '#64748B', fontSize: 11 }}>{c.department || '—'}</div>
                        </td>
                        <td style={{ padding: '8px 6px', fontFamily: 'ui-monospace, monospace' }}>{c.license_id}</td>
                        <td style={{ padding: '8px 6px', color: '#475569' }}>{c.email}</td>
                        <td style={{ padding: '8px 6px' }}>
                          <span style={{
                            padding: '2px 8px',
                            borderRadius: 999,
                            fontSize: 11,
                            fontWeight: 700,
                            background: isVerified ? '#ECFDF5' : '#FEF2F2',
                            color: isVerified ? '#047857' : '#B91C1C',
                            border: `1px solid ${isVerified ? '#6EE7B7' : '#FECACA'}`,
                          }}>
                            {c.status}
                          </span>
                        </td>
                        <td style={{ padding: '8px 6px', textAlign: 'right' }}>
                          <button
                            type="button"
                            onClick={() => handleToggleCredential(c)}
                            style={{
                              padding: '4px 10px',
                              borderRadius: 7,
                              border: `1px solid ${isVerified ? '#FECACA' : '#6EE7B7'}`,
                              background: isVerified ? '#FEF2F2' : '#ECFDF5',
                              color: isVerified ? '#B91C1C' : '#047857',
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            {isVerified ? 'Suspend' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Patient Cohort Table */}
          <section style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: 16, padding: 20, overflowX: 'auto' }}>
            <h2 style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 700 }}>Live HCC Patient Cohort ({patients.length})</h2>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '1px solid #CBD5E1', color: '#475569', fontSize: 11.5 }}>
                  <th style={{ padding: '7px 6px' }}>ID</th>
                  <th style={{ padding: '7px 6px' }}>Name</th>
                  <th style={{ padding: '7px 6px' }}>Serum AFP</th>
                  <th style={{ padding: '7px 6px' }}>Risk Tier</th>
                  <th style={{ padding: '7px 6px' }}>Review</th>
                  <th style={{ padding: '7px 6px' }}>Treatment</th>
                </tr>
              </thead>
              <tbody>
                {patients.map(p => (
                  <tr key={p.id} style={{ borderBottom: '1px solid #E2E8F0' }}>
                    <td style={{ padding: '8px 6px', fontWeight: 700 }}>{p.id}</td>
                    <td style={{ padding: '8px 6px' }}>{p.name}</td>
                    <td style={{ padding: '8px 6px' }}>{p.afp} ng/mL</td>
                    <td style={{ padding: '8px 6px' }}>{p.risk_tier}</td>
                    <td style={{ padding: '8px 6px' }}>{p.review_status}</td>
                    <td style={{ padding: '8px 6px' }}>{p.treatment_status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </main>
      </div>
    </div>
  )
}
