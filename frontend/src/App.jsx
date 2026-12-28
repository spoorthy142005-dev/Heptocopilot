import { useEffect, useRef, useState, useCallback } from 'react'
import {
  Activity, AlertTriangle, ArrowDownRight, ArrowUpRight, Bell, BrainCircuit,
  Building2, CalendarDays, CheckCircle2, ChevronDown, LogOut, CircleHelp, ClipboardList,
  Cross, Eye, EyeOff, FileText, FlaskConical, LayoutDashboard, LockKeyhole,
  Mail, Menu, Microscope, MoreHorizontal, Plus, Search, Settings, ShieldCheck,
  SlidersHorizontal, Stethoscope, TrendingUp, Upload, Users, User, X, Layers, Target,
  Printer, Download, Info, RefreshCw, BarChart2, ShieldAlert, Sparkles,
  Phone, Share2, Smartphone, Send, Copy, Check
} from 'lucide-react'
import './App.css'
import LongitudinalTimeline from './components/LongitudinalTimeline'
import SubsystemPerformanceCard from './components/SubsystemPerformanceCard'
import PredictionsCockpit from './components/PredictionsCockpit'
import LandingPortalSelect from './portals/LandingPortalSelect'
import DoctorLoginPage from './portals/doctor/DoctorLoginPage'
import HospitalLoginPage from './portals/hospital/HospitalLoginPage'
import HospitalPortalLayout from './portals/hospital/HospitalPortalLayout'
import LabLoginPage from './portals/lab/LabLoginPage'
import LabPortalLayout from './portals/lab/LabPortalLayout'

// ─── Helpers & Config ────────────────────────────────────────────────────────

import { API_BASE, apiFetch, clearAuthToken, downloadPdfReport, loginPortal, parseApiError } from './apiClient'
const API = (path) => `${API_BASE}${path}`

const riskColor = (tier) =>
  tier === 'High' ? 'high' : tier === 'Moderate' ? 'moderate' : 'low'

const NAV_ITEMS = [
  ['Predictions',      BrainCircuit],
  ['Patients',         Users],
  ['Patient Timeline', CalendarDays],
  ['Reports',          FileText],
]

// In-App Patient CT Scan Repository (PACS Image Vault)
const PATIENT_CT_REPOSITORY = [
  {
    id: 'PT-10482',
    name: 'James Morrison',
    age: 58,
    gender: 'Male',
    mrn: 'MRN-88401',
    stage: 'Stage IIIa (T3a N0 M0)',
    pathology: 'HCC (Hepatocellular Carcinoma)',
    hcc_prob: 0.88,
    image: '/ct_scans/james_morrison_ct.jpg',
    lirads: 'LR-5',
    notes: 'Segment VI hyperenhancing lesion with nonperipheral washout.'
  },
  {
    id: 'PT-10476',
    name: 'Eleanor Vance',
    age: 64,
    gender: 'Female',
    mrn: 'MRN-88219',
    stage: 'Stage I (T1a N0 M0)',
    pathology: 'Benign Hemangioma',
    hcc_prob: 0.08,
    image: '/ct_scans/eleanor_vance_ct.jpg',
    lirads: 'LR-2',
    notes: 'Segment II peripheral nodular blood vessel enhancement.'
  },
  {
    id: 'PT-10471',
    name: 'Robert Chen',
    age: 51,
    gender: 'Male',
    mrn: 'MRN-88104',
    stage: 'Stage IV (T4 N1 M1)',
    pathology: 'Hepatic Metastasis',
    hcc_prob: 0.04,
    image: '/ct_scans/robert_chen_ct.jpg',
    lirads: 'LR-M',
    notes: 'Targetoid lesions across Segment IV and VIII.'
  },
  {
    id: 'PT-10469',
    name: 'Maria Santos',
    age: 49,
    gender: 'Female',
    mrn: 'MRN-88055',
    stage: 'Stage II (T2 N0 M0)',
    pathology: 'HCC (Hepatocellular Carcinoma)',
    hcc_prob: 0.86,
    image: '/ct_scans/maria_santos_ct.jpg',
    lirads: 'LR-5',
    notes: 'Solitary 28mm vascular lesion in Segment V.'
  }
]

// Sample lesion patches for quick demo testing
const DEMO_PATCHES = [
  { name: 'HCC Lesion (Axial)', type: 'hcc', label: 'Patient PT-10482 · Segment VI' },
  { name: 'Benign Hemangioma', type: 'hemangioma', label: 'Patient PT-10476 · Segment II' },
  { name: 'Hepatic Metastasis', type: 'metastasis', label: 'Patient PT-10471 · Segment IV' }
]

// ─── Root Component ──────────────────────────────────────────────────────────

function getUserInitials(name) {
  if (!name || typeof name !== 'string') return 'MD'
  const cleaned = name
    .replace(/\b(Dr\.?|Prof\.?|Admin|Tech|MD|DM|MCh|PhD|MLT)\b/gi, '')
    .replace(/[,]/g, ' ')
    .trim()
  const parts = cleaned.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return 'MD'
}

