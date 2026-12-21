import { useEffect, useState } from 'react'
import { Mail, KeyRound, Eye, EyeOff, LogIn, ArrowLeft, ShieldCheck, Loader2, MailOpen, ExternalLink, RotateCw, MousePointerClick } from 'lucide-react'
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

// "Open inbox" shortcut for common providers
function inboxFor(email) {
  const d = email.split('@')[1] || ''
  if (/gmail\.com$|googlemail\.com$/.test(d)) return { name: 'Gmail', url: 'https://mail.google.com/mail/u/0/#search/from%3Asupabase+newer_than%3A1h' }
  if (/outlook\.|hotmail\.|live\.|msn\./.test(d)) return { name: 'Outlook', url: 'https://outlook.live.com/mail/0/' }
  if (/yahoo\./.test(d)) return { name: 'Yahoo Mail', url: 'https://mail.yahoo.com/' }
  if (/icloud\.com$|me\.com$/.test(d)) return { name: 'iCloud Mail', url: 'https://www.icloud.com/mail' }
  return null
}

const friendly = (m = '') =>
  /rate limit|too many|security purposes/i.test(m)
    ? 'Too many sign-in emails were sent recently. Please wait a minute and try again.'
    : /invalid.*email|email.*invalid/i.test(m) ? 'That email address looks wrong.' : m

