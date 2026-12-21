import { Component } from 'react'
import { logError } from '../lib/api.js'

// Log unexpected errors anywhere in the app (only in cloud mode, max 10 per visit, no duplicates)
export function installErrorLogging() {
  window.addEventListener('error', (e) => logError(e.error || e.message))
  window.addEventListener('unhandledrejection', (e) => logError(e.reason))
}

/** If a screen crashes, show a friendly recovery page instead of a blank screen. */
export default class ErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    logError(error, info?.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="login-wrap">
        <div className="login-card">
          <div className="brand" style={{ padding: 0, marginBottom: 18 }}><span className="logo">₹</span>FinPulse</div>
          <h1 style={{ fontSize: 22 }}>Something went wrong</h1>
          <p className="muted">Your data is safe — this screen hit a problem. It has been reported so it can be fixed.</p>
          <div className="row gap wrap" style={{ marginTop: 16 }}>
            <button className="btn" onClick={() => location.reload()}>Reload FinPulse</button>
            <button className="btn ghost" onClick={() => { location.hash = 'Dashboard'; location.reload() }}>Go to dashboard</button>
          </div>
          <details style={{ marginTop: 16 }}>
            <summary className="small muted" style={{ cursor: 'pointer' }}>Technical details</summary>
            <pre className="small" style={{ whiteSpace: 'pre-wrap', color: 'var(--muted)' }}>{String(this.state.error?.message || this.state.error)}</pre>
          </details>
        </div>
      </div>
    )
  }
}
