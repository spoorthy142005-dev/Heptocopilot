import React, { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

class RootErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, info) {
    console.error('HepatoCopilot UI ErrorBoundary caught:', error, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: '#F8FAFC',
            padding: '24px',
            fontFamily: 'Inter, system-ui, sans-serif',
            color: '#0F172A',
          }}
        >
          <div
            style={{
              maxWidth: '520px',
              width: '100%',
              background: '#FFFFFF',
              border: '1px solid #CBD5E1',
              borderRadius: '16px',
              padding: '28px',
              boxShadow: '0 10px 30px rgba(15,23,42,0.08)',
            }}
          >
            <h2 style={{ margin: '0 0 8px', fontSize: '18px', fontWeight: 800, color: '#B91C1C' }}>
              HepatoCopilot encountered a display error
            </h2>
            <p style={{ margin: '0 0 14px', fontSize: '13px', color: '#475569', lineHeight: 1.5 }}>
              {String(this.state.error?.message || this.state.error || 'Unexpected UI error.')}
            </p>
            <button
              type="button"
              onClick={() => {
                try {
                  localStorage.clear()
                  sessionStorage.clear()
                } catch {}
                window.location.href = '/'
              }}
              style={{
                padding: '10px 18px',
                borderRadius: '10px',
                border: 'none',
                background: '#0F172A',
                color: '#FFFFFF',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Clear Session &amp; Reload
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RootErrorBoundary>
      <App />
    </RootErrorBoundary>
  </StrictMode>,
)
