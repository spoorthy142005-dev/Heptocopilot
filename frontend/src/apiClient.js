/**
 * Shared API & Auth client for HepatoCopilot React frontend.
 *
 * - Reads `VITE_API_BASE` or `VITE_API_BASE_URL` (default: `http://127.0.0.1:8000`).
 * - Attaches `Authorization: Bearer <token>` automatically when present from login.
 * - Parses HTTP 400 / 401 errors into readable, non-crashing UI messages.
 * - Handles `application/pdf` blob downloads with Content-Disposition filename extraction.
 */

const TOKEN_STORAGE_KEY = 'heptocopilot_access_token'

export const API_BASE = (
  import.meta.env?.VITE_API_BASE ||
  import.meta.env?.VITE_API_BASE_URL ||
  'http://127.0.0.1:8000'
).replace(/\/+$/, '')

export function apiUrl(path) {
  if (/^https?:\/\//i.test(path)) return path
  const normalized = path.startsWith('/') ? path : `/${path}`
  return `${API_BASE}${normalized}`
}

export function getAuthToken() {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY) || ''
  } catch {
    return ''
  }
}

export function setAuthToken(token) {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token)
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY)
    }
  } catch {
    // Ignore storage errors in restricted browsing contexts
  }
}

export function clearAuthToken() {
  setAuthToken('')
}

export function apiFetch(path, options = {}) {
  const token = getAuthToken()
  const headers = new Headers(options.headers || {})
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }
  return fetch(apiUrl(path), {
    ...options,
    headers,
  })
}

export async function parseApiError(res) {
  let detail = ''
  try {
    const contentType = (res.headers.get('content-type') || '').toLowerCase()
    if (contentType.includes('application/json')) {
      const body = await res.json()
      if (body?.detail) {
        detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail)
      }
    } else {
      detail = (await res.text()).trim()
    }
  } catch {
    // keep fallback detail
  }

  if (res.status === 401) {
    return `Authentication required (HTTP 401). ${detail || 'Please sign in again with valid portal credentials.'}`
  }
  if (res.status === 400) {
    return `Invalid request (HTTP 400). ${detail || 'Please verify uploaded file format and inputs.'}`
  }
  return detail ? `HTTP ${res.status}: ${detail}` : `Server returned HTTP ${res.status}`
}

export async function loginPortal({ email, password, portal, fallbackUser }) {
  try {
    const res = await fetch(apiUrl('/api/v1/auth/login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, portal }),
    })

    if (res.status === 401) {
      throw new Error(await parseApiError(res))
    }

    if (res.ok) {
      const data = await res.json()
      const token = data.access_token || ''
      if (token) setAuthToken(token)
      const user = data.user || {}
      return {
        ...fallbackUser,
        ...user,
        email: user.email || email,
        token,
        auth_mode: data.auth_mode || 'demo',
        token_mode: data.token_mode || 'demo',
      }
    }

    throw new Error(await parseApiError(res))
  } catch (err) {
    // Preserve strict auth failures (401/400/5xx from reachable backend)
    if (err instanceof Error && /HTTP (400|401|403|422|5\d\d)/.test(err.message)) {
      throw err
    }
    // Network / offline demo fallback
    if (fallbackUser?.token) setAuthToken(fallbackUser.token)
    return {
      ...fallbackUser,
      auth_mode: 'offline_demo',
      token_mode: 'demo',
    }
  }
}

export function extractFilenameFromHeader(disposition, fallbackFilename) {
  if (!disposition) return fallbackFilename
  const match = /filename\*?=(?:UTF-8''|")?([^";\r\n]+)"?/i.exec(disposition)
  if (!match || !match[1]) return fallbackFilename
  try {
    return decodeURIComponent(match[1].trim())
  } catch {
    return match[1].trim()
  }
}

export async function downloadPdfReport(path, options = {}, fallbackFilename = 'HepatoCopilot_Report.pdf') {
  const res = await apiFetch(path, options)
  if (!res.ok) {
    throw new Error(await parseApiError(res))
  }
  const blob = await res.blob()
  if (!blob || blob.size === 0) {
    throw new Error('Server returned an empty PDF file.')
  }
  const filename = extractFilenameFromHeader(res.headers.get('content-disposition'), fallbackFilename)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
  return { filename, size: blob.size }
}