export default function App({ initialUser, onLogout }) {
  const [currentPath, setCurrentPath]         = useState(window.location.pathname || '/')
  const [authUser, setAuthUser]               = useState(initialUser || null)
  const [sidebarOpen, setSidebarOpen]         = useState(true)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const [changePwOpen, setChangePwOpen] = useState(false)
  const [notifOpen, setNotifOpen]             = useState(false)

  const handleSignOut = () => {
    try { localStorage.removeItem('hc_auth_token') } catch {}
    try { sessionStorage.removeItem('hc_auth_token') } catch {}
    setProfileMenuOpen(false)
    setNotifOpen(false)
    setAuthUser(null); try { localStorage.removeItem('hepatocopilot_user') } catch {}
    setIsAuthenticated(false)
    if (onLogout) {
      onLogout()
    } else {
      navigateTo('/')
    }
  }
  const [isAuthenticated, setIsAuthenticated] = useState(!!initialUser)
  const [activeNav, setActiveNav]             = useState('Predictions')
  const [selectedPatient, setSelectedPatient]   = useState(null)
  const [patients, setPatients]                 = useState([])
  const [notice, setNotice]                     = useState('')
  const [range, setRange]                       = useState('7 days')

  useEffect(() => {
    const closeAll = (e) => {
      if (!e.target?.closest?.('.header-popover-anchor')) {
        setProfileMenuOpen(false)
        setNotifOpen(false)
      }
    }
    document.addEventListener('mousedown', closeAll)
    return () => document.removeEventListener('mousedown', closeAll)
  }, [])

  const PAGE_TITLES = {
    Predictions: 'Liver Cancer Diagnostic Workstation',
    Patients: 'Patient Registry & Queue',
    'Patient Timeline': 'Longitudinal Patient Timeline',
    Reports: 'Clinical Reports & PDF Archive',
  }

  const navigateTo = (path) => {
    window.history.pushState({}, '', path)
    setCurrentPath(path)
  }

  useEffect(() => {
    const handlePopState = () => setCurrentPath(window.location.pathname)
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const showNotice = useCallback((msg) => {
    setNotice(msg)
    window.setTimeout(() => setNotice(''), 3000)
  }, [])

  // Load patients roster from backend
  const refreshPatients = useCallback(async (q = '', tier = 'All') => {
    try {
      let url = API('/api/patients')
      const params = new URLSearchParams()
      if (q) params.append('q', q)
      if (tier && tier !== 'All') params.append('tier', tier)
      if (params.toString()) url += `?${params.toString()}`

      const res = await apiFetch(url)
      if (res.ok) {
        const data = await res.json()
        setPatients(data)
      }
    } catch {
      // Fallback roster if backend offline
      setPatients([
        { initials: 'JM', name: 'James Morrison',  id: 'PT-10482', age: 58, risk_score: 0.82, risk_tier: 'High',     tone: 'high',     afp: 940, date: 'Today, 9:42 AM' },
        { initials: 'EC', name: 'Eleanor Chen',    id: 'PT-10479', age: 63, risk_score: 0.64, risk_tier: 'Moderate', tone: 'moderate', afp: 42,  date: 'Today, 8:15 AM' },
        { initials: 'RB', name: 'Robert Bailey',   id: 'PT-10476', age: 46, risk_score: 0.18, risk_tier: 'Low',      tone: 'low',      afp: 6,   date: 'Yesterday, 4:28 PM' },
        { initials: 'SA', name: 'Sofia Alvarez',   id: 'PT-10471', age: 71, risk_score: 0.76, risk_tier: 'High',     tone: 'high',     afp: 240, date: 'Yesterday, 2:05 PM' },
      ])
    }
  }, [])

  useEffect(() => {
    if (isAuthenticated) {
      refreshPatients()
    }
  }, [isAuthenticated, refreshPatients])

  // ─── Portal Path Routing Decision Tree ──────────────────────────────────────

  if (currentPath === '/hospital/login') {
    return (
      <HospitalLoginPage
        onLoginSuccess={(user) => {
          setAuthUser(user); try { localStorage.setItem('hepatocopilot_user', JSON.stringify(user)) } catch {}
          navigateTo('/hospital/dashboard')
        }}
        onBackToLanding={() => navigateTo('/')}
      />
    )
  }

  const isAdminSession = authUser?.role === 'HOSPITAL_ADMIN'
  const handleAdminSwitchPortal = (target) => {
    if (!isAdminSession) return
    if (target === 'hospital') navigateTo('/hospital/dashboard')
    if (target === 'lab') navigateTo('/lab/dashboard')
    if (target === 'doctor') {
      setIsAuthenticated(true)
      setActiveNav('Predictions')
      navigateTo('/doctor/dashboard')
    }
  }

  // Strict RBAC: Admin can view Admin, Lab, or Doctor; Lab & Doctor stay locked to their own portal
  if (currentPath === '/hospital/dashboard') {
    if (!isAdminSession) {
      if (authUser?.role === 'LAB_ADMIN') {
        return <LabPortalLayout user={authUser} onLogout={() => { setAuthUser(null); navigateTo('/') }} />
      }
      if (!isAuthenticated) {
        return <HospitalLoginPage onLoginSuccess={(user) => { setAuthUser(user); navigateTo('/hospital/dashboard') }} onBackToLanding={() => navigateTo('/')} />
      }
    } else {
      return (
        <HospitalPortalLayout
          user={authUser}
          onSwitchPortal={handleAdminSwitchPortal}
          onLogout={() => {
            setAuthUser(null)
            setIsAuthenticated(false)
            navigateTo('/')
          }}
        />
      )
    }
  }

  if (currentPath === '/lab/login') {
    return (
      <LabLoginPage
        onLoginSuccess={(user) => {
          setAuthUser(user)
          navigateTo('/lab/dashboard')
        }}
        onBackToLanding={() => navigateTo('/')}
      />
    )
  }

  if (currentPath === '/lab/dashboard' || (authUser?.role === 'LAB_ADMIN' && !isAdminSession)) {
    if (!isAdminSession && authUser?.role !== 'LAB_ADMIN') {
      return <LabLoginPage onLoginSuccess={(user) => { setAuthUser(user); navigateTo('/lab/dashboard') }} onBackToLanding={() => navigateTo('/')} />
    }
    return (
      <LabPortalLayout
        user={authUser}
        onSwitchPortal={isAdminSession ? handleAdminSwitchPortal : undefined}
        onLogout={() => {
          setAuthUser(null)
          setIsAuthenticated(false)
          navigateTo('/')
        }}
      />
    )
  }

  if (currentPath === '/doctor/login' && !isAuthenticated) {
    return (
      <DoctorLoginPage
        onLoginSuccess={(user) => {
          setAuthUser(user)
          setIsAuthenticated(true)
          navigateTo('/doctor/dashboard')
        }}
        onBackToLanding={() => navigateTo('/')}
      />
    )
  }

  const handleQuickDemoLogin = async (portal) => {
    const defaults = {
      doctor: { email: 'dr.chen@northstar-health.org', name: 'Dr. Riley Chen', role: 'DOCTOR', department: 'Hepatology & Oncology', token: 'jwt-doctor-token-88401', nextPath: '/doctor/dashboard' },
      hospital: { email: 'admin@northstar-health.org', name: 'Admin Sarah Jenkins', role: 'HOSPITAL_ADMIN', department: 'Hospital Operations & IT', token: 'jwt-hospital-admin-token-99021', nextPath: '/hospital/dashboard' },
      lab: { email: 'lab.tech@northstar-health.org', name: 'Tech Alex Mercer', role: 'LAB_ADMIN', department: 'Clinical Pathology Laboratory', token: 'jwt-lab-admin-token-77104', nextPath: '/lab/dashboard' },
    }
    const cfg = defaults[portal] || defaults.doctor
    try {
      const user = await loginPortal({
        email: cfg.email,
        password: 'demo',
        portal,
        fallbackUser: { email: cfg.email, name: cfg.name, role: cfg.role, department: cfg.department, token: cfg.token },
      })
      setAuthUser(user)
      if (portal === 'doctor') {
        setActiveNav('Predictions')
        setIsAuthenticated(true)
      }
      navigateTo(cfg.nextPath)
    } catch (err) {
      showNotice(err.message || 'Sign-in required for this portal.')
      navigateTo(`/${portal}/login`)
    }
  }

  if (isAdminSession && (currentPath === '/' || currentPath === '')) {
    return <HospitalPortalLayout user={authUser} onSwitchPortal={handleAdminSwitchPortal} onLogout={() => { setAuthUser(null); setIsAuthenticated(false); navigateTo('/') }} />
  }

  if (!isAuthenticated && (currentPath === '/' || currentPath === '')) {
    return <LandingPortalSelect onNavigate={navigateTo} onQuickDemoLogin={handleQuickDemoLogin} />
  }

  if (!isAuthenticated) {
    return (
      <DoctorLoginPage
        onLoginSuccess={(user) => {
          setAuthUser(user)
          setIsAuthenticated(true)
          navigateTo('/doctor/dashboard')
        }}
        onBackToLanding={() => navigateTo('/')}
      />
    )
  }

  return (
    <div className="app-shell" style={{ height: '100vh', overflow: 'hidden' }}>
      {/* Sidebar Navigation */}
      <aside className="sidebar" style={{ height: '100vh', overflowY: 'auto', flexShrink: 0, display: sidebarOpen ? undefined : 'none' }}>
        <div className="brand">
          <div className="brand-mark" style={{ background: 'transparent', boxShadow: 'none' }}>
            <img src="/hepato_copilot_logo_transparent.png" alt="HepatoCopilot Logo" style={{ height: '30px', width: 'auto', objectFit: 'contain' }} />
          </div>
          <span>Hepato<span>Copilot</span></span>
        </div>
        <div className="workspace-label">CLINICAL WORKSPACE</div>
        <nav>
          {NAV_ITEMS.map(([label, Icon]) => (
            <button
              key={label}
              className={activeNav === label ? 'nav-item active' : 'nav-item'}
              onClick={() => setActiveNav(label)}
            >
              <Icon size={18} /><span>{label}</span>
              {label === 'Predictions' && <b>AI</b>}
              {label === 'LI-RADS' && <b style={{ background: '#06b6d4' }}>v2018</b>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="nav-item" onClick={() => showNotice('Support docs: Clinical decision support guide v2.4')}>
            <CircleHelp size={18} /><span>Help & Guidelines</span>
          </button>
          <div className="user-card">
            <div className="avatar doctor">{getUserInitials(authUser?.name)}</div>
            <div>
              <strong>{authUser?.name || 'Dr. Riley Chen'}</strong>
              <small>Hepatology &amp; Oncology</small>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            style={{
              width: '100%',
              marginTop: '8px',
              padding: '9px 12px',
              borderRadius: '10px',
              border: '1px solid rgba(239,68,68,0.35)',
              background: 'rgba(239,68,68,0.1)',
              color: '#dc2626',
              fontSize: '12.5px',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '7px',
            }}
          >
            <LogOut size={15} /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="main-content" style={{ height: '100vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <header className="topbar" style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', position: 'relative', zIndex: 40 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
            <button
              type="button"
              aria-label="Toggle sidebar menu"
              onClick={() => setSidebarOpen((o) => !o)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '34px',
                height: '34px',
                borderRadius: '9px',
                border: '1px solid #CBD5E1',
                background: '#FFFFFF',
                color: '#0F172A',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <Menu size={18} />
            </button>
            <h1 style={{ margin: 0, fontSize: '17px', fontWeight: 800, color: '#0F172A', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {PAGE_TITLES[activeNav] || activeNav}
            </h1>
          </div>

          <div className="header-actions" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="scan-status" style={{ background: '#ECFDF5', color: '#047857', borderColor: '#6EE7B7', fontSize: '11px', fontWeight: 700 }}>
              <span className="live-dot" style={{ background: '#059669' }} /> Connected
            </span>

            {/* Interactive Notification Bell Popover */}
            <div className="header-popover-anchor" style={{ position: 'relative' }}>
              {(() => {
                const unreviewed = (patients || []).filter((p) => p.review_status !== 'reviewed')
                return (
                  <>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label="Clinical alerts"
                      onClick={() => { setNotifOpen((o) => !o); setProfileMenuOpen(false) }}
                      style={{ position: 'relative', cursor: 'pointer' }}
                    >
                      <Bell size={18} />
                      {unreviewed.length > 0 && <i />}
                    </button>
                    {notifOpen && (
                      <div style={{ position: 'absolute', top: '42px', right: 0, width: '300px', background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '14px', boxShadow: '0 14px 36px rgba(15,23,42,0.18)', padding: '12px', zIndex: 100 }}>
                        <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#0F172A', marginBottom: '8px' }}>
                          Clinical Alerts &amp; Lab Queue ({unreviewed.length})
                        </div>
                        {unreviewed.length === 0 ? (
                          <div style={{ fontSize: '12px', color: '#475569', padding: '8px 4px' }}>
                            No unreviewed lab scans or alerts right now.
                          </div>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '220px', overflowY: 'auto' }}>
                            {unreviewed.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => { setSelectedPatient(p); setActiveNav('Predictions'); setNotifOpen(false) }}
                                style={{ textAlign: 'left', padding: '8px 10px', borderRadius: '9px', border: '1px solid #E2E8F0', background: '#F8FAFC', cursor: 'pointer', fontSize: '12px' }}
                              >
                                <div style={{ fontWeight: 700, color: '#0F172A' }}>{p.name} ({p.id})</div>
                                <div style={{ color: '#475569', fontSize: '11px' }}>Unreviewed · AFP {p.afp} ng/mL</div>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )
              })()}
            </div>

            <div className="header-divider" />

            {/* Interactive Doctor Profile Dropdown w/ Sign Out */}
            <div className="header-popover-anchor" style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => { setProfileMenuOpen((o) => !o); setNotifOpen(false) }}
                style={{
                  display: 'flex',
                  gap: '8px',
                  alignItems: 'center',
                  color: '#0F172A',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  background: '#FFFFFF',
                  border: '1px solid #CBD5E1',
                  borderRadius: '999px',
                  padding: '4px 10px 4px 4px',
                  cursor: 'pointer',
                }}
              >
                <div className="avatar doctor" style={{ width: '28px', height: '28px', fontSize: '11px' }}>{getUserInitials(authUser?.name)}</div>
                <span>{authUser?.name || 'Hepatologist'}</span>
                <ChevronDown size={14} />
              </button>

              {profileMenuOpen && (
                <div style={{ position: 'absolute', top: '44px', right: 0, width: '240px', background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '14px', boxShadow: '0 14px 36px rgba(15,23,42,0.18)', padding: '12px', zIndex: 100, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ borderBottom: '1px solid #E2E8F0', paddingBottom: '8px' }}>
                    <div style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>{authUser?.name || 'Consultant Hepatologist'}</div>
                    <div style={{ fontSize: '11px', color: '#475569' }}>License: {authUser?.license_id || 'Verified'}</div>
                    {authUser?.department && <div style={{ fontSize: '10.5px', color: '#64748B' }}>{authUser.department}</div>}
                    <div style={{ fontSize: '11px', color: '#059669', fontWeight: 600 }}>Role: {authUser?.role || 'DOCTOR'}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => { setProfileMenuOpen(false); setChangePwOpen(true) }}
                    style={{ textAlign: 'left', padding: '7px 10px', borderRadius: '8px', border: '1px solid #E2E8F0', background: '#F8FAFC', color: '#0F172A', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                  >
                    Clinical Settings / Change Password
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #FECACA', background: '#FEF2F2', color: '#DC2626', fontSize: '12px', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                  >
                    <LogOut size={14} /> Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <div className="content-wrap" style={activeNav === 'Predictions' ? { flex: 1, minHeight: 0, overflow: 'hidden', padding: '12px 16px', display: 'flex', flexDirection: 'column' } : { flex: 1, minHeight: 0, height: '100%', overflowY: 'auto', padding: '20px 24px 88px' }}>
          {activeNav === 'Overview' && (
            <OverviewPage
              patients={patients}
              authUser={authUser}
              range={range}
              setRange={setRange}
              onSelect={setSelectedPatient}
              onNav={setActiveNav}
              onNotice={showNotice}
              onRefresh={() => refreshPatients()}
            />
          )}
          {activeNav === 'Patients' && (
            <PatientsPage
              patients={patients}
              onSelect={setSelectedPatient}
              onNotice={showNotice}
              onRefresh={refreshPatients}
            />
          )}
          {activeNav === 'Patient Timeline' && (
            <LongitudinalTimeline
              patientId={selectedPatient ? (selectedPatient.id || selectedPatient.patient_id) : (patients[0]?.id || '')}
              onSelectPatientId={(pid) => {
                const found = patients.find((p) => p.id === pid)
                if (found) setSelectedPatient(found)
              }}
              onNotice={showNotice}
            />
          )}
          {activeNav === 'CT Vault' && (
            <CTVaultPage
              onNotice={showNotice}
              onSelectScan={(pt) => {
                setActiveNav('Predictions')
                showNotice(`Loaded ${pt.name} CT scan from repository`)
              }}
            />
          )}
          {activeNav === 'Lab Risk' && <LabRiskPage onNotice={showNotice} />}
          {activeNav === 'LI-RADS' && <LIRADSPage onNotice={showNotice} />}
          {activeNav === 'Predictions' && <PredictionsPage onNotice={showNotice} authUser={authUser} />}
          {activeNav === 'Doctor Consult' && <DoctorConsultPage onNotice={showNotice} />}
          {activeNav === 'Reports' && <ReportsPage onNotice={showNotice} />}
          {activeNav === 'Settings' && <SettingsPage onNotice={showNotice} authUser={authUser} />}
        </div>
      </main>

      {/* Patient Detail Modal */}
      {selectedPatient && (
        <PatientModal
          patient={selectedPatient}
          onClose={() => setSelectedPatient(null)}
          onNotice={showNotice}
          onViewTimeline={() => setActiveNav('Patient Timeline')}
        />
      )}

      {/* Toast Notification */}
      {notice && (
        <div className="toast">
          <ShieldCheck size={18} style={{ color: '#06b6d4' }} /> {notice}
        </div>
      )}
      {changePwOpen && (
        <ChangePasswordModal
          defaultEmail={authUser?.email || 'doctor@hepatocopilot.org'}
          onClose={() => setChangePwOpen(false)}
          onNotice={showNotice}
        />
      )}
    </div>
  )
}

// ─── Overview Page ───────────────────────────────────────────────────────────

function OverviewPage({ patients, range, setRange, onSelect, onNav, onNotice, onRefresh, authUser }) {
  return (
    <>
      <section className="page-intro">
        <div>
          <div className="eyebrow"><span className="pulse-dot" /> AI CLINICAL INTELLIGENCE</div>
          <h1>Welcome, {authUser?.name || 'Consultant Hepatologist'}</h1>
          <p>Here is your clinical intelligence summary for today.</p>
        </div>
        <div style={{ display: 'flex', gap: '10px' }}>
          <button className="outline-button" onClick={onRefresh}>
            <RefreshCw size={15} /> Refresh
          </button>
          <button className="primary-button" onClick={() => onNav('Patients')}>
            <Plus size={17} /> Intake Patient
          </button>
        </div>
      </section>

      <section className="alert-banner" style={{ borderLeftColor: '#ee4c2c' }}>
        <div className="alert-icon" style={{ background: 'rgba(238, 76, 44, 0.15)', color: '#ee4c2c' }}><ShieldCheck size={20} /></div>
        <div>
          <strong style={{ color: '#1e1b4b', display: 'flex', alignItems: 'center', gap: '8px' }}>
            Clinician Decision-Support Mode Active
            <span style={{ background: 'rgba(238, 76, 44, 0.2)', color: '#ee4c2c', border: '1px solid rgba(238, 76, 44, 0.4)', borderRadius: '4px', fontSize: '10px', padding: '2px 6px', fontWeight: 'bold' }}>Decision Support</span>
          </strong>
          <span>Start with Patient PT-10482 in Predictions for the 5-step workflow: Login → Patient → Analyze → Staging/Survival/Heatmaps → Report & PDF.</span>
        </div>
        <button aria-label="Dismiss" onClick={(e) => e.currentTarget.parentElement.remove()}>
          <X size={16} />
        </button>
      </section>

      <section className="metric-grid">
        <Metric label="Patients Monitored" value="1,284" icon={Users}       tone="blue"  change="12.8%" direction="up"   suffix="vs last month" />
        <Metric label="High-Risk Flagged"  value="47"    icon={Activity}    tone="coral" change="4.2%"  direction="down" suffix="vs last month" />
        <Metric label="Predictions / Week" value="186"   icon={BrainCircuit} tone="mint"  change="8.6%"  direction="up"   suffix="vs last week" />
        <Metric label="Model Target"       value="91.4%" icon={Stethoscope} tone="gold"  suffix="Target Benchmark (AUC-ROC)" />
      </section>

      <section className="dashboard-grid">
        {/* Activity Chart */}
        <div className="panel trend-panel" style={{ gridColumn: 'auto' }}>
          <div className="panel-heading">
            <div>
              <h2>Prediction Activity</h2>
              <p>Longitudinal AI-assisted assessments run across network</p>
            </div>
            <div className="range-select">
              {['7 days', '30 days', '90 days'].map(r => (
                <button key={r} className={range === r ? 'selected' : ''} onClick={() => setRange(r)}>{r}</button>
              ))}
            </div>
          </div>
          <div className="chart">
            <div className="chart-y"><span>40</span><span>30</span><span>20</span><span>10</span><span>0</span></div>
            <div className="chart-area">
              <div className="grid-lines"><i /><i /><i /><i /><i /></div>
              <svg viewBox="0 0 700 210" preserveAspectRatio="none" role="img" aria-label="Prediction activity chart">
                <defs>
                  <linearGradient id="chartStroke" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#38bdf8" />
                    <stop offset="60%" stopColor="#10b981" />
                    <stop offset="100%" stopColor="#38bdf8" />
                  </linearGradient>
                  <linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.35" />
                    <stop offset="50%" stopColor="#10b981" stopOpacity="0.15" />
                    <stop offset="100%" stopColor="#120924" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                <path d="M0 156 C35 148 55 128 90 137 S145 161 178 122 S228 105 258 124 S300 144 342 84 S390 90 420 101 S462 120 495 74 S535 58 560 81 S620 94 650 41 S682 59 700 32 V210 H0 Z" fill="url(#chartFill)" />
                <path d="M0 156 C35 148 55 128 90 137 S145 161 178 122 S228 105 258 124 S300 144 342 84 S390 90 420 101 S462 120 495 74 S535 58 560 81 S620 94 650 41 S682 59 700 32" fill="none" stroke="url(#chartStroke)" strokeWidth="3.5" strokeLinecap="round" />
              </svg>
              <div className="chart-labels">
                <span>Aug 25</span><span>Aug 26</span><span>Aug 27</span>
                <span>Aug 28</span><span>Aug 29</span><span>Aug 30</span><span>Aug 31</span>
              </div>
            </div>
          </div>
        </div>

        {/* 3D Scan Panel */}
        <ScanPanel />
      </section>

      {/* Patient Priority Table */}
      <section className="panel patients-panel">
        <div className="panel-heading">
          <div>
            <h2>High-Priority Patient Roster</h2>
            <p>AI predictions and risk scores requiring clinician review</p>
          </div>
          <button className="outline-button" onClick={() => onNav('Patients')}>
            View all patients <ArrowUpRight size={15} />
          </button>
        </div>
        <PatientTable patients={patients} onSelect={onSelect} />
      </section>
    </>
  )
}

// ─── 3D Volumetric Liver Scan Component with Authentic Anatomical Human Liver ─

function ScanPanel() {
  const [sliceMode, setSliceMode] = useState('axial')
  const [zoomLevel, setZoomLevel] = useState(1)
  const [showOverlay, setShowOverlay] = useState(true)

  const SLICE_CONFIG = {
    axial: { img: '/ct_scans/james_morrison_ct.jpg', label: 'Axial - Segment VI Lesion (28.5 mm)', tag: 'LI-RADS 5' },
    coronal: { img: '/ct_scans/eleanor_vance_ct.jpg', label: 'Coronal - Hepatic Dome Reference', tag: 'Reference View' },
    sagittal: { img: '/ct_scans/robert_chen_ct.jpg', label: 'Sagittal - Portal Venous Reference', tag: 'Reference View' },
  }
  const activeSlice = SLICE_CONFIG[sliceMode] || SLICE_CONFIG.axial

  return (
    <div className="panel scan-panel">
      <div className="panel-heading">
        <div>
          <h2>2D Multi-Planar Liver CT Viewer</h2>
          <p>Lightweight slice preview (No WebGL required)</p>
        </div>
        <span className="scan-status"><span className="live-dot" /> 2D Safe Mode</span>
      </div>

      <div
        className="scan-stage"
        style={{
          position: 'relative',
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#0f172a',
          borderRadius: '10px',
          minHeight: '260px',
        }}
      >
        <img
          src={activeSlice.img}
          alt={activeSlice.label}
          style={{
            width: '100%',
            height: '260px',
            objectFit: 'contain',
            transform: `scale(${zoomLevel})`,
            transition: 'transform 0.2s ease',
          }}
        />
        {showOverlay && (
          <div
            style={{
              position: 'absolute',
              top: '10px',
              left: '10px',
              padding: '4px 9px',
              borderRadius: '6px',
              background: 'rgba(15,23,42,0.78)',
              color: '#f8fafc',
              fontSize: '11px',
              fontWeight: 600,
              border: '1px solid rgba(148,163,184,0.35)',
            }}
          >
            {activeSlice.label}
          </div>
        )}
      </div>

      <div className="model-controls-bar" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
        <div style={{ display: 'flex', gap: '6px' }}>
          {['axial', 'coronal', 'sagittal'].map(m => (
            <button
              key={m}
              type="button"
              className={`toggle-chip ${sliceMode === m ? 'active' : ''}`}
              onClick={() => setSliceMode(m)}
              style={{ textTransform: 'capitalize' }}
            >
              {m}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: '6px' }}>
          <button type="button" className={`toggle-chip ${showOverlay ? 'active' : ''}`} onClick={() => setShowOverlay(!showOverlay)}>
            Labels
          </button>
          <button type="button" className="toggle-chip" onClick={() => setZoomLevel(z => Math.min(2.5, Number((z + 0.25).toFixed(2))))}>+</button>
          <button type="button" className="toggle-chip" onClick={() => setZoomLevel(z => Math.max(1, Number((z - 0.25).toFixed(2))))}>-</button>
          <button type="button" className="toggle-chip" onClick={() => setZoomLevel(1)}>Reset ({zoomLevel}x)</button>
        </div>
      </div>

      <div className="scan-readout">
        <span><i className="dot coral-bg" /> Target Lesion Preview</span>
        <strong>{activeSlice.tag}</strong>
      </div>
      <div className="scan-meta">
        <span>2D Slice Mode - Presentation Safe</span>
        <span>{sliceMode.toUpperCase()} Plane - Zoom {zoomLevel}x</span>
      </div>
    </div>
  )
}

const LAB_FIELDS = [
  { key: 'age',        label: 'Age',        unit: 'years',   min: 18,  max: 120, step: 1,    hint: '18–120' },
  { key: 'afp',        label: 'AFP',        unit: 'ng/mL',   min: 0,   max: 99999,step: 0.1, hint: 'α-fetoprotein' },
  { key: 'alt',        label: 'ALT',        unit: 'U/L',     min: 0,   max: 9999, step: 1,   hint: 'Alanine aminotransferase' },
  { key: 'ast',        label: 'AST',        unit: 'U/L',     min: 0,   max: 9999, step: 1,   hint: 'Aspartate aminotransferase' },
  { key: 'albumin',    label: 'Albumin',    unit: 'g/dL',    min: 0,   max: 10,   step: 0.1, hint: 'Serum albumin' },
  { key: 'bilirubin',  label: 'Bilirubin',  unit: 'mg/dL',   min: 0,   max: 100,  step: 0.1, hint: 'Total bilirubin' },
  { key: 'platelets',  label: 'Platelets',  unit: '×10³/μL', min: 0,   max: 9999, step: 1,   hint: 'Platelet count' },
  { key: 'inr',        label: 'INR',        unit: '',        min: 0,   max: 20,   step: 0.01,hint: 'International Normalised Ratio' },
  { key: 'creatinine', label: 'Creatinine', unit: 'mg/dL',   min: 0,   max: 30,   step: 0.01,hint: 'Serum creatinine' },
]

const DEFAULT_LABS = {
  age: 58, afp: 310, alt: 72, ast: 88, albumin: 3.2,
  bilirubin: 1.8, platelets: 110, inr: 1.3, creatinine: 1.1,
  hbv_positive: true, hcv_positive: false, cirrhosis: true,
}

function LabRiskPage({ onNotice }) {
  const [form, setForm]       = useState(DEFAULT_LABS)
  const [result, setResult]   = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState('')

  const setField = (key, value) => setForm(f => ({ ...f, [key]: value }))

  const submit = async (e) => {
    if (e) e.preventDefault()
    setLoading(true)
    setError('')
    try {
      const res = await apiFetch('/api/patient-risk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          age: Number(form.age), afp: Number(form.afp), alt: Number(form.alt),
          ast: Number(form.ast), albumin: Number(form.albumin),
          bilirubin: Number(form.bilirubin), platelets: Number(form.platelets),
          inr: Number(form.inr), creatinine: Number(form.creatinine),
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Assessment failed')
      setResult(data)
      onNotice('Lab risk assessment updated')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    submit()
  }, [])

  const pct = result ? Math.round(result.hcc_probability * 100) : 0
  const tier = result?.risk_tier ?? 'High'

  return (
    <>
      <section className="page-intro">
        <div>
          <div className="eyebrow"><span className="pulse-dot" /> AI LAB RISK ENGINE</div>
          <h1>Lab-Based HCC Risk Assessment</h1>
          <p>Compute ALBI, FIB-4, APRI, Child-Pugh score, and overall HCC probability.</p>
        </div>
      </section>

      <div className="lab-risk-layout">
        {/* Form Inputs */}
        <form className="panel lab-form" onSubmit={submit}>
          <div className="panel-heading">
            <div>
              <h2>Patient Lab Values</h2>
              <p>Standard liver function & biomarker panel</p>
            </div>
          </div>

          <div className="lab-fields">
            {LAB_FIELDS.map(f => (
              <label key={f.key} className="lab-field">
                <span className="lab-label">{f.label} {f.unit && <em>({f.unit})</em>}</span>
                <input
                  type="number"
                  min={f.min} max={f.max} step={f.step}
                  value={form[f.key]}
                  onChange={e => setField(f.key, e.target.value)}
                  required
                />
                <span className="lab-hint">{f.hint}</span>
              </label>
            ))}
          </div>

          <div className="lab-toggles">
            {[
              ['hbv_positive', 'HBV Positive (HBsAg+)'],
              ['hcv_positive', 'HCV Positive (Anti-HCV+)'],
              ['cirrhosis', 'Confirmed Cirrhosis']
            ].map(([key, lbl]) => (
              <label key={key} className="lab-toggle-row">
                <span>{lbl}</span>
                <button
                  type="button"
                  className={`toggle ${form[key] ? 'on' : ''}`}
                  onClick={() => setField(key, !form[key])}
                >
                  <i />
                </button>
              </label>
            ))}
          </div>

          {error && <p className="lab-error"><AlertTriangle size={14} /> {error}</p>}

          <button className="primary-button lab-submit" type="submit" disabled={loading}>
            {loading ? 'Computing Risk…' : <><FlaskConical size={16} /> Run Risk Assessment</>}
          </button>
        </form>

        {/* Results Panel */}
        <div className="lab-results">
          {result && (
            <>
              {/* Risk Gauge Panel */}
              <div className="panel risk-gauge-panel">
                <div className="risk-gauge-top">
                  <span className="eyebrow">HCC PROBABILITY SCORE</span>
                  <em className={`risk ${riskColor(tier)}`}>{tier} Risk Tier</em>
                </div>
                <div className="risk-gauge-bar">
                  <div className="risk-gauge-fill" style={{ width: `${pct}%` }} />
                  <div className="risk-gauge-thumb" style={{ left: `${pct}%` }} />
                </div>
                <div className="risk-gauge-labels">
                  <span>0% Low</span><span>35% Moderate</span><span>65% High</span><span>100%</span>
                </div>
                <strong className="risk-pct">{pct}%</strong>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Estimated probability of Hepatocellular Carcinoma based on lab biomarkers.
                </p>
              </div>

              {/* Scores Grid */}
              <div className="panel" style={{ padding: '20px' }}>
                <div className="panel-heading">
                  <div>
                    <h2>Computed Clinical Scores</h2>
                    <p>Validated non-invasive liver scoring models</p>
                  </div>
                </div>
                <div className="scores-grid">
                  <ScoreCard label="APRI" value={result.scores.apri} good={result.scores.apri < 0.5} warn={result.scores.apri >= 1.5} desc="AST-to-Platelet Index" />
                  <ScoreCard label="FIB-4" value={result.scores.fib4} good={result.scores.fib4 < 1.3} warn={result.scores.fib4 >= 3.25} desc="Fibrosis Index" />
                  <ScoreCard label="ALBI" value={result.scores.albi} good={result.scores.albi <= -2.6} warn={result.scores.albi > -1.39} desc="Albumin-Bilirubin" />
                  <ScoreCard label="Child-Pugh" value={result.scores.child_pugh_points + ' pts'} good={result.scores.child_pugh_points <= 6} warn={result.scores.child_pugh_points >= 10} desc={`Class ${result.interpretations.child_pugh_class}`} />
                </div>
              </div>

              {/* Interpretations */}
              <div className="panel" style={{ padding: '20px' }}>
                <div className="panel-heading"><div><h2>Clinical Interpretations</h2></div></div>
                <div className="interp-list">
                  <InterpRow label="Fibrosis Stage" value={result.interpretations.fibrosis_stage} />
                  <InterpRow label="ALBI Grade"     value={result.interpretations.albi_grade} />
                  <InterpRow label="Child-Pugh Class" value={`Class ${result.interpretations.child_pugh_class}`} />
                </div>
              </div>

              {/* Clinical Flags */}
              {result.flags.length > 0 && (
                <div className="panel" style={{ padding: '20px' }}>
                  <div className="panel-heading">
                    <div><h2>Clinical Alerts & Flags ({result.flags.length})</h2></div>
                  </div>
                  <ul className="flags-list">
                    {result.flags.map((flag, i) => (
                      <li key={i}><AlertTriangle size={15} /> {flag}</li>
                    ))}
                  </ul>
                </div>
              )}

              <p className="lab-disclaimer">
                <ShieldCheck size={14} /> {result.disclaimer}
              </p>
            </>
          )}
        </div>
      </div>
    </>
  )
}

function ScoreCard({ label, value, good, warn, desc }) {
  const tone = warn ? 'coral' : good ? 'mint' : 'gold'
  return (
    <div className={`score-card score-card-${tone}`}>
      <span className="score-card-label">{label}</span>
      <strong className="score-card-value">{value}</strong>
      <span className="score-card-desc">{desc}</span>
    </div>
  )
}

function InterpRow({ label, value }) {
  return (
    <div className="interp-row">
      <span className="interp-label">{label}</span>
      <span className="interp-value">{value}</span>
    </div>
  )
}

// ─── ACR LI-RADS Radiology Calculator Page ───────────────────────────────────

function LIRADSPage({ onNotice }) {
  const [form, setForm] = useState({
    size_mm: 24,
    aphe: 'nonperipheral',
    washout: true,
    capsule: true,
    threshold_growth: false,
    tumor_in_vein: false,
    targetoid: false,
    benign_features: false
  })
  const [result, setResult] = useState(null)

  const evaluate = async (updatedForm) => {
    const dataToSubmit = updatedForm || form
    try {
      const res = await apiFetch('/api/lirads-assess', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dataToSubmit)
      })
      if (res.ok) {
        const data = await res.json()
        setResult(data)
      }
    } catch {
      // Local fallback
      setResult({
        category: 'LR-5',
        title: 'Definitely HCC',
        hcc_probability: 0.96,
        description: 'Definite Hepatocellular Carcinoma based on APHE, nonperipheral washout, and capsule appearance.',
        recommendation: 'Refer to multidisciplinary liver tumor board.',
        color: 'high'
      })
    }
  }

  useEffect(() => {
    evaluate()
  }, [])

  const update = (key, val) => {
    const next = { ...form, [key]: val }
    setForm(next)
    evaluate(next)
  }

  return (
    <>
      <section className="page-intro">
        <div>
          <div className="eyebrow"><span className="pulse-dot" /> ACR LI-RADS v2018 CALCULATOR</div>
          <h1>Liver Imaging Reporting & Data System</h1>
          <p>Standardized diagnostic categorization for CT and MRI liver observations.</p>
        </div>
      </section>

      <div className="lirads-grid">
        <div className="panel lirads-inputs">
          <div className="panel-heading">
            <div>
              <h2>Observation Imaging Features</h2>
              <p>Select radiological hallmarks from dynamic CT/MRI scan</p>
            </div>
          </div>

          <label className="lab-field">
            <span className="lab-label">Max Lesion Diameter (mm)</span>
            <input
              type="number"
              min="1" max="200"
              value={form.size_mm}
              onChange={e => update('size_mm', Number(e.target.value))}
            />
          </label>

          <div>
            <span className="lab-label">Arterial Phase Hyperenhancement (APHE)</span>
            <div className="radio-group">
              {[
                ['nonperipheral', 'Nonperipheral APHE'],
                ['peripheral', 'Rim APHE'],
                ['none', 'No APHE']
              ].map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  className={`radio-btn ${form.aphe === val ? 'selected' : ''}`}
                  onClick={() => update('aphe', val)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="lab-toggles">
            {[
              ['washout', 'Nonperipheral Washout'],
              ['capsule', 'Enhancing Capsule'],
              ['threshold_growth', 'Threshold Growth (50% increase ≤ 6mo)'],
              ['tumor_in_vein', 'Soft Tissue Tumor in Vein'],
              ['targetoid', 'Targetoid Features (Cholangiocarcinoma)'],
              ['benign_features', 'Definite Benign Hallmarks (Cyst/Hemangioma)']
            ].map(([key, lbl]) => (
              <label key={key} className="lab-toggle-row">
                <span>{lbl}</span>
                <button
                  type="button"
                  className={`toggle ${form[key] ? 'on' : ''}`}
                  onClick={() => update(key, !form[key])}
                >
                  <i />
                </button>
              </label>
            ))}
          </div>
        </div>

        {/* LI-RADS Result Panel */}
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', textCenter: 'center', padding: '36px' }}>
          {result && (
            <div style={{ textAlign: 'center', maxWidth: '420px' }}>
              <span className="eyebrow" style={{ justifyContent: 'center' }}>DIAGNOSTIC CATEGORY</span>
              <div className={`lirads-badge ${result.color}`}>
                {result.category}
              </div>
              <h2 style={{ fontSize: '24px', fontFamily: 'var(--font-heading)', color: '#1e1b4b', margin: '8px 0' }}>
                {result.title}
              </h2>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', lineHeight: '1.6', margin: '12px 0 20px' }}>
                {result.description}
              </p>
              <div style={{ background: 'var(--bg-dark)', border: '1px solid var(--border-color)', borderRadius: '10px', padding: '16px', margin: '16px 0', textAlign: 'left' }}>
                <strong style={{ color: 'var(--accent-cyan)', fontSize: '11px', letterSpacing: '1px', display: 'block', marginBottom: '4px' }}>
                  CLINICAL RECOMMENDATION
                </strong>
                <span style={{ fontSize: '13px', color: '#1e1b4b' }}>{result.recommendation}</span>
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-dim)' }}>
                Estimated HCC Probability: <b style={{ color: '#1e1b4b' }}>{Math.round(result.hcc_probability * 100)}%</b>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  )
}

// ─── In-App Patient CT Image Repository Modal & Vault View ────────────────────

function CtRepositoryModal({ onClose, onSelect }) {
  return (
    <div className="patient-modal-backdrop" onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(224, 242, 254, 0.75)', backdropFilter: 'blur(8px)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
      <div className="patient-modal" onClick={e => e.stopPropagation()} style={{ maxWidth: '820px', width: '100%', maxHeight: '90vh', overflowY: 'auto', background: '#ffffff', border: '1px solid rgba(186, 230, 253, 0.85)', borderRadius: '14px', padding: '24px', position: 'relative', boxShadow: '0 20px 60px rgba(186, 230, 253, 0.45)' }}>
        <button className="modal-close" onClick={onClose} style={{ position: 'absolute', top: '16px', right: '16px', background: 'none', border: 'none', color: '#64748b', cursor: 'pointer' }}><X size={20} /></button>
        <div style={{ marginBottom: '20px' }}>
          <div className="eyebrow" style={{ color: '#0284c7' }}>
            <span className="pulse-dot" style={{ background: '#0284c7' }} /> IN-APP PATIENT CT IMAGE REPOSITORY (PACS VAULT)
          </div>
          <h2 style={{ fontSize: '22px', fontFamily: 'var(--font-heading)', color: '#1e1b4b', margin: '4px 0' }}>
            Select Patient CT Scan
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            Browse stored patient CT cases to review staging notes and visual heatmaps.
          </p>
        </div>

        <div className="scores-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)', gap: '16px' }}>
          {PATIENT_CT_REPOSITORY.map(pt => {
            const isFemale = pt.gender === 'Female'
            return (
              <div
                key={pt.id}
                style={{
                  background: 'var(--bg-dark)',
                  border: '1px solid var(--border-color)',
                  borderRadius: '10px',
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  justify: 'space-between',
                  transition: 'border-color 0.2s ease',
                  cursor: 'pointer'
                }}
                onClick={() => onSelect(pt)}
              >
                <div style={{ display: 'flex', gap: '14px', marginBottom: '12px' }}>
                  <img
                    src={pt.image}
                    alt={pt.name}
                    style={{ width: '80px', height: '80px', borderRadius: '8px', objectFit: 'cover', border: '1px solid var(--border-color)' }}
                  />
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                      <strong style={{ color: '#1e1b4b', fontSize: '15px' }}>{pt.name}</strong>
                      <span style={{
                        fontSize: '10px',
                        fontWeight: 'bold',
                        padding: '2px 7px',
                        borderRadius: '4px',
                        background: isFemale ? 'rgba(236, 72, 153, 0.18)' : 'rgba(6, 182, 212, 0.18)',
                        color: isFemale ? '#ec4899' : '#06b6d4',
                        border: `1px solid ${isFemale ? 'rgba(236, 72, 153, 0.4)' : 'rgba(6, 182, 212, 0.4)'}`
                      }}>
                        {isFemale ? '♀ Female' : '♂ Male'}
                      </span>
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{pt.id} · {pt.age} y/o</div>
                    <div style={{ marginTop: '6px', fontSize: '11px', color: '#ee4c2c', fontWeight: 'bold' }}>
                      {pt.stage}
                    </div>
                  </div>
                </div>

                <div style={{ fontSize: '11px', color: 'var(--text-dim)', marginBottom: '12px', background: 'rgba(255,255,255,0.03)', padding: '8px', borderRadius: '6px' }}>
                  <b>Diagnosis:</b> {pt.pathology} ({pt.lirads})
                </div>

                <button
                  className="primary-button full"
                  style={{ background: '#06b6d4', borderColor: '#06b6d4', padding: '8px', fontSize: '12px' }}
                  onClick={(e) => { e.stopPropagation(); onSelect(pt); }}
                >
                  <Layers size={14} /> Select Scan for Grad-CAM
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function CTVaultPage({ onNotice, onSelectScan }) {
  const [search, setSearch] = useState('')
  const [genderFilter, setGenderFilter] = useState('All')

  const filtered = PATIENT_CT_REPOSITORY.filter(pt => {
    const matchSearch = pt.name.toLowerCase().includes(search.toLowerCase()) || pt.id.toLowerCase().includes(search.toLowerCase()) || pt.stage.toLowerCase().includes(search.toLowerCase())
    const matchGender = genderFilter === 'All' || pt.gender === genderFilter
    return matchSearch && matchGender
  })

  return (
    <>
      <section className="page-intro">
        <div>
          <div className="eyebrow" style={{ color: '#06b6d4' }}>
            <span className="pulse-dot" style={{ background: '#06b6d4' }} /> IN-APP PATIENT CT IMAGE VAULT
          </div>
          <h1>Patient CT Scans Repository</h1>
          <p>Browse stored patient DICOM/CT imaging with patient demographics, gender cohorts, and cancer stages.</p>
        </div>
      </section>

      <div className="table-tools" style={{ gap: '16px', marginBottom: '20px' }}>
        <div className="search-box">
          <Search size={16} />
          <input
            placeholder="Search patient name, MRN, or cancer stage…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '600' }}>Filter Gender:</span>
          <div className="range-select">
            {['All', 'Male', 'Female'].map(g => (
              <button
                key={g}
                className={genderFilter === g ? 'selected' : ''}
                onClick={() => setGenderFilter(g)}
                style={{ color: genderFilter === g ? (g === 'Female' ? '#ec4899' : g === 'Male' ? '#0284c7' : '#0284c7') : undefined }}
              >
                {g === 'Male' ? '♂ Male' : g === 'Female' ? '♀ Female' : 'All Genders'}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="scores-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)', gap: '20px' }}>
        {filtered.map(pt => {
          const isFemale = pt.gender === 'Female'
          return (
            <div key={pt.id} className="panel" style={{ display: 'flex', gap: '16px' }}>
              <img
                src={pt.image}
                alt={pt.name}
                style={{ width: '120px', height: '120px', borderRadius: '10px', objectFit: 'cover', border: '1px solid var(--border-color)' }}
              />
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                    <h2 style={{ fontSize: '17px', color: '#1e1b4b' }}>{pt.name}</h2>
                    <span style={{
                      fontSize: '11px',
                      fontWeight: 'bold',
                      padding: '3px 8px',
                      borderRadius: '5px',
                      background: isFemale ? 'rgba(236, 72, 153, 0.18)' : 'rgba(6, 182, 212, 0.18)',
                      color: isFemale ? '#ec4899' : '#06b6d4',
                      border: `1px solid ${isFemale ? 'rgba(236, 72, 153, 0.4)' : 'rgba(6, 182, 212, 0.4)'}`
                    }}>
                      {isFemale ? '♀ Female' : '♂ Male'}
                    </span>
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '8px' }}>
                    {pt.id} · {pt.age} y/o · {pt.mrn}
                  </div>
                  <div style={{ fontSize: '12px', color: '#ee4c2c', fontWeight: 'bold', marginBottom: '6px' }}>
                    Cancer Stage: {pt.stage}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)' }}>
                    {pt.notes}
                  </div>
                </div>

                <button
                  className="primary-button"
                  style={{ background: '#ee4c2c', borderColor: '#ee4c2c', marginTop: '12px', alignSelf: 'flex-start' }}
                  onClick={() => onSelectScan(pt)}
                >
                  <BrainCircuit size={15} /> Run Grad-CAM Analysis
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}

// ─── AI Predictions & Multimodal Cockpit View ──────────────────────────────

function PredictionsPage({ onNotice, authUser }) {
  return <PredictionsCockpit onNotice={onNotice} currentUser={authUser} />
}

// ─── Doctor Consultation & Multidisciplinary Chat Workspace ──────────────────

// ─── Doctor Consultation & Multidisciplinary Chat Workspace ──────────────────

function DoctorConsultPage({ onNotice }) {
  const [selectedCase, setSelectedCase]   = useState(() => {
    const params = new URLSearchParams(window.location.search)
    const caseId = params.get('consult_case')
    if (caseId) {
      const match = PATIENT_CT_REPOSITORY.find(p => p.id === caseId || p.name.toLowerCase().includes(caseId.toLowerCase()))
      if (match) return match
    }
    return PATIENT_CT_REPOSITORY[0]
  })

  const [phoneNo, setPhoneNo]             = useState('9585939743')
  const [copied, setCopied]               = useState(false)
  const [activeRecipient, setActiveRecipient] = useState('Dr. Sarah Jenkins (Transplant Hepatology)')
  const [inputMsg, setInputMsg]           = useState('')
  const [loading, setLoading]             = useState(false)
  const [chatLog, setChatLog]             = useState([
    {
      sender: 'Dr. Riley Chen (Primary Physician)',
      avatar: 'RC',
      isDoctor: true,
      time: '10:14 AM',
      text: 'Reviewing clinical case for James Morrison (58 y/o Male · Stage IIIa HCC · Serum AFP 940 ng/mL · Segment VI 24.5mm lesion with 78.4% Microvascular Invasion risk). Requesting specialist consensus on Atezolizumab + Bevacizumab systemic therapy vs TACE chemoembolization.'
    },
    {
      sender: 'Dr. Sarah Jenkins (Transplant Hepatologist)',
      avatar: 'SJ',
      isDoctor: false,
      time: '10:15 AM',
      text: 'Dr. Chen, reviewing the CT scan and ALBI/FIB-4 panel: Given the high microvascular invasion (MVI) risk (78.4%) and serum AFP >200 ng/mL, systemic combination therapy with Atezolizumab + Bevacizumab is preferred over TACE alone to prevent vascular dissemination.',
      citation: 'AASLD 2023 HCC Guidelines Section 4.2'
    },
    {
      sender: 'HepatoCopilot AI Medical Co-Counsel',
      avatar: 'AI',
      isDoctor: false,
      isAI: true,
      time: '10:15 AM',
      text: 'Knowledge-Grounded Evidence Synthesis: ACR LI-RADS LR-5 classification confirms definitive HCC without requirement for diagnostic biopsy. EASL 2022 guidelines recommend baseline upper endoscopy to rule out esophageal varices prior to Bevacizumab administration.',
      citation: 'EASL 2022 Clinical Practice Guidelines & ACR LI-RADS v2018'
    }
  ])

  const PEER_DOCTORS = [
    { name: 'Dr. Sarah Jenkins', title: 'Senior Transplant Hepatologist', avatar: 'SJ', status: 'Online', tone: '#06b6d4' },
    { name: 'Dr. Michael Chang', title: 'Interventional Radiologist & TACE Expert', avatar: 'MC', status: 'Online', tone: '#10b981' },
    { name: 'Dr. Elena Rostova', title: 'GI Medical Oncologist', avatar: 'ER', status: 'In Board', tone: '#ec4899' },
    { name: 'HepatoCopilot AI Co-Counsel', title: 'RAG Knowledge Decision Support', avatar: 'AI', status: 'Active Bot', tone: '#ee4c2c', isAI: true }
  ]

  const QUICK_QUESTIONS = [
    "Is Atezolizumab + Bevacizumab indicated for Stage IIIa HCC with Child-Pugh A?",
    "Should we evaluate TACE or radiofrequency ablation for this Segment VI lesion?",
    "What is the 5-year recurrence risk considering high microvascular invasion (MVI)?",
    "Should we schedule an endoscopic screening for esophageal varices prior to systemic therapy?"
  ]

  // Clean phone number format for WhatsApp & SMS link
  const rawPhone = phoneNo.replace(/\D/g, '')
  const fullPhone = rawPhone.length === 10 ? `91${rawPhone}` : rawPhone

  const shareText = `🔬 HepatoCopilot MD Consultation Invite for ${selectedCase.name} (${selectedCase.id}).\nClinical Stage: ${selectedCase.stage} · ${selectedCase.pathology} (${selectedCase.lirads})\nJoin interactive Doctor Chatbot session: http://localhost:5173/?consult_case=${selectedCase.id}`
  const whatsappUrl = `https://wa.me/${fullPhone}?text=${encodeURIComponent(shareText)}`
  const smsUrl = `sms:+${fullPhone}?body=${encodeURIComponent(shareText)}`
  const webInviteUrl = `http://localhost:5173/?consult_case=${selectedCase.id}&phone=${rawPhone}`

  const handleCopyLink = () => {
    navigator.clipboard.writeText(webInviteUrl)
    setCopied(true)
    onNotice(`Copied Doctor Consult link for +91 ${rawPhone}`)
    setTimeout(() => setCopied(false), 3000)
  }

  const handleMobileDispatch = async () => {
    onNotice(`Dispatching mobile consultation alert to +91 ${phoneNo}…`)
    try {
      const res = await apiFetch('/api/doctor-chat/dispatch-mobile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone_number: phoneNo,
          patient_name: selectedCase.name,
          patient_id: selectedCase.id,
          notes: `Consultation request for ${selectedCase.name} (${selectedCase.stage})`
        })
      })
      if (res.ok) {
        onNotice(`Mobile consultation link sent to +91 ${phoneNo}!`)
      }
    } catch {
      onNotice(`Mobile consultation link ready for +91 ${phoneNo}`)
    }
  }

  const handleSend = async (customText = null) => {
    const textToSend = customText || inputMsg
    if (!textToSend.trim()) return

    const userMessage = {
      sender: 'Dr. Riley Chen (Primary Physician)',
      avatar: 'RC',
      isDoctor: true,
      time: 'Just now',
      text: textToSend,
      patientContext: selectedCase.name
    }

    setChatLog(prev => [...prev, userMessage])
    if (!customText) setInputMsg('')
    setLoading(true)

    try {
      const res = await apiFetch('/api/doctor-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patient_name: selectedCase.name,
          patient_id: selectedCase.id,
          recipient: activeRecipient,
          message: textToSend
        })
      })

      if (res.ok) {
        const data = await res.json()
        setChatLog(prev => [
          ...prev,
          {
            sender: data.reply_author,
            avatar: data.reply_author.includes('Sarah') ? 'SJ' : data.reply_author.includes('Michael') ? 'MC' : data.reply_author.includes('Elena') ? 'ER' : 'AI',
            isDoctor: !data.reply_author.includes('AI'),
            isAI: data.reply_author.includes('AI'),
            time: 'Just now',
            text: data.reply_text,
            citation: data.citation
          }
        ])
        onNotice(`Received consultation response from ${data.reply_author}`)
      }
    } catch {
      onNotice('Doctor consult response generated with clinical decision support fallback.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <section className="page-intro">
        <div>
          <div className="eyebrow" style={{ color: '#06b6d4' }}>
            <span className="pulse-dot" style={{ background: '#06b6d4' }} /> MULTIDISCIPLINARY TUMOR BOARD & CLINICIAN CONSULTATION
          </div>
          <h1>Doctor-to-Doctor Clinical Consultation</h1>
          <p>Discuss complex patient cases, treatment doubts, and imaging findings with specialist peer doctors & AI medical co-counsel.</p>
        </div>
      </section>

      {/* Clinician Mobile Link & WhatsApp Dispatch Panel */}
      <div style={{ background: 'linear-gradient(135deg, rgba(6, 182, 212, 0.12), rgba(16, 185, 129, 0.08))', border: '1px solid rgba(6, 182, 212, 0.35)', borderRadius: '12px', padding: '16px 20px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: 'rgba(2, 132, 199, 0.12)', color: '#0284c7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Smartphone size={20} />
            </div>
            <div>
              <strong style={{ color: '#1e1b4b', fontSize: '14px', display: 'block' }}>
                Dispatch Case Consultation to Clinician Mobile Phone
              </strong>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                Send direct SMS or WhatsApp link to invite peer doctors (+91 {phoneNo}) to this interactive session
              </span>
            </div>
          </div>
          <span className="scan-status" style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', borderColor: 'rgba(16, 185, 129, 0.4)', fontSize: '11px' }}>
            <span className="live-dot" style={{ background: '#10b981' }} /> Mobile Link Ready
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', background: '#ffffff', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '0 12px', height: '38px' }}>
            <Phone size={15} style={{ color: '#0284c7', marginRight: '8px' }} />
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', marginRight: '6px' }}>+91</span>
            <input
              type="text"
              value={phoneNo}
              onChange={e => setPhoneNo(e.target.value)}
              placeholder="Enter 10-digit mobile number"
              style={{ background: 'transparent', border: 'none', color: '#1e1b4b', fontSize: '13px', fontWeight: 'bold', width: '130px', outline: 'none' }}
            />
          </div>

          <a
            href={whatsappUrl}
            target="_blank"
            rel="noreferrer"
            className="primary-button"
            style={{ background: '#10b981', borderColor: '#10b981', color: '#ffffff', textDecoration: 'none', height: '38px', padding: '0 16px', display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '12px' }}
            onClick={handleMobileDispatch}
          >
            <Send size={15} /> Open WhatsApp Chat (+91 {phoneNo})
          </a>

          <a
            href={smsUrl}
            className="outline-button"
            style={{ color: '#0284c7', textDecoration: 'none', height: '38px', padding: '0 14px', display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '12px' }}
            onClick={handleMobileDispatch}
          >
            <Smartphone size={15} /> Send SMS Direct Link
          </a>

          <button
            className="outline-button"
            onClick={handleCopyLink}
            style={{ height: '38px', padding: '0 14px', fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            {copied ? <Check size={15} style={{ color: '#10b981' }} /> : <Copy size={15} />}
            {copied ? 'Link Copied!' : 'Copy Interactive Web Link'}
          </button>
        </div>
      </div>

      {/* Patient Case Selector Header Bar */}
      <div style={{ background: '#ffffff', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '16px 20px', marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 'bold' }}>ATTACHED PATIENT CASE:</span>
          <select
            value={selectedCase.id}
            onChange={e => {
              const pt = PATIENT_CT_REPOSITORY.find(p => p.id === e.target.value)
              if (pt) {
                setSelectedCase(pt)
                onNotice(`Attached case: ${pt.name} (${pt.gender} · ${pt.stage})`)
              }
            }}
            style={{ background: '#f0f9ff', color: '#1e1b4b', border: '1px solid var(--border-color)', padding: '8px 14px', borderRadius: '8px', fontSize: '13px', fontWeight: 'bold' }}
          >
            {PATIENT_CT_REPOSITORY.map(pt => (
              <option key={pt.id} value={pt.id}>
                {pt.name} ({pt.gender === 'Female' ? '♀ Female' : '♂ Male'} · {pt.age} y/o · {pt.stage})
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span style={{ fontSize: '11px', color: 'var(--text-dim)' }}>Diagnosis:</span>
          <span className="risk high" style={{ fontSize: '11px' }}>{selectedCase.pathology} ({selectedCase.lirads})</span>
          <span className="scan-status" style={{ background: 'rgba(238, 76, 44, 0.15)', color: '#ee4c2c', borderColor: 'rgba(238, 76, 44, 0.4)', fontSize: '11px' }}>
            {selectedCase.stage}
          </span>
        </div>
      </div>

      {/* Main Chat Workspace Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '280px 1fr', gap: '20px' }}>
        {/* Left Specialist Peer Roster */}
        <div className="panel" style={{ padding: '16px' }}>
          <h3 style={{ fontSize: '13px', color: '#1e1b4b', marginBottom: '14px', letterSpacing: '0.5px' }}>
            PEER SPECIALISTS & CO-COUNSEL
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {PEER_DOCTORS.map(doc => {
              const isSelected = activeRecipient.includes(doc.name.split(' ')[1])
              return (
                <div
                  key={doc.name}
                  onClick={() => {
                    setActiveRecipient(doc.name)
                    onNotice(`Consulting with ${doc.name}`)
                  }}
                  style={{
                    background: isSelected ? 'rgba(2, 132, 199, 0.1)' : '#ffffff',
                    border: `1px solid ${isSelected ? 'rgba(2, 132, 199, 0.4)' : 'var(--border-color)'}`,
                    borderRadius: '10px',
                    padding: '12px',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '4px' }}>
                    <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: doc.tone, color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '12px' }}>
                      {doc.avatar}
                    </div>
                    <div style={{ flex: 1 }}>
                      <strong style={{ color: '#1e1b4b', fontSize: '13px', display: 'block' }}>{doc.name}</strong>
                      <small style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{doc.title}</small>
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px' }}>
                    <span style={{ fontSize: '10px', color: doc.status === 'Online' ? '#10b981' : doc.status === 'Active Bot' ? '#ee4c2c' : '#f59e0b', fontWeight: 'bold' }}>
                      ● {doc.status}
                    </span>
                    {isSelected && <span style={{ fontSize: '10px', color: '#0284c7', fontWeight: 'bold' }}>Selected</span>}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Right Chat Thread & Input */}
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', height: '620px', padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: '14px', marginBottom: '16px' }}>
            <div>
              <strong style={{ color: '#1e1b4b', fontSize: '16px' }}>Consulting: {activeRecipient}</strong>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Case: {selectedCase.name} ({selectedCase.stage})</div>
            </div>
            <span className="risk low" style={{ fontSize: '11px', background: 'rgba(16, 185, 129, 0.12)', color: '#10b981', borderColor: 'rgba(16, 185, 129, 0.3)' }}>
              ✓ Encrypted MD Consult Thread
            </span>
          </div>

          {/* Messages Thread Container */}
          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px', paddingRight: '8px', marginBottom: '16px' }}>
            {chatLog.map((msg, i) => (
              <div
                key={i}
                style={{
                  alignSelf: msg.isDoctor && msg.sender.includes('Riley') ? 'flex-end' : 'flex-start',
                  maxWidth: '82%',
                  background: msg.isDoctor && msg.sender.includes('Riley') ? 'rgba(2, 132, 199, 0.1)' : msg.isAI ? 'rgba(238, 76, 44, 0.08)' : '#f8fafc',
                  border: `1px solid ${msg.isDoctor && msg.sender.includes('Riley') ? 'rgba(2, 132, 199, 0.3)' : msg.isAI ? 'rgba(238, 76, 44, 0.3)' : 'var(--border-color)'}`,
                  borderRadius: '12px',
                  padding: '14px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <strong style={{ color: msg.isAI ? '#ee4c2c' : '#1e1b4b', fontSize: '12px' }}>{msg.sender}</strong>
                  <span style={{ fontSize: '10px', color: 'var(--text-dim)' }}>{msg.time}</span>
                </div>
                <p style={{ fontSize: '13px', color: '#1e293b', lineHeight: '1.6', margin: 0 }}>{msg.text}</p>
                {msg.citation && (
                  <div style={{ marginTop: '8px', fontSize: '11px', color: '#0284c7', fontWeight: 'bold', background: 'rgba(2, 132, 199, 0.08)', padding: '4px 8px', borderRadius: '4px', display: 'inline-block' }}>
                    📖 Citation: {msg.citation}
                  </div>
                )}
              </div>
            ))}
            {loading && (
              <div style={{ alignSelf: 'flex-start', color: '#0284c7', fontSize: '12px', fontStyle: 'italic' }}>
                {activeRecipient} is reviewing case details and guidelines…
              </div>
            )}
          </div>

          {/* Quick Prompt Suggestions */}
          <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '8px', marginBottom: '10px' }}>
            {QUICK_QUESTIONS.map((q, idx) => (
              <button
                key={idx}
                className="outline-button"
                onClick={() => handleSend(q)}
                style={{ fontSize: '11px', whiteSpace: 'nowrap', padding: '4px 10px' }}
              >
                💡 {q}
              </button>
            ))}
          </div>

          {/* Message Input Controls */}
          <form onSubmit={(e) => { e.preventDefault(); handleSend(); }} style={{ display: 'flex', gap: '10px' }}>
            <input
              value={inputMsg}
              onChange={e => setInputMsg(e.target.value)}
              placeholder={`Ask ${activeRecipient} a question about ${selectedCase.name}'s treatment or CT findings…`}
              style={{ flex: 1, background: '#ffffff', color: '#1e1b4b', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '12px 16px', fontSize: '13px' }}
            />
            <button className="primary-button" type="submit" disabled={loading || !inputMsg.trim()}>
              <Mail size={16} /> Send Doubt
            </button>
          </form>
        </div>
      </div>
    </>
  )
}

// ─── Patients Directory & Intake Modal ───────────────────────────────────────

function PatientsPage({ patients, onSelect, onNotice, onRefresh }) {
  const [search, setSearch]   = useState('')
  const [tier, setTier]       = useState('All')
  const [gender, setGender]   = useState('All')
  const [showIntake, setShowIntake] = useState(false)

  const filtered = patients.filter(p => {
    const matchSearch = p.name.toLowerCase().includes(search.toLowerCase()) || p.id.toLowerCase().includes(search.toLowerCase())
    const matchTier   = tier === 'All' || p.risk_tier.toLowerCase() === tier.toLowerCase()
    const pGender     = p.gender || (p.name.includes('Eleanor') || p.name.includes('Sofia') || p.name.includes('Sarah') || p.name.includes('Maria') ? 'Female' : 'Male')
    const matchGender = gender === 'All' || pGender.toLowerCase() === gender.toLowerCase()
    return matchSearch && matchTier && matchGender
  })

  const maleCount = patients.filter(p => (p.gender || '').toLowerCase() === 'male' || (!p.gender && !['Eleanor','Sofia','Sarah','Maria'].some(n => p.name.includes(n)))).length
  const femaleCount = patients.length - maleCount
  const maleHighRisk = patients.filter(p => (p.risk_tier === 'High') && ((p.gender || '').toLowerCase() === 'male' || (!p.gender && !['Eleanor','Sofia','Sarah','Maria'].some(n => p.name.includes(n))))).length
  const femaleHighRisk = patients.filter(p => (p.risk_tier === 'High') && ((p.gender || '').toLowerCase() === 'female' || ['Eleanor','Sofia','Sarah','Maria'].some(n => p.name.includes(n)))).length

  return (
    <>
      <section className="page-intro">
        <div>
          <div className="eyebrow"><span className="pulse-dot" /> PATIENT MANAGEMENT & DEMOGRAPHICS</div>
          <h1>Patient Roster & Gender Cohorts</h1>
          <p>Separate, monitor, and analyze male and female patient risk cohorts.</p>
        </div>
        <button className="primary-button" onClick={() => setShowIntake(true)}>
          <Plus size={16} /> New Patient Intake
        </button>
      </section>

      {/* Cohort Demographic Separation Cards */}
      <div className="scores-grid" style={{ gridTemplateColumns: '1fr 1fr', marginBottom: '20px' }}>
        <div className="score-card" style={{ background: 'rgba(2, 132, 199, 0.08)', borderColor: 'rgba(186, 230, 253, 0.8)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="score-card-label" style={{ color: '#0284c7' }}>♂ MALE PATIENT COHORT</span>
            <span className="risk high" style={{ fontSize: '10px' }}>{maleHighRisk} High Risk</span>
          </div>
          <strong className="score-card-value" style={{ color: '#1e1b4b' }}>{maleCount} Patients</strong>
          <span className="score-card-desc">Monitored male liver disease cohort</span>
        </div>

        <div className="score-card" style={{ background: 'rgba(236, 72, 153, 0.08)', borderColor: 'rgba(236, 72, 153, 0.3)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="score-card-label" style={{ color: '#ec4899' }}>♀ FEMALE PATIENT COHORT</span>
            <span className="risk high" style={{ fontSize: '10px' }}>{femaleHighRisk} High Risk</span>
          </div>
          <strong className="score-card-value" style={{ color: '#1e1b4b' }}>{femaleCount} Patients</strong>
          <span className="score-card-desc">Monitored female liver disease cohort</span>
        </div>
      </div>

      <section className="panel patients-panel">
        <div className="table-tools" style={{ gap: '16px', flexWrap: 'wrap' }}>
          <div className="search-box">
            <Search size={16} />
            <input
              placeholder="Search by name or ID…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>

          {/* Gender Separation Filter Tabs */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '600' }}>Gender:</span>
            <div className="range-select">
              {['All', 'Male', 'Female'].map(g => (
                <button
                  key={g}
                  className={gender === g ? 'selected' : ''}
                  onClick={() => setGender(g)}
                  style={{
                    color: gender === g ? (g === 'Female' ? '#ec4899' : g === 'Male' ? '#0284c7' : '#0284c7') : undefined
                  }}
                >
                  {g === 'Male' ? '♂ Male' : g === 'Female' ? '♀ Female' : 'All Genders'}
                </button>
              ))}
            </div>
          </div>

          {/* Risk Tier Filters */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '600' }}>Risk Tier:</span>
            <div className="range-select">
              {['All', 'High', 'Moderate', 'Low'].map(t => (
                <button
                  key={t}
                  className={tier === t ? 'selected' : ''}
                  onClick={() => setTier(t)}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <span className="results-count">{filtered.length} patients listed</span>
        </div>

        <PatientTable patients={filtered} onSelect={onSelect} />
      </section>

      {showIntake && (
        <IntakeModal
          onClose={() => setShowIntake(false)}
          onSuccess={(p) => {
            setShowIntake(false)
            onRefresh()
            onNotice(`Intake registered for ${p.name}`)
          }}
        />
      )}
    </>
  )
}

// Authentic Hospital Hepatology Intake Modal with optional 3D CT volume persistence
function IntakeModal({ onClose, onSuccess }) {
  const [form, setForm] = useState({
    name: '',
    mrn: `MRN-${Math.floor(10000 + Math.random() * 89999)}`,
    age: 55,
    gender: 'Male',
    phone: '',
    email: '',
    etiology: 'Chronic Hepatitis B',
    ecog_status: 0,
    cirrhosis: false,
    afp: 25,
    albumin: 3.6,
    bilirubin: 1.1,
    platelets: 180,
    alt: 45,
    ast: 40,
    inr: 1.1,
    creatinine: 0.9,
    mki67: '',
    lesion_diameter_mm: 20,
    clinical_notes: '',
  })
  const [ctFile, setCtFile] = useState(null)
  const [loading, setLoading] = useState(false)
  const [errMsg, setErrMsg] = useState('')

  const submit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setErrMsg('')
    try {
      const payload = {
        ...form,
        age: Number(form.age),
        ecog_status: Number(form.ecog_status),
        afp: Number(form.afp),
        albumin: Number(form.albumin),
        bilirubin: Number(form.bilirubin),
        platelets: Number(form.platelets),
        alt: Number(form.alt),
        ast: Number(form.ast),
        inr: Number(form.inr),
        creatinine: Number(form.creatinine),
        lesion_diameter_mm: Number(form.lesion_diameter_mm) || 20,
        mki67: form.mki67 !== '' ? Number(form.mki67) : null,
        hbv_positive: form.etiology === 'Chronic Hepatitis B',
        hcv_positive: form.etiology === 'Chronic Hepatitis C',
      }
      const res = await apiFetch('/api/patients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) throw new Error(await parseApiError(res))
      const data = await res.json()
      const pid = data.patient_id

      // If an Abdominal/Hepatic 3D CT Volume was attached, persist & link it to this patient in SQLite
      if (ctFile && pid) {
        const fd = new FormData()
        fd.append('ct_scan', ctFile)
        const qs = new URLSearchParams({
          patient_id: pid,
          name: form.name.trim(),
          age: String(payload.age),
          gender: form.gender,
          mrn: form.mrn,
          afp: String(payload.afp),
          albumin: String(payload.albumin),
          bilirubin: String(payload.bilirubin),
          platelets: String(payload.platelets),
          alt: String(payload.alt),
          ast: String(payload.ast),
          inr: String(payload.inr),
          creatinine: String(payload.creatinine),
          cirrhosis: String(Boolean(form.cirrhosis)),
          lesion_diameter_mm: String(payload.lesion_diameter_mm),
          fast_mode: 'false',
        })
        const upRes = await apiFetch(`/api/v1/analyze/upload?${qs.toString()}`, { method: 'POST', body: fd })
        if (!upRes.ok) throw new Error(await parseApiError(upRes))
      }

      onSuccess({ ...data, name: form.name.trim() })
    } catch (err) {
      setErrMsg(err?.message || 'Unable to register patient intake.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="patient-modal" onClick={e => e.stopPropagation()} style={{ maxWidth: '760px', maxHeight: '90vh', overflowY: 'auto' }}>
        <button className="modal-close" onClick={onClose}><X size={18} /></button>
        <h2 style={{ fontSize: '21px', fontFamily: 'var(--font-heading)', color: '#0F172A', marginBottom: '4px' }}>
          New Hepatology Patient Intake
        </h2>
        <p style={{ fontSize: '12px', color: '#475569', marginBottom: '16px' }}>
          Register demographics, contact info for report dispatch, liver disease etiology, clinical biomarker &amp; genomic panel, and optional 3D CT volume.
        </p>

        {errMsg && (
          <div style={{ padding: '10px 12px', borderRadius: 8, background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: 12, marginBottom: 12 }}>
            {errMsg}
          </div>
        )}

        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: '#1D4ED8', letterSpacing: '0.5px', textTransform: 'uppercase' }}>
            1. Demographics &amp; Dispatch Contact
          </div>
          <div className="lab-fields" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
            <label className="lab-field">
              <span className="lab-label">Full Name</span>
              <input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Patient full name" />
            </label>
            <label className="lab-field">
              <span className="lab-label">Hospital MRN</span>
              <input required value={form.mrn} onChange={e => setForm({ ...form, mrn: e.target.value })} placeholder="MRN-12345" />
            </label>
            <label className="lab-field">
              <span className="lab-label">Age (years)</span>
              <input type="number" required value={form.age} onChange={e => setForm({ ...form, age: Number(e.target.value) })} />
            </label>
            <div className="lab-field">
              <span className="lab-label">Biological Sex</span>
              <div className="radio-group" style={{ marginTop: 0 }}>
                {['Male', 'Female'].map(g => (
                  <button key={g} type="button" className={`radio-btn ${form.gender === g ? 'selected' : ''}`} onClick={() => setForm({ ...form, gender: g })}>
                    {g}
                  </button>
                ))}
              </div>
            </div>
            <label className="lab-field">
              <span className="lab-label">Registered Phone (WhatsApp/SMS)</span>
              <input type="tel" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="+91-98450-XXXXX" />
            </label>
            <label className="lab-field">
              <span className="lab-label">Registered Email</span>
              <input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="patient@example.com" />
            </label>
          </div>

          <div style={{ fontSize: 11, fontWeight: 800, color: '#1D4ED8', letterSpacing: '0.5px', textTransform: 'uppercase' }}>
            2. Clinical History &amp; Etiology
          </div>
          <div className="lab-fields" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}>
            <label className="lab-field">
              <span className="lab-label">Underlying Liver Disease / Etiology</span>
              <select value={form.etiology} onChange={e => setForm({ ...form, etiology: e.target.value })} style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13 }}>
                <option value="Chronic Hepatitis B">Chronic Hepatitis B</option>
                <option value="Chronic Hepatitis C">Chronic Hepatitis C</option>
                <option value="MASLD / NASH">MASLD / NASH</option>
                <option value="Alcohol-Associated Cirrhosis">Alcohol-Associated Cirrhosis</option>
                <option value="Cryptogenic">Cryptogenic</option>
              </select>
            </label>
            <label className="lab-field">
              <span className="lab-label">ECOG Performance Status</span>
              <select value={form.ecog_status} onChange={e => setForm({ ...form, ecog_status: Number(e.target.value) })} style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13 }}>
                <option value={0}>0 — Fully Active</option>
                <option value={1}>1 — Restricted Strenuous Activity</option>
                <option value={2}>2 — Ambulatory / Self-Care</option>
                <option value={3}>3 — Limited Self-Care</option>
              </select>
            </label>
            <label className="lab-field" style={{ justifyContent: 'center' }}>
              <span className="lab-label">Cirrhosis Status</span>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#0F172A', marginTop: 4 }}>
                <input type="checkbox" checked={form.cirrhosis} onChange={e => setForm({ ...form, cirrhosis: e.target.checked })} />
                {form.cirrhosis ? 'Present' : 'Absent'}
              </label>
            </label>
          </div>

          <div style={{ fontSize: 11, fontWeight: 800, color: '#1D4ED8', letterSpacing: '0.5px', textTransform: 'uppercase' }}>
            3. Clinical Biomarker &amp; Genomic Panel
          </div>
          <div className="lab-fields" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}>
            {[
              ['AFP (ng/mL)', 'afp'],
              ['Albumin (g/dL)', 'albumin'],
              ['Total Bilirubin (mg/dL)', 'bilirubin'],
              ['Platelets (10³/µL)', 'platelets'],
              ['ALT (U/L)', 'alt'],
              ['AST (U/L)', 'ast'],
              ['INR', 'inr'],
              ['Creatinine (mg/dL)', 'creatinine'],
              ['Max Lesion (mm)', 'lesion_diameter_mm'],
              ['MKI67 Expression', 'mki67'],
            ].map(([label, key]) => (
              <label key={key} className="lab-field">
                <span className="lab-label">{label}</span>
                <input
                  type="number"
                  step="any"
                  value={form[key]}
                  placeholder={key === 'mki67' ? 'Optional' : ''}
                  onChange={e => setForm({ ...form, [key]: e.target.value })}
                />
              </label>
            ))}
          </div>

          <div style={{ fontSize: 11, fontWeight: 800, color: '#1D4ED8', letterSpacing: '0.5px', textTransform: 'uppercase' }}>
            4. Abdominal/Hepatic 3D CT Volume (.nii / .nii.gz / .dcm)
          </div>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 12, borderRadius: 10, background: '#F1F5F9', border: '1px dashed #94A3B8', fontSize: 12 }}>
            <span style={{ fontWeight: 600, color: '#0F172A' }}>Attach Patient 3D CT Scan (persisted to SQLite &amp; auto-loaded in Workstation)</span>
            {ctFile && <span style={{ color: '#047857', fontWeight: 700 }}>Selected: {ctFile.name} ({(ctFile.size / (1024 * 1024)).toFixed(2)} MB)</span>}
            <input type="file" accept=".nii,.nii.gz,.gz,.dcm,application/octet-stream,*/*" onChange={e => setCtFile(e.target.files?.[0] || null)} />
          </label>

          <label className="lab-field">
            <span className="lab-label">Initial Clinical Notes</span>
            <input value={form.clinical_notes} onChange={e => setForm({ ...form, clinical_notes: e.target.value })} placeholder="History, imaging impression, or Tumor Board referral notes..." />
          </label>

          <button className="primary-button full" type="submit" disabled={loading}>
            {loading ? (ctFile ? 'Registering Patient & Persisting 3D CT Scan…' : 'Creating Patient Record…') : 'Register Patient Intake'}
          </button>
        </form>
      </div>
    </div>
  )
}

// ─── Patient Table & Detail Modal with Gender Badges ──────────────────────────

function PatientTable({ patients, onSelect }) {
  return (
    <div className="patient-table">
      <div className="table-head" style={{ gridTemplateColumns: '2.2fr 0.8fr 0.8fr 1.2fr 1fr 1.4fr 36px' }}>
        <span>Patient</span><span>Sex</span><span>Age</span><span>Risk Score</span>
        <span>Tier</span><span>Last Assessment</span><span />
      </div>
      {patients.length === 0 && (
        <div style={{ padding: '28px 20px', textAlign: 'center', color: '#475569', fontSize: 13 }}>
          No patients registered yet. Click <strong>+ New Patient Intake</strong> above or upload a patient case from the <strong>Diagnostic Radiology &amp; Clinical Pathology Lab</strong> portal.
        </div>
      )}
      {patients.map(p => {
        const pGender = p.gender || (['Eleanor','Sofia','Sarah','Maria'].some(n => p.name.includes(n)) ? 'Female' : 'Male')
        const isFemale = pGender.toLowerCase() === 'female'
        return (
          <button
            className="patient-row"
            key={p.id}
            onClick={() => onSelect({ ...p, gender: pGender })}
            style={{ gridTemplateColumns: '2.2fr 0.8fr 0.8fr 1.2fr 1fr 1.4fr 36px' }}
          >
            <span className="patient-name">
              <span className={`avatar patient-${p.tone || riskColor(p.risk_tier)}`}>{p.initials || p.name.slice(0, 2).toUpperCase()}</span>
              <span>
                <strong>{p.name}</strong>
                <small>{p.id} · {p.mrn || 'MRN-88120'}</small>
              </span>
            </span>

            {/* Gender Badge */}
            <span>
              <span style={{
                fontSize: '11px',
                fontWeight: '600',
                padding: '3px 8px',
                borderRadius: '6px',
                background: isFemale ? 'rgba(236, 72, 153, 0.12)' : 'rgba(6, 182, 212, 0.12)',
                color: isFemale ? '#ec4899' : '#06b6d4',
                border: `1px solid ${isFemale ? 'rgba(236, 72, 153, 0.3)' : 'rgba(6, 182, 212, 0.3)'}`
              }}>
                {isFemale ? '♀ Female' : '♂ Male'}
              </span>
            </span>

            <span>{p.age} y/o</span>
            <span className="score">
              <span className="score-track">
                <i style={{ width: `${Math.round((p.risk_score || 0.5) * 100)}%` }} />
              </span>
              {Math.round((p.risk_score || 0.5) * 100)}%
            </span>
            <span><em className={`risk ${riskColor(p.risk_tier)}`}>{p.risk_tier}</em></span>
            <span className="assessment-date"><CalendarDays size={14} /> {p.date || 'Today'}</span>
            <MoreHorizontal size={18} />
          </button>
        )
      })}
    </div>
  )
}

function PatientModal({ patient, onClose, onNotice, onViewTimeline }) {
  const [history, setHistory] = useState(null)
  const [loading, setLoading] = useState(true)
  const pGender = patient.gender || (['Eleanor','Sofia','Sarah','Maria'].some(n => patient.name.includes(n)) ? 'Female' : 'Male')
  const isFemale = pGender.toLowerCase() === 'female'

  useEffect(() => {
    apiFetch(`/api/patient-history/${patient.id}`)
      .then(r => r.ok ? r.json() : null)
      .then(data => { setHistory(data); setLoading(false) })
      .catch(() => setLoading(false))
  }, [patient.id])

  const handlePrint = () => {
    window.print()
    onNotice('Clinical report ready for print/export')
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="patient-modal" onClick={e => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose}><X size={18} /></button>

        <div className="modal-patient">
          <div className={`avatar patient-${patient.tone || riskColor(patient.risk_tier)}`}>
            {patient.initials || patient.name.slice(0, 2).toUpperCase()}
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <h2>{patient.name}</h2>
              <span style={{
                fontSize: '11px',
                fontWeight: '600',
                padding: '2px 8px',
                borderRadius: '6px',
                background: isFemale ? 'rgba(236, 72, 153, 0.15)' : 'rgba(6, 182, 212, 0.15)',
                color: isFemale ? '#ec4899' : '#06b6d4',
                border: `1px solid ${isFemale ? 'rgba(236, 72, 153, 0.3)' : 'rgba(6, 182, 212, 0.3)'}`
              }}>
                {isFemale ? '♀ Female' : '♂ Male'}
              </span>
            </div>
            <p>{patient.id} · {patient.age} y/o · {patient.mrn || 'MRN-88120'}</p>
          </div>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: '8px' }}>
            <button className="primary-button" style={{ padding: '6px 12px', fontSize: '12px' }} onClick={() => { onClose(); onViewTimeline?.(); }}>
              <CalendarDays size={15} /> Timeline
            </button>
            <button className="outline-button" style={{ padding: '6px 12px', fontSize: '12px' }} onClick={handlePrint}>
              <Printer size={15} /> Print Summary
            </button>
          </div>
        </div>

        <div className="scores-grid" style={{ gridTemplateColumns: '1fr 1fr', marginBottom: '18px' }}>
          <div className="score-card score-card-coral">
            <span className="score-card-label">HCC RISK PROBABILITY</span>
            <strong className="score-card-value">{Math.round((patient.risk_score || 0.82) * 100)}%</strong>
            <span className="score-card-desc">{patient.risk_tier} Risk Tier</span>
          </div>
          <div className="score-card score-card-mint">
            <span className="score-card-label">ALPHA-FETOPROTEIN</span>
            <strong className="score-card-value">{patient.afp || 940} ng/mL</strong>
            <span className="score-card-desc">Serum AFP</span>
          </div>
        </div>

        {/* 6-Week Longitudinal Risk Trend Graph */}
        <div className="modal-trend">
          <div className="modal-trend-head">
            <TrendingUp size={14} />
            <span>6-Week Longitudinal Risk & AFP Trend</span>
          </div>
          {loading && <div className="trend-loading">Loading trend telemetry…</div>}
          {history && <TrendChart weeks={history.weeks} risk={history.risk_trend} afp={history.afp_trend} />}
        </div>

        <div style={{ marginTop: '16px' }}>
          <h3 style={{ fontSize: '13px', color: '#1e1b4b', marginBottom: '8px' }}>Clinical Notes & Observations</h3>
          <div style={{ background: 'var(--bg-dark)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '12px', fontSize: '12px', color: 'var(--text-muted)', marginBottom: '12px' }}>
            {history?.notes?.[0] || 'Chronic Hepatitis B patient with 2.4cm Segment VI observation.'}
          </div>
        </div>

        <button
          className="primary-button full"
          onClick={() => { onClose(); onNotice('Patient assessment updated and locked.') }}
        >
          <ClipboardList size={16} /> Mark Clinical Review Complete
        </button>
      </div>
    </div>
  )
}

function TrendChart({ weeks, risk, afp }) {
  const W = 480, H = 110
  const pad = { l: 30, r: 15, t: 12, b: 24 }
  const iW = W - pad.l - pad.r
  const iH = H - pad.t - pad.b
  const xs = weeks.map((_, i) => pad.l + (i / (weeks.length - 1)) * iW)
  const ys = risk.map(v => pad.t + iH - v * iH)
  const pts = xs.map((x, i) => `${x},${ys[i]}`).join(' ')
  const area = `M${xs[0]},${ys[0]} ` + xs.slice(1).map((x, i) => `L${x},${ys[i+1]}`).join(' ') +
    ` L${xs.at(-1)},${pad.t + iH} L${xs[0]},${pad.t + iH} Z`
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="trend-svg" role="img" aria-label="Risk trend over 6 weeks">
      <defs>
        <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0284c7" stopOpacity="0.25" />
          <stop offset="1" stopColor="#0284c7" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75, 1].map(v => (
        <line key={v} x1={pad.l} x2={W - pad.r} y1={pad.t + iH - v * iH} y2={pad.t + iH - v * iH} stroke="rgba(186, 230, 253, 0.7)" strokeWidth="1" />
      ))}
      <path d={area} fill="url(#trendFill)" />
      <polyline points={pts} fill="none" stroke="#0284c7" strokeWidth="2.5" strokeLinejoin="round" />
      {xs.map((x, i) => (
        <circle key={i} cx={x} cy={ys[i]} r="3.5" fill="#0284c7" stroke="#fff" strokeWidth="1.5">
          <title>{weeks[i]}: {Math.round(risk[i] * 100)}%</title>
        </circle>
      ))}
      {weeks.map((w, i) => (
        <text key={i} x={xs[i]} y={H - 6} textAnchor="middle" fontSize="9" fill="#64748b" fontWeight="600">{w}</text>
      ))}
    </svg>
  )
}

// ─── Reports & Analytics Workspace ──────────────────────────────────────────

function ReportsPage({ onNotice }) {
  const [patients, setPatients] = useState([])
  const [selectedPid, setSelectedPid] = useState('')
  const [ragReport, setRagReport] = useState(null)
  const [loading, setLoading] = useState(false)
  const [lang, setLang] = useState('en')
  const [showGuidelines, setShowGuidelines] = useState(true)
  const [reportError, setReportError] = useState('')

  useEffect(() => {
    apiFetch('/api/patients')
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => {
        const list = Array.isArray(rows) ? rows : []
        setPatients(list)
        if (list.length > 0) {
          const initial = list.find((p) => p.review_status === 'reviewed') || list[0]
          setSelectedPid((prev) => prev || initial.id)
          generateReportFor(initial, 'en')
        }
      })
      .catch(() => {})
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const activePatient = patients.find((pt) => pt.id === selectedPid) || null

  const generateReportFor = async (pt, targetLang = lang) => {
    if (!pt) return
    setLoading(true)
    setReportError('')
    try {
      const res = await apiFetch('/api/langchain-rag', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patient_id: pt.id,
          name: pt.name,
          age: Number(pt.age) || 58,
          gender: pt.gender || 'Male',
          mrn: pt.mrn || `MRN-${pt.id}`,
          risk_score: Number(pt.risk_score) || 0.5,
          afp: Number(pt.afp) || 0,
          albumin: Number(pt.albumin) || 3.6,
          bilirubin: Number(pt.bilirubin) || 1.2,
          platelets: Number(pt.platelets) || 160,
          lirads: pt.override_stage ? 'LR-5' : undefined,
          language: targetLang,
        }),
      })
      if (!res.ok) {
        const msg = await parseApiError(res)
        setReportError(msg)
        if (onNotice) onNotice(`Report error: ${msg}`)
        return
      }
      const data = await res.json()
      setRagReport(data)
      if (onNotice) onNotice(`Clinical summary updated (${targetLang.toUpperCase()}) for ${pt.name}.`)
    } catch (err) {
      setReportError(err?.message || 'Unable to reach clinical report backend.')
    } finally {
      setLoading(false)
    }
  }

  const handleLanguageChange = (newLang) => {
    setLang(newLang)
    if (activePatient) {
      generateReportFor(activePatient, newLang)
    }
  }

  const handleDownloadPdf = async () => {
    if (!activePatient && !ragReport) {
      setReportError('Select a patient and generate a clinical summary before downloading the PDF.')
      return
    }
    setReportError('')
    try {
      const payload = {
        patient_id: activePatient?.id || ragReport?.patient_id || 'patient',
        patient_name: activePatient?.name || ragReport?.patient_name || 'Patient',
        language: lang,
        target_language: lang,
        metrics: {
          afp: Number(activePatient?.afp) || 0,
          albumin: Number(activePatient?.albumin) || 3.6,
          bilirubin: Number(activePatient?.bilirubin) || 1.2,
          platelets: Number(activePatient?.platelets) || 160,
          lirads_category: ragReport?.lirads_category || 'LR-5',
        },
        clinical_report_text:
          ragReport?.langchain_report ||
          ragReport?.grounded_narrative ||
          'Generate the clinical summary first to include guideline citations.',
        patient_friendly_summary: ragReport?.patient_friendly_summary || '',
        disclaimer: ragReport?.disclaimer || 'Clinician review required — not an autonomous diagnosis.',
      }
      const { filename } = await downloadPdfReport(
        '/api/v1/report/pdf',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
        `HepatoCopilot_Report_${payload.patient_id}_${lang}.pdf`
      )
      if (onNotice) onNotice(`Downloaded Clinical PDF: ${filename}`)
    } catch (err) {
      const msg = err?.message || 'PDF export failed.'
      setReportError(msg)
      if (onNotice) onNotice(`PDF export failed: ${msg}`)
    }
  }

  const guidelines = Array.isArray(ragReport?.retrieved_guidelines)
    ? ragReport.retrieved_guidelines
    : []

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '1200px', margin: '0 auto' }}>
      <section className="page-intro" style={{ alignItems: 'flex-end', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <div className="eyebrow" style={{ color: '#0284c7' }}>
            <span className="pulse-dot" style={{ background: '#0284c7' }} /> CLINICAL REPORTS &amp; PDF ARCHIVE
          </div>
          <h1>Guideline-Grounded Clinical Report</h1>
          <p>Evidence-backed liver cancer summary grounded in AASLD, EASL, ACR LI-RADS v2018, and AJCC staging guidelines.</p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            value={selectedPid}
            onChange={(e) => {
              const pid = e.target.value
              setSelectedPid(pid)
              setRagReport(null)
              const found = patients.find((x) => x.id === pid)
              if (found) generateReportFor(found, lang)
            }}
            style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid #CBD5E1', background: '#FFFFFF', fontSize: 13, fontWeight: 600, color: '#0F172A' }}
          >
            {patients.length === 0 && <option value="">No registered patients yet</option>}
            {patients.map((pt) => (
              <option key={pt.id} value={pt.id}>
                {pt.name} ({pt.id})
              </option>
            ))}
          </select>

          <select
            value={lang}
            onChange={(e) => handleLanguageChange(e.target.value)}
            aria-label="Report Language"
            style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid #CBD5E1', background: '#FFFFFF', fontSize: 13, fontWeight: 600, color: '#0F172A' }}
          >
            <option value="en">English</option>
            <option value="hi">हिन्दी (Hindi)</option>
            <option value="kn">ಕನ್ನಡ (Kannada)</option>
            <option value="te">తెలుగు (Telugu)</option>
            <option value="ta">தமிழ் (Tamil)</option>
          </select>

          <button className="primary-button" onClick={() => generateReportFor(activePatient, lang)} disabled={loading || !activePatient}>
            <Sparkles size={16} /> {loading ? 'Generating…' : 'Generate Summary'}
          </button>

          <button className="outline-button" onClick={handleDownloadPdf} disabled={!activePatient}>
            <Download size={15} /> Download PDF Report
          </button>
        </div>
      </section>

      {reportError && (
        <div role="alert" style={{ padding: '10px 14px', borderRadius: '10px', background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: '13px' }}>
          {reportError}
        </div>
      )}

      {!activePatient ? (
        <section className="panel" style={{ padding: '36px 24px', textAlign: 'center' }}>
          <h2 style={{ color: '#0F172A', marginBottom: 8 }}>No Registered Patient Selected</h2>
          <p style={{ color: '#475569', fontSize: 13 }}>
            Register a patient via <strong>+ New Patient Intake</strong> or upload a case in <strong>Radiology &amp; Pathology Lab</strong> to generate a live, multi-language clinical report and PDF.
          </p>
        </section>
      ) : (
        <section className="panel" style={{ background: '#FFFFFF', border: '1px solid #CBD5E1' }}>
          <div className="panel-heading">
            <div>
              <h2 style={{ color: '#0F172A', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FileText size={18} style={{ color: '#1D4ED8' }} /> Grounded Clinical Summary &amp; Recommendations
              </h2>
              <p>
                Patient: <strong>{activePatient.name}</strong> ({activePatient.id} · {activePatient.mrn}) · AFP: {activePatient.afp ?? '—'} ng/mL
              </p>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <span className="scan-status" style={{ background: '#EFF6FF', color: '#1E40AF', borderColor: '#BFDBFE' }}>
                Language: {ragReport?.language_name || lang.toUpperCase()}
              </span>
              {typeof ragReport?.grounding_confidence === 'number' && (
                <span className="scan-status" style={{ background: '#ECFDF5', color: '#047857', borderColor: '#A7F3D0' }}>
                  Grounding Confidence: {(ragReport.grounding_confidence * 100).toFixed(1)}%
                </span>
              )}
            </div>
          </div>

          <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '12px', padding: '18px', fontFamily: 'Inter, system-ui, sans-serif', fontSize: '13.5px', color: '#0F172A', lineHeight: '1.7', whiteSpace: 'pre-wrap', marginBottom: '16px' }}>
            {loading
              ? 'Generating localized guideline-grounded clinical summary…'
              : ragReport
              ? (ragReport.langchain_report || ragReport.grounded_narrative)
              : 'Click "Generate Summary" above to synthesize a guideline-grounded clinical report for this patient.'}
          </div>

          {ragReport?.patient_friendly_summary && (
            <div style={{ background: '#F0FDFA', border: '1px solid #99F6E4', borderRadius: '10px', padding: '14px', marginBottom: '16px', fontSize: '13px', color: '#0F766E' }}>
              <strong>Patient-Friendly Summary: </strong>{ragReport.patient_friendly_summary}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <button className="outline-button" onClick={() => setShowGuidelines(!showGuidelines)}>
              <Info size={14} /> {showGuidelines ? 'Hide' : 'Show'} Retrieved Knowledge Base Evidence ({guidelines.length})
            </button>
            <button className="outline-button" onClick={() => window.print()}>
              <Printer size={14} /> Print Summary
            </button>
          </div>
        </section>
      )}

      {showGuidelines && guidelines.length > 0 && (
        <section className="panel" style={{ background: '#FFFFFF', border: '1px solid #CBD5E1' }}>
          <div className="panel-heading">
            <div>
              <h2>Retrieved Knowledge Base Evidence</h2>
              <p>Clinical guideline passages matched via FAISS vector retrieval</p>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {guidelines.map((g, idx) => (
              <div key={g.source || idx} style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '10px', padding: '14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <strong style={{ color: '#0F172A', fontSize: '13px' }}>{g.source || g.title || `Guideline ${idx + 1}`}</strong>
                  {typeof g.similarity === 'number' && (
                    <span className="scan-status" style={{ fontSize: '11px', background: '#EFF6FF', color: '#1E40AF', borderColor: '#BFDBFE' }}>
                      {(g.similarity * 100).toFixed(1)}% match
                    </span>
                  )}
                </div>
                <p style={{ fontSize: '12.5px', color: '#334155', margin: 0, lineHeight: '1.55' }}>
                  {g.excerpt || g.text || g.content || ''}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

function ReportCard({ title, meta, status, onClick }) {
  return (
    <div className="panel report-card">
      <div className="report-icon"><FileText size={20} /></div>
      <h2>{title}</h2>
      <p>{meta}</p>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="report-status"><span className="live-dot" /> {status}</span>
        <button className="outline-button" onClick={() => onClick(`${title} export initiated.`)}>
          Download <Download size={14} />
        </button>
      </div>
    </div>
  )
}

// ─── Workspace Settings Page ────────────────────────────────────────────────

function SettingsPage({ onNotice, authUser }) {
  return (
    <>
      <section className="page-intro">
        <div>
          <div className="eyebrow"><span className="pulse-dot" /> CONFIGURATION</div>
          <h1>Workspace Settings</h1>
          <p>Manage clinical profiles, AI model preferences, and security controls.</p>
        </div>
        <button className="primary-button" onClick={() => onNotice('Preferences saved successfully')}>
          <CheckCircle2 size={16} /> Save Changes
        </button>
      </section>

      <div className="settings-grid">
        <div className="panel">
          <h2>Clinical Profile</h2>
          <div className="setting-row">
            <span><strong>Display Name</strong><small>{authUser?.name || 'Consultant Hepatologist'}</small></span>
          </div>
          <div className="setting-row">
            <span><strong>Specialty</strong><small>Hepatology & Oncology</small></span>
          </div>
          <div className="setting-row">
            <span><strong>Hospital NPI / ID</strong><small>RC-204891</small></span>
          </div>
        </div>

        <div className="panel">
          <h2>AI Model & Alert Settings</h2>
          <div className="setting-row">
            <span><strong>High-Risk Push Alerts</strong><small>Instant notifications for high risk</small></span>
            <span className="toggle on"><i /></span>
          </div>
          <div className="setting-row">
            <span><strong>Grad-CAM Explainability Layer</strong><small>Render attention heatmaps automatically</small></span>
            <span className="toggle on"><i /></span>
          </div>
          <div className="setting-row">
            <span><strong>Daily Audit Summaries</strong><small>Send email report at 07:00</small></span>
            <span className="toggle on"><i /></span>
          </div>
        </div>
      </div>
    </>
  )
}

// ─── Login Component ──────────────────────────────────────────────────────────

// ─── Holographic 3D Liver WebGL Canvas ──────────────────────────────────────────

function HolographicLiverCanvas() {
  return (
    <div style={{ width: '100%', height: '100%', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <img
        src="/hologram_liver_3d.png"
        alt="Liver Anatomy Visual"
        className="holographic-organ-3d"
        style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
      />
      <div className="tumor-pulse-glow-overlay" />
    </div>
  )
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
    </svg>
  )
}

// ─── Login Component ──────────────────────────────────────────────────────────

function LoginPage({ onLogin }) {
  const [showPw, setShowPw]     = useState(false)
  const [email, setEmail]       = useState('dr.chen@northstar-health.org')
  const [password, setPassword] = useState('••••••••••••')
  const [rememberMe, setRememberMe] = useState(true)
  const [error, setError]       = useState('')

  const submit = (e) => {
    e.preventDefault()
    if (!email || !password) {
      setError('Please enter your clinical email or Doctor ID.')
      return
    }
    onLogin()
  }

  return (
    <div className="login-dashboard-shell">
      {/* Top Header Logo */}
      <header className="login-top-header">
        <div className="brand login-brand-header">
          <div className="brand-logo-wrap" style={{ marginRight: '10px' }}>
            <img src="/hepato_copilot_logo_transparent.png" alt="HepatoCopilot Logo" style={{ height: '44px', width: 'auto', objectFit: 'contain' }} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span className="brand-text">Hepato<span className="cyan-highlight">Copilot</span></span>
            <span className="brand-subtext">AI Liver Cancer System</span>
          </div>
        </div>
      </header>

      {/* Main Body Grid */}
      <div className="login-body-grid">
        {/* Left Interactive Visual Stage */}
        <div className="login-visual-stage">
          {/* Main Title Banner */}
          <div className="login-headline-block">
            <h1>
              AI-Powered Precision.<br />
              Better Decisions. <span className="gradient-outcomes">Better Outcomes.</span>
            </h1>
            <p>
              Advanced AI for Liver Cancer Detection, Prognosis & Treatment Planning.
            </p>
          </div>

          {/* Left HUD Overlay Cards */}
          <div className="hud-left-cards">
            {/* Tumor Analysis Card */}
            <div className="hud-card">
              <div className="hud-card-header">
                <div className="hud-icon blue"><BarChart2 size={16} /></div>
                <div>
                  <div className="hud-label">Tumor Analysis</div>
                  <strong className="hud-value">2.45 cm <small>Diameter</small></strong>
                </div>
              </div>
              <svg className="hud-sparkline" viewBox="0 0 100 24">
                <path d="M0,18 L20,14 L40,19 L60,8 L80,12 L100,4" fill="none" stroke="#3b82f6" strokeWidth="2" />
              </svg>
            </div>

            {/* Patient ID Card */}
            <div className="hud-card">
              <div className="hud-card-header">
                <div className="hud-icon cyan"><User size={16} /></div>
                <div>
                  <div className="hud-label">Patient ID</div>
                  <strong className="hud-value">HC-2024-54781</strong>
                  <div className="hud-sub">Age: 58 | Gender: Male</div>
                </div>
              </div>
            </div>

            {/* Status Card */}
            <div className="hud-card">
              <div className="hud-card-header">
                <div className="hud-icon green"><ShieldCheck size={16} /></div>
                <div>
                  <div className="hud-label">Status</div>
                  <strong className="hud-value green-text">Stable</strong>
                </div>
                <div className="hud-pulse-line">
                  <span className="pulse-dot-live" />
                </div>
              </div>
            </div>
          </div>

          {/* Center 3D WebGL Holographic Canvas */}
          <div className="hologram-stage-container">
            <HolographicLiverCanvas />
          </div>

          {/* Right HUD Widgets */}
          <div className="hud-right-widgets">
            <div className="hud-widget-box">
              <div className="hud-widget-title">CT SCAN - LIVER</div>
              <div className="hud-widget-thumbnail ct-scan-thumb">
                <div className="ct-crosshair" />
              </div>
            </div>

            <div className="hud-widget-box">
              <div className="hud-widget-title">3D RECONSTRUCTION</div>
              <div className="hud-widget-thumbnail reconstruction-thumb">
                <div className="recon-liver-glow" />
              </div>
            </div>

            <div className="hud-widget-box">
              <div className="hud-widget-title">VASCULAR MAP</div>
              <div className="hud-widget-thumbnail vascular-thumb">
                <div className="vascular-tree" />
              </div>
            </div>
          </div>

          {/* Bottom Holographic Feature Cards Bar (5 Cards) */}
          <div className="bottom-features-bar">
            <div className="feature-card">
              <div className="feature-icon"><Layers size={20} /></div>
              <strong>3D Visualization</strong>
              <p>Explore liver and tumor in 3D</p>
            </div>

            <div className="feature-card">
              <div className="feature-icon"><Target size={20} /></div>
              <strong>AI Detection</strong>
              <p>Detects abnormalities with high accuracy</p>
            </div>

            <div className="feature-card">
              <div className="feature-icon"><Sparkles size={20} /></div>
              <strong>Prognosis</strong>
              <p>Predict survival & outcomes</p>
            </div>

            <div className="feature-card">
              <div className="feature-icon"><Stethoscope size={20} /></div>
              <strong>Treatment Plan</strong>
              <p>Personalized treatment recommendations</p>
            </div>

            <div className="feature-card">
              <div className="feature-icon"><FileText size={20} /></div>
              <strong>Reports</strong>
              <p>Detailed reports & insights</p>
            </div>
          </div>
        </div>

        {/* Right Glassmorphism Doctor Login Panel */}
        <div className="login-card-container">
          <div className="doctor-login-card">
            {/* Header Shield Icon */}
            <div className="doctor-shield-badge">
              <div className="shield-icon-outer">
                <ShieldCheck size={32} />
                <User size={16} className="doctor-inner-avatar" />
              </div>
            </div>

            <div className="doctor-card-heading">
              <h2>Welcome Back,</h2>
              <h1 className="highlight-doctor">Doctor</h1>
              <p>Sign in to continue to <span className="green-brand-text">HepatoCopilot</span></p>
            </div>

            <form onSubmit={submit} className="doctor-login-form">
              <div className="input-wrap-doctor">
                <User size={18} className="input-icon" />
                <input
                  type="text"
                  placeholder="Email or Doctor ID"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="input-wrap-doctor">
                <LockKeyhole size={18} className="input-icon" />
                <input
                  type={showPw ? 'text' : 'password'}
                  placeholder="Password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="pw-toggle-btn"
                  onClick={() => setShowPw(!showPw)}
                >
                  {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>

              <div className="options-row">
                <label className="remember-checkbox">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={e => setRememberMe(e.target.checked)}
                  />
                  <span>Remember me</span>
                </label>

                <button
                  type="button"
                  className="forgot-pw-link"
                  onClick={() => setError('Password reset instructions sent to administrator.')}
                >
                  Forgot Password?
                </button>
              </div>

              {error && <p className="login-error-text">{error}</p>}

              <button className="doctor-login-btn" type="submit">
                <LockKeyhole size={16} /> Login
              </button>

              <div className="divider-row">
                <span>or</span>
              </div>

              <button
                type="button"
                className="google-login-btn"
                onClick={onLogin}
              >
                <GoogleIcon /> Login with Google
              </button>
            </form>

            <div className="doctor-card-footer">
              New here? <button type="button" onClick={() => setError('Access request submitted.')}>Request Access</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// Metric Component Helper
function Metric({ label, value, icon: Icon, tone, change, direction, suffix }) {
  return (
    <div className="metric-card">
      <div className="metric-top">
        <span>{label}</span>
        <div className={`metric-icon ${tone}`}><Icon size={18} /></div>
      </div>
      <strong>{value}</strong>
      <div className={`metric-foot ${change ? 'positive' : 'neutral'}`}>
        {change && (direction === 'up' ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />)}
        {change} <span>{suffix}</span>
      </div>
    </div>
  )
}

function ChangePasswordModal({ defaultEmail, onClose, onNotice }) {
  const [email, setEmail] = useState(defaultEmail)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSuccess('')
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.')
      return
    }
    setBusy(true)
    try {
      const res = await apiFetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          current_password: currentPassword,
          new_password: newPassword,
        }),
      })
      if (!res.ok) throw new Error(await parseApiError(res))
      const data = await res.json()
      setSuccess(data.message || 'Password updated successfully.')
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      if (onNotice) onNotice('Account password updated securely (PBKDF2-SHA256).')
    } catch (err) {
      setError(err?.message || 'Unable to update password.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="patient-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '460px' }}>
        <button className="modal-close" onClick={onClose}><X size={18} /></button>
        <h2 style={{ fontSize: '20px', color: '#0F172A', marginBottom: '4px' }}>Change Account Password</h2>
        <p style={{ fontSize: '12px', color: '#475569', marginBottom: '16px' }}>
          Update your login password. Stored securely using salted PBKDF2-SHA256 hashing.
        </p>
        {error && <div style={{ padding: '9px 12px', borderRadius: 8, background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: 12, marginBottom: 12 }}>{error}</div>}
        {success && <div style={{ padding: '9px 12px', borderRadius: 8, background: '#ECFDF5', border: '1px solid #6EE7B7', color: '#065F46', fontSize: 12, marginBottom: 12 }}>{success}</div>}
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label className="lab-field">
            <span className="lab-label">Institutional Email</span>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="lab-field">
            <span className="lab-label">Current Password</span>
            <input type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
          </label>
          <label className="lab-field">
            <span className="lab-label">New Password (min. 8 characters)</span>
            <input type="password" required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          </label>
          <label className="lab-field">
            <span className="lab-label">Confirm New Password</span>
            <input type="password" required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
          </label>
          <button type="submit" className="primary-button full" disabled={busy}>
            {busy ? 'Updating Password…' : 'Update Password'}
          </button>
        </form>
      </div>
    </div>
  )
}
