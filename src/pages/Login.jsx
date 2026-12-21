import { useEffect, useState } from 'react'
import { Mail, KeyRound, ArrowLeft, ShieldCheck, Loader2 } from 'lucide-react'
import { supabase, googleLoginEnabled } from '../lib/supabase.js'

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}

export default function Login() {
  const [email, setEmail] = useState(() => localStorage.getItem('finpulse_last_email') || '')
  const [step, setStep] = useState('email') // email | code
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  useEffect(() => {
    // errors returned in the URL after a magic link / Google redirect
    const p = new URLSearchParams(location.hash.replace(/^#/, '') || location.search)
    if (p.get('error_description')) setErr(p.get('error_description').replace(/\+/g, ' '))
  }, [])

  const sendCode = async (e) => {
    e?.preventDefault()
    if (busy) return
    const em = email.trim().toLowerCase()
    if (!/^\S+@\S+\.\S+$/.test(em)) return setErr('Enter a valid email address.')
    setBusy(true); setErr(''); setMsg('')
    const { error } = await supabase.auth.signInWithOtp({ email: em, options: { shouldCreateUser: true, emailRedirectTo: location.origin } })
    setBusy(false)
    if (error) return setErr(error.message)
    localStorage.setItem('finpulse_last_email', em)
    setStep('code')
    setMsg(`We sent a sign-in email to ${em}. Open it and tap "Sign in" — on this or any device. If your email shows a code, you can type it below instead.`)
  }

  const verify = async (e) => {
    e.preventDefault()
    if (busy) return
    const token = code.replace(/\s/g, '')
    if (!/^\d{6,10}$/.test(token)) return setErr('Enter the code from the email (numbers only).')
    setBusy(true); setErr('')
    const { error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token, type: 'email' })
    setBusy(false)
    if (error) setErr(error.message.includes('expired') ? 'That code has expired or is wrong. Send a new one.' : error.message)
  }

  const google = async () => {
    setBusy(true); setErr('')
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin } })
    if (error) { setBusy(false); setErr(error.message) }
  }

  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="brand" style={{ padding: 0, marginBottom: 18 }}><span className="logo">₹</span>FinPulse</div>
        <h1 style={{ fontSize: 24 }}>{step === 'email' ? 'Sign in to your money' : 'Check your email'}</h1>
        <p className="muted" style={{ margin: '6px 0 20px' }}>
          {step === 'email' ? 'Track income, EMIs, savings, goals and splits — private to your account.' : msg}
        </p>

        {step === 'email' ? (
          <>
            {googleLoginEnabled && (
              <>
                <button className="btn ghost login-btn" onClick={google} disabled={busy}><GoogleIcon />Continue with Google</button>
                <div className="login-or"><span>or</span></div>
              </>
            )}
            <form onSubmit={sendCode} className="form">
              <label className="field">
                <span>Email</span>
                <input type="email" autoComplete="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
              </label>
              <button className="btn login-btn" disabled={busy} style={{ marginTop: 14 }}>
                {busy ? <Loader2 size={16} className="spin" /> : <Mail size={16} />}Email me a sign-in link
              </button>
            </form>
          </>
        ) : (
          <form onSubmit={verify} className="form">
            <label className="field">
              <span>Sign-in code (optional)</span>
              <input inputMode="numeric" autoComplete="one-time-code" autoFocus value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" className="code-input" />
            </label>
            <button className="btn login-btn" disabled={busy} style={{ marginTop: 14 }}>
              {busy ? <Loader2 size={16} className="spin" /> : <KeyRound size={16} />}Sign in with code
            </button>
            <div className="row between" style={{ marginTop: 12 }}>
              <button type="button" className="link" onClick={() => { setStep('email'); setCode(''); setErr('') }}><ArrowLeft size={14} />Change email</button>
              <button type="button" className="link" onClick={sendCode} disabled={busy}>Send again</button>
            </div>
          </form>
        )}

        {err && <p className="form-error" style={{ marginTop: 14 }}>{err}</p>}
        <p className="small muted row" style={{ gap: 6, marginTop: 22, marginBottom: 0 }}>
          <ShieldCheck size={14} />No password needed. Your data is private to your account.
        </p>
      </div>
    </div>
  )
}
