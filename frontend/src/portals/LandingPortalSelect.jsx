import React from 'react'
import { Stethoscope, Building2, FlaskConical, ArrowRight, ShieldCheck } from 'lucide-react'

const PORTALS = [
  {
    key: 'doctor',
    role: 'Liver Specialist',
    title: 'Hepatologist Portal',
    desc: 'Review 3D liver CT scans, blood biomarkers, AI visual heatmaps, and sign off patient reports.',
    primaryLabel: 'Open Workstation',
    secondaryLabel: 'Hepatologist Sign-In',
    loginRoute: '/doctor/login',
    accent: '#059669',
    softBg: '#ECFDF5',
    primary: true,
    Icon: Stethoscope,
  },
  {
    key: 'hospital',
    role: 'Governance & Operations',
    title: 'Hospital Administration',
    desc: 'Verify doctor and lab licenses, monitor patient screening progress, and audit system status.',
    primaryLabel: 'Open Administration',
    secondaryLabel: 'Administrator Sign-In',
    loginRoute: '/hospital/login',
    accent: '#0F172A',
    softBg: '#F1F5F9',
    primary: false,
    Icon: Building2,
  },
  {
    key: 'lab',
    role: 'Scan & Report Intake',
    title: 'Radiology & Pathology Lab',
    desc: 'Upload 3D liver CT volumes and structured blood panels directly to the Hepatologist queue.',
    primaryLabel: 'Open Lab Portal',
    secondaryLabel: 'Lab Technician Sign-In',
    loginRoute: '/lab/login',
    accent: '#1D4ED8',
    softBg: '#EFF6FF',
    primary: false,
    Icon: FlaskConical,
  },
]