export default function Login() {
  const [email, setEmail] = useState(() => localStorage.getItem('finpulse_last_email') || '')
  const [step, setStep] = useState('email') // email | sent
  // password (default once this browser has used one) | link
  const [mode, setMode] = useState(() => localStorage.getItem('finpulse_login_mode') || 'password')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [showCode, setShowCode] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [wait, setWait] = useState(0) // resend countdown (seconds)

  useEffect(() => {
    // errors returned in the URL after a sign-in link / Google redirect (e.g. link expired)
    const p = new URLSearchParams(location.hash.replace(/^#/, '') || location.search)
    const d = p.get('error_description')
    if (d) {
      setErr(/expired|invalid/i.test(d) ? 'That sign-in link has expired or was already used. Enter your email to get a new one.' : d.replace(/\+/g, ' '))
      history.replaceState(null, '', location.pathname)
    }
  }, [])

  useEffect(() => {
    if (!wait) return
    const t = setTimeout(() => setWait((w) => w - 1), 1000)
    return () => clearTimeout(t)
  }, [wait])

  const send = async (e) => {
    e?.preventDefault()
    if (busy || wait) return
    const em = email.trim().toLowerCase()
    if (!/^\S+@\S+\.\S+$/.test(em)) return setErr('Enter a valid email address.')
    setBusy(true); setErr('')
    const { error } = await supabase.auth.signInWithOtp({ email: em, options: { shouldCreateUser: true, emailRedirectTo: location.origin } })
    setBusy(false)
    if (error) return setErr(friendly(error.message))
    localStorage.setItem('finpulse_last_email', em)
    setStep('sent')
    setWait(60)
  }

  const signInPassword = async (e) => {
    e.preventDefault()
    if (busy) return
    const em = email.trim().toLowerCase()
    if (!/^\S+@\S+\.\S+$/.test(em)) return setErr('Enter a valid email address.')
    if (!password) return setErr('Enter your password.')
    setBusy(true); setErr('')
    const { error } = await supabase.auth.signInWithPassword({ email: em, password })
    setBusy(false)
    if (error) {
      return setErr(/invalid login|invalid credentials/i.test(error.message)
        ? 'Wrong email or password. No password yet, or forgot it? Use the “Email me a sign-in link” button, then set one in Settings.'
        : friendly(error.message))
    }
    localStorage.setItem('finpulse_last_email', em)
    localStorage.setItem('finpulse_login_mode', 'password')
  }

  const switchMode = (m) => { setMode(m); setErr(''); localStorage.setItem('finpulse_login_mode', m) }

  const verify = async (e) => {
    e.preventDefault()
    if (busy) return
    const token = code.replace(/\s/g, '')
    if (!/^\d{6,10}$/.test(token)) return setErr('Enter the numeric code from the email.')
    setBusy(true); setErr('')
    const { error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token, type: 'email' })
    setBusy(false)
    if (error) setErr(/expired|invalid/i.test(error.message) ? 'That code has expired or is wrong. Send a new email.' : friendly(error.message))
  }

  const google = async () => {
    setBusy(true); setErr('')
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin } })
    if (error) { setBusy(false); setErr(friendly(error.message)) }
  }

  const inbox = inboxFor(email)

  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="brand" style={{ padding: 0, marginBottom: 18 }}><span className="logo">₹</span>FinPulse</div>

        {step === 'email' ? (
          <>
            <h1 style={{ fontSize: 24 }}>Sign in to your money</h1>
            <p className="muted" style={{ margin: '6px 0 20px' }}>Track income, EMIs, savings, goals and splits — private to your account.</p>
            {googleLoginEnabled && (
              <>
                <button className="btn ghost login-btn" onClick={google} disabled={busy}><GoogleIcon />Continue with Google</button>
                <div className="login-or"><span>or</span></div>
              </>
            )}
            {mode === 'password' ? (
              <>
                <form onSubmit={signInPassword} className="form">
                  <label className="field">
                    <span>Email</span>
                    <input type="email" autoComplete="username" autoFocus={!email} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
                  </label>
                  <label className="field" style={{ marginTop: 10 }}>
                    <span>Password</span>
                    <div className="pw-wrap">
                      <input type={showPw ? 'text' : 'password'} autoComplete="current-password" autoFocus={!!email} value={password} onChange={(e) => setPassword(e.target.value)} />
                      <button type="button" className="pw-eye" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? 'Hide password' : 'Show password'}>{showPw ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                    </div>
                  </label>
                  <button className="btn login-btn" disabled={busy} style={{ marginTop: 14 }}>
                    {busy ? <Loader2 size={16} className="spin" /> : <LogIn size={16} />}Sign in
                  </button>
                </form>
                <div className="login-or"><span>or</span></div>
                <button className="btn ghost login-btn" onClick={() => { switchMode('link'); send() }} disabled={busy || wait > 0}><Mail size={16} />Email me a sign-in link</button>
                <p className="small muted" style={{ margin: '12px 0 0' }}>New here, no password yet, or forgot it? Use the email link — then set a password in Settings.</p>
              </>
            ) : (
              <>
                <form onSubmit={send} className="form">
                  <label className="field">
                    <span>Email</span>
                    <input type="email" autoComplete="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
                  </label>
                  <button className="btn login-btn" disabled={busy} style={{ marginTop: 14 }}>
                    {busy ? <Loader2 size={16} className="spin" /> : <Mail size={16} />}Email me a sign-in link
                  </button>
                </form>
                <p className="small muted" style={{ margin: '12px 0 0' }}>New here? The same link creates your account.</p>
                <button type="button" className="link" style={{ marginTop: 12 }} onClick={() => switchMode('password')}><KeyRound size={14} />Sign in with password</button>
              </>
            )}
          </>
        ) : (
          <>
            <div className="sent-icon"><MailOpen size={28} /></div>
            <h1 style={{ fontSize: 24 }}>Check your email</h1>
            <p className="muted" style={{ margin: '6px 0 16px' }}>We sent a sign-in link to <b style={{ color: 'var(--text)' }}>{email.trim().toLowerCase()}</b>.</p>

            <ol className="sent-steps">
              <li><MailOpen size={15} /><span>Open the email from <b>Supabase Auth</b> (check Spam / Promotions too)</span></li>
              <li><MousePointerClick size={15} /><span>Tap <b>“Sign in”</b> — FinPulse opens and signs you in automatically</span></li>
            </ol>
            <p className="small muted" style={{ margin: '0 0 16px' }}>Open the link on the device where you want to use FinPulse. Each link works once.</p>

            {inbox && (
              <a className="btn login-btn" href={inbox.url} target="_blank" rel="noreferrer"><ExternalLink size={16} />Open {inbox.name}</a>
            )}
            <button className="btn ghost login-btn" style={{ marginTop: 10 }} onClick={send} disabled={busy || wait > 0}>
              {busy ? <Loader2 size={16} className="spin" /> : <RotateCw size={16} />}{wait ? `Send again in ${wait}s` : 'Send the link again'}
            </button>

            <div className="row between wrap" style={{ marginTop: 14, gap: 8 }}>
              <button type="button" className="link" onClick={() => { setStep('email'); setShowCode(false); setCode(''); setErr('') }}><ArrowLeft size={14} />Use a different email</button>
              {!showCode && <button type="button" className="link" onClick={() => setShowCode(true)}><KeyRound size={14} />Have a code instead?</button>}
            </div>

            {showCode && (
              <form onSubmit={verify} className="form code-form">
                <label className="field">
                  <span>Code from the email</span>
                  <input inputMode="numeric" autoComplete="one-time-code" autoFocus value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" className="code-input" />
                </label>
                <button className="btn ghost login-btn" disabled={busy} style={{ marginTop: 10 }}>
                  {busy ? <Loader2 size={16} className="spin" /> : <KeyRound size={16} />}Sign in with code
                </button>
              </form>
            )}
          </>
        )}

        {err && <p className="form-error" style={{ marginTop: 14 }}>{err}</p>}
        <p className="small muted row" style={{ gap: 6, marginTop: 22, marginBottom: 0 }}>
          <ShieldCheck size={14} />Your data is private to your account.
        </p>
      </div>
    </div>
  )
}
