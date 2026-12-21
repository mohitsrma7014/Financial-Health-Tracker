import { useState } from 'react'
import { Hourglass, ThumbsUp, ThumbsDown, Send, Undo2, HandCoins, Loader2, CheckCheck, Link2 } from 'lucide-react'
import { useData } from '../context/DataContext.jsx'
import { useSocial } from '../context/SocialContext.jsx'
import * as social from '../lib/social.js'
import { addReceipt } from '../lib/finance.js'
import { inr, fmtDate } from '../lib/format.js'
import { Card, Badge } from './UI.jsx'

const todayIso = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const left = (s) => Math.max(0, Math.round((Number(s.amount) - Number(s.got)) * 100) / 100)

/** Friends said they paid you: approve (money received) or reject (not received) */
export function ApprovalsCard() {
  const { toApprove, refresh } = useSocial()
  const { data, save } = useData()
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  if (!toApprove.length) return null

  const decide = async (c, approve) => {
    if (!approve && !confirm(`Tell ${c.debtorName} you have NOT received ${inr(c.claim_amount)}?`)) return
    setBusy(c.id); setErr('')
    try {
      if (approve) {
        const row = data.Receivables.find((r) => r.id === c.record_id)
        if (row) await save('Receivables', addReceipt(row, Number(c.claim_amount), todayIso())) // records the money, then…
      }
      await social.decideClaim(c.id, approve) // …closes the claim
      await refresh()
    } catch (e) { setErr(e.message) } finally { setBusy('') }
  }

  return (
    <Card title={`Waiting for your approval · ${toApprove.length}`} icon={Hourglass} className="approve-card">
      {toApprove.map((c) => (
        <div key={c.id} className="owe-row">
          <div>
            <div className="owe-title">{c.debtorName} says they paid {inr(c.claim_amount)}</div>
            <div className="small muted">
              For “{c.title}” · {fmtDate(c.claimed_at)}{c.claim_note ? ` · note: ${c.claim_note}` : ''}
              {Number(c.claim_amount) < left(c) - 0.5 ? ` · part payment (${inr(left(c))} was left)` : ''}
            </div>
          </div>
          <div className="owe-actions">
            <button className="btn small-btn" disabled={busy === c.id} onClick={() => decide(c, true)}>{busy === c.id ? <Loader2 size={14} className="spin" /> : <ThumbsUp size={14} />}Received</button>
            <button className="btn ghost small-btn danger-btn" disabled={busy === c.id} onClick={() => decide(c, false)}><ThumbsDown size={14} />Not received</button>
          </div>
        </div>
      ))}
      {err && <p className="form-error">{err}</p>}
    </Card>
  )
}

function ClaimForm({ share, onDone }) {
  const { refresh } = useSocial()
  const [amt, setAmt] = useState(String(left(share)))
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const submit = async (e) => {
    e.preventDefault()
    const a = Number(amt)
    if (!(a > 0)) return setErr('Enter the amount you paid.')
    if (a > left(share) + 0.5) return setErr(`Only ${inr(left(share))} is left.`)
    setBusy(true); setErr('')
    try { await social.claimPaid(share.id, a, note.trim()); await refresh(); onDone() } catch (er) { setErr(er.message) } finally { setBusy(false) }
  }
  return (
    <form className="claim-form" onSubmit={submit}>
      <input type="number" step="any" className="search" style={{ paddingLeft: 12 }} value={amt} onChange={(e) => setAmt(e.target.value)} aria-label="Amount paid" />
      <input className="search" style={{ paddingLeft: 12, maxWidth: 220 }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (e.g. GPay, cash)" maxLength={200} />
      <button className="btn small-btn" disabled={busy}>{busy ? <Loader2 size={14} className="spin" /> : <Send size={14} />}Send to {share.ownerName}</button>
      <button type="button" className="btn ghost small-btn" onClick={onDone}>Cancel</button>
      {err && <p className="form-error" style={{ flexBasis: '100%', margin: 0 }}>{err}</p>}
    </form>
  )
}

/** What you owe friends who added you to a split */
export function YouOweCard() {
  const { iOwe, refresh } = useSocial()
  const [claiming, setClaiming] = useState('')
  const [showSettled, setShowSettled] = useState(false)
  const [err, setErr] = useState('')
  if (!iOwe.length) return null
  const open = iOwe.filter((s) => s.status !== 'paid')
  const settled = iOwe.filter((s) => s.status === 'paid')
  const total = open.reduce((a, s) => a + left(s), 0)

  return (
    <Card title={open.length ? `You owe · ${inr(total)}` : 'You owe'} icon={HandCoins}
      action={settled.length > 0 && <button className="link" onClick={() => setShowSettled((v) => !v)}>{showSettled ? 'Hide settled' : `Settled (${settled.length})`}</button>}>
      {!open.length && <p className="muted small" style={{ margin: 0 }}><CheckCheck size={14} style={{ verticalAlign: -2 }} /> All settled — you don't owe anyone.</p>}
      {open.map((s) => {
        const rejected = s.status === 'open' && s.decision === 'rejected'
        return (
          <div key={s.id} className="owe-row">
            <div>
              <div className="owe-title">{inr(left(s))} to {s.ownerName}<span className="linked-tag"><Link2 size={10} />FinPulse</span></div>
              <div className="small muted">
                {s.kind === 'Lent' ? 'Borrowed' : 'Your share of'} “{s.title}” · {fmtDate(s.date)}
                {Number(s.got) > 0 ? ` · ${inr(s.got)} of ${inr(s.amount)} already paid` : ''}
                {s.due_by ? ` · by ${fmtDate(s.due_by)}` : ''}
              </div>
              {s.status === 'claimed' && <div className="small" style={{ marginTop: 4 }}><Badge tone="amber"><Hourglass size={11} /> Waiting for {s.ownerName} to confirm {inr(s.claim_amount)}</Badge></div>}
              {rejected && <div className="small" style={{ marginTop: 4 }}><Badge tone="red">{s.ownerName} said {inr(s.claim_amount)} wasn't received ({fmtDate(s.decided_at)})</Badge></div>}
            </div>
            <div className="owe-actions">
              {s.status === 'claimed'
                ? <button className="btn ghost small-btn" onClick={async () => { try { await social.cancelClaim(s.id); await refresh() } catch (e) { setErr(e.message) } }}><Undo2 size={14} />Undo</button>
                : claiming !== s.id && <button className="btn small-btn" onClick={() => setClaiming(s.id)}><Send size={14} />{rejected ? 'Paid again' : "I've paid"}</button>}
            </div>
            {claiming === s.id && <ClaimForm share={s} onDone={() => setClaiming('')} />}
          </div>
        )
      })}
      {showSettled && settled.map((s) => (
        <div key={s.id} className="owe-row" style={{ opacity: 0.7 }}>
          <div><div className="owe-title">{inr(s.amount)} to {s.ownerName}</div><div className="small muted">“{s.title}” · {fmtDate(s.date)}</div></div>
          <div className="owe-actions"><Badge tone="green">Settled</Badge></div>
        </div>
      ))}
      {err && <p className="form-error">{err}</p>}
    </Card>
  )
}
