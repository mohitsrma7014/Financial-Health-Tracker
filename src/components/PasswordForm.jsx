import { useState } from 'react'
import { Eye, EyeOff, Loader2, KeyRound } from 'lucide-react'
import { supabase } from '../lib/supabase.js'

export const hasPassword = (user) => !!user?.user_metadata?.has_password

/** Set or change the account password (signed-in user) */
export default function PasswordForm({ user, onDone, onCancel }) {
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const save = async (e) => {
    e.preventDefault()
    if (busy) return
    if (pw.length < 8) return setErr('Use at least 8 characters.')
    if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return setErr('Use at least one letter and one number.')
    if (pw !== pw2) return setErr('The two passwords don’t match.')
    setBusy(true); setErr('')
    const { error } = await supabase.auth.updateUser({ password: pw, data: { has_password: true } })
    setBusy(false)
    if (error) {
      const m = error.message || ''
      return setErr(
        /same|different from the old/i.test(m) ? 'That is already your password.'
          : /reauth|recent/i.test(m) ? 'For safety, sign out and sign in again with the email link, then set the password.'
          : /weak|pwned|leaked/i.test(m) ? 'That password is too easy to guess. Try a longer one.'
          : m
      )
    }
    localStorage.setItem('finpulse_login_mode', 'password')
    onDone?.()
  }

  return (
    <form onSubmit={save} className="form" style={{ marginTop: 6 }}>
      <input type="email" autoComplete="username" value={user?.email || ''} readOnly hidden />
      <label className="field">
        <span>New password</span>
        <div className="pw-wrap">
          <input type={show ? 'text' : 'password'} autoComplete="new-password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} placeholder="At least 8 characters" />
          <button type="button" className="pw-eye" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
        </div>
      </label>
      <label className="field" style={{ marginTop: 10 }}>
        <span>Type it again</span>
        <input type={show ? 'text' : 'password'} autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
      </label>
      {err && <p className="form-error" style={{ marginTop: 10 }}>{err}</p>}
      <div className="row gap" style={{ marginTop: 12 }}>
        <button className="btn small-btn" disabled={busy}>{busy ? <Loader2 size={14} className="spin" /> : <KeyRound size={14} />}Save password</button>
        <button type="button" className="btn ghost small-btn" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}