export default function LandingPortalSelect({ onNavigate, onQuickDemoLogin }) {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        padding: '32px 24px',
        backgroundColor: '#F8FAFC',
        backgroundImage: 'radial-gradient(#CBD5E1 1px, transparent 1px)',
        backgroundSize: '24px 24px',
        color: '#0F172A',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
        position: 'relative',
        overflow: 'hidden',
        boxSizing: 'border-box',
      }}
    >
      {/* Seamless soft radial ambient glow */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: '-120px',
          left: '-80px',
          width: '480px',
          height: '480px',
          borderRadius: '999px',
          background: 'rgba(20, 184, 166, 0.10)',
          filter: 'blur(90px)',
          pointerEvents: 'none',
          zIndex: 0,
        }}
      />
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          bottom: '-140px',
          right: '-80px',
          width: '460px',
          height: '460px',
          borderRadius: '999px',
          background: 'rgba(37, 99, 235, 0.10)',
          filter: 'blur(90px)',
          pointerEvents: 'none',
          zIndex: 0,
        }}
      />

      <div
        style={{
          position: 'relative',
          zIndex: 1,
          width: '100%',
          maxWidth: '1120px',
          margin: '0 auto',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Top 2-Column Hero Row */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
            gap: '24px',
            alignItems: 'center',
            marginBottom: '28px',
          }}
        >
          {/* Left: Crisp Hero Heading */}
          <div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                padding: '5px 13px',
                borderRadius: '999px',
                background: '#ECFDF5',
                border: '1px solid #A7F3D0',
                color: '#047857',
                fontSize: '11px',
                fontWeight: 700,
                letterSpacing: '0.5px',
                textTransform: 'uppercase',
                marginBottom: '12px',
              }}
            >
              <ShieldCheck size={13} />
              Clinical Decision-Support System · Physician Verification Required
            </div>

            <h1
              style={{
                margin: 0,
                fontSize: 'clamp(30px, 3.8vw, 42px)',
                fontWeight: 800,
                letterSpacing: '-0.8px',
                color: '#0F172A',
                lineHeight: 1.12,
              }}
            >
              Hepato<span style={{ color: '#0D9488' }}>Copilot</span>
            </h1>

            <p
              style={{
                margin: '10px 0 0',
                fontSize: '15.5px',
                color: '#475569',
                lineHeight: 1.55,
                maxWidth: '580px',
                fontWeight: 500,
              }}
            >
              Explainable AI Decision-Support for Liver Cancer Diagnosis, Staging &amp; Prognosis
            </p>
          </div>

          {/* Right: Sleek 3D Liver Anatomy Showcase Card */}
          <div
            style={{
              background: '#FFFFFF',
              border: '1px solid #E2E8F0',
              borderRadius: '18px',
              padding: '10px',
              display: 'flex',
              alignItems: 'center',
              gap: '14px',
              boxShadow: '0 4px 16px rgba(15, 23, 42, 0.05)',
              maxWidth: '420px',
              justifySelf: 'end',
              width: '100%',
              boxSizing: 'border-box',
            }}
          >
            <img
              src="/realistic_liver_3d.png"
              alt="3D Hepatic Anatomy & CT Reconstruction"
              style={{
                width: '112px',
                height: '96px',
                objectFit: 'cover',
                borderRadius: '12px',
                flexShrink: 0,
                border: '1px solid #E2E8F0',
              }}
            />
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  color: '#0D9488',
                  textTransform: 'uppercase',
                  letterSpacing: '0.45px',
                  marginBottom: '4px',
                }}
              >
                Multi-Modal Hepatic AI
              </div>
              <div
                style={{
                  fontSize: '13.5px',
                  fontWeight: 700,
                  color: '#0F172A',
                  lineHeight: 1.35,
                  marginBottom: '4px',
                }}
              >
                3D Hepatic Segmentation · BCLC Staging · DeepSurv &amp; Grad-CAM
              </div>
              <div style={{ fontSize: '11.5px', color: '#64748B' }}>
                AASLD / EASL / LI-RADS Grounded
              </div>
            </div>
          </div>
        </div>

        {/* Bottom 3-Card Role Grid (Equal Height, Clean Alignment) */}
        <div
          style={{
            width: '100%',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
            gap: '20px',
            alignItems: 'stretch',
          }}
        >
          {PORTALS.map((portal) => {
            const Icon = portal.Icon
            return (
              <div
                key={portal.key}
                style={{
                  background: '#FFFFFF',
                  border: portal.primary ? '1.5px solid #0D9488' : '1px solid #E2E8F0',
                  borderRadius: '18px',
                  padding: '24px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  boxShadow: portal.primary
                    ? '0 10px 26px rgba(13, 148, 136, 0.10)'
                    : '0 4px 14px rgba(15, 23, 42, 0.04)',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '14px' }}>
                    <div
                      style={{
                        width: '44px',
                        height: '44px',
                        borderRadius: '12px',
                        background: portal.softBg,
                        color: portal.accent,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <Icon size={22} />
                    </div>
                    <div>
                      <div
                        style={{
                          fontSize: '11px',
                          fontWeight: 700,
                          color: portal.accent,
                          textTransform: 'uppercase',
                          letterSpacing: '0.45px',
                        }}
                      >
                        {portal.role}
                      </div>
                      <h2 style={{ margin: '2px 0 0', fontSize: '17.5px', fontWeight: 700, color: '#0F172A' }}>
                        {portal.title}
                      </h2>
                    </div>
                  </div>

                  <p
                    style={{
                      margin: '0 0 22px',
                      fontSize: '13.5px',
                      color: '#475569',
                      lineHeight: 1.55,
                    }}
                  >
                    {portal.desc}
                  </p>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => onQuickDemoLogin?.(portal.key)}
                    style={{
                      width: '100%',
                      padding: '11px 14px',
                      borderRadius: '10px',
                      border: 'none',
                      background: portal.accent,
                      color: '#FFFFFF',
                      fontSize: '13.5px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '7px',
                    }}
                  >
                    <span>{portal.primaryLabel}</span>
                    <ArrowRight size={15} />
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate?.(portal.loginRoute)}
                    style={{
                      width: '100%',
                      padding: '9px 14px',
                      borderRadius: '10px',
                      border: '1px solid #CBD5E1',
                      background: '#FFFFFF',
                      color: '#334155',
                      fontSize: '12.5px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {portal.secondaryLabel}
                  </button>
                </div>
              </div>
            )
          })}
        </div>

        {/* Clean Single-Line Footer */}
        <footer
          style={{
            marginTop: '24px',
            fontSize: '12px',
            color: '#64748B',
            textAlign: 'center',
          }}
        >
          HepatoCopilot · Non-autonomous clinical decision support — all outputs require qualified physician review.
        </footer>
      </div>
    </div>
  )
}
