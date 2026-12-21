import { useEffect, useMemo, useState } from 'react'
import { Users, UserPlus, Home, Link2, Copy, MessageCircle, Share2, Trash2, LogOut, Crown, Loader2, Check, Pencil, RefreshCw } from 'lucide-react'
import { useSocial } from '../context/SocialContext.jsx'
import { useAuth } from '../context/AuthGate.jsx'
import * as social from '../lib/social.js'
import { monthlyEquivalent, monthIdx, loanInfo, num } from '../lib/finance.js'
import { inr, fmtDate } from '../lib/format.js'
import { Card, Badge, Empty, Stat } from '../components/UI.jsx'

/** Make an invite link and offer copy / WhatsApp / share */
export function InviteBox({ kind, household, label }) {
  const { me } = useSocial()
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState(false)
  const make = async () => {
    setBusy(true); setErr('')
    try { setUrl(await social.createInvite(kind, household?.id)) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const text = kind === 'household'
    ? `${me?.name || 'I'} invited you to join "${household?.name}" on FinPulse — we can see the expenses, EMIs and goals we share. Join here (link works for 7 days): ${url}`
    : `${me?.name || 'I'} invited you to FinPulse so we can split bills — you'll see what's pending and can mark it paid. Join here (link works for 7 days): ${url}`
  const copy = async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { prompt('Copy this link:', url) } }
  if (!url) {
    return (
      <div>
        <button className="btn small-btn" onClick={make} disabled={busy}>{busy ? <Loader2 size={14} className="spin" /> : <Link2 size={14} />}{label}</button>
        {err && <p className="form-error" style={{ marginTop: 8 }}>{err}</p>}
      </div>
    )
  }
  return (
    <div className="invite-box">
      <div className="invite-url" title={url}>{url}</div>
      <div className="row gap wrap" style={{ marginTop: 8 }}>
        <button className="btn small-btn" onClick={copy}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? 'Copied' : 'Copy link'}</button>
        <a className="btn ghost small-btn" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"><MessageCircle size={14} />WhatsApp</a>
        {navigator.share && <button className="btn ghost small-btn" onClick={() => navigator.share({ title: 'FinPulse invite', text, url }).catch(() => {})}><Share2 size={14} />Share</button>}
      </div>
      <p className="small muted" style={{ margin: '8px 0 0' }}>Works for 7 days. Anyone with this link can join, so send it only to the right people.</p>
    </div>
  )
}

const FREQ_TXT = (r) => (r.frequency && r.frequency !== 'Monthly' ? ` · ${r.frequency.toLowerCase()}` : '/mo')
function describe(sheet, d) {
  switch (sheet) {
    case 'Loans': { let e = 0; try { e = loanInfo(d).emi } catch { e = num(d.emi) } return { label: 'EMI', amount: `${inr(e)}/mo` } }
    case 'Goals': return { label: 'Goal', amount: `${inr(d.targetAmount)}${d.targetDate ? ' by ' + fmtDate(d.targetDate).slice(3) : ''}` }
    case 'Events': return { label: 'Event', amount: d.budget ? `budget ${inr(d.budget)}` : d.date ? fmtDate(d.date) : '' }
    case 'OneTime': return { label: d.kind === 'Income' ? 'One-time income' : 'One-time', amount: `${inr(d.amount)}${d.date ? ' · ' + fmtDate(d.date) : ''}` }
    case 'Incomes': return { label: 'Income', amount: `${inr(d.amount)}${FREQ_TXT(d)}` }
    case 'Savings': return { label: 'Saving', amount: `${inr(d.amount)}${FREQ_TXT(d)}` }
    default: return { label: 'Expense', amount: `${inr(d.amount)}${FREQ_TXT(d)}` }
  }
}

function HouseholdCard({ h, myId, onChanged }) {
  const [items, setItems] = useState(null)
  const [err, setErr] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(h.name)
  const owner = h.owner === myId
  const load = () => social.householdItems(h.id).then(setItems).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [h.id, h.members.length]) // eslint-disable-line react-hooks/exhaustive-deps

  const idx = monthIdx(new Date())
  const byMember = useMemo(() => {
    const g = {}
    ;(items || []).forEach((it) => { (g[it.owner] = g[it.owner] || []).push(it) })
    return g
  }, [items])
  const totals = useMemo(() => {
    let spend = 0, emi = 0, goals = 0
    ;(items || []).forEach(({ sheet, data: d }) => {
      try {
        if (sheet === 'Expenses') spend += monthlyEquivalent(d, idx)
        if (sheet === 'Loans') { const li = loanInfo(d); if (!li.closed && !li.invalid) emi += li.emi || 0 }
        if (sheet === 'Goals') goals += num(d.targetAmount)
      } catch { /* skip odd rows */ }
    })
    return { spend, emi, goals }
  }, [items, idx])

  const act = async (fn, okMsg) => { try { await fn(); onChanged(okMsg) } catch (e) { setErr(e.message) } }

  return (
    <Card
      title={renaming ? null : h.name}
      icon={Home}
      action={
        <span className="row gap">
          {owner && !renaming && <button className="icon-btn" title="Rename" onClick={() => setRenaming(true)}><Pencil size={15} /></button>}
          <button className="icon-btn" title="Refresh" onClick={load}><RefreshCw size={15} /></button>
        </span>
      }
    >
      {renaming && (
        <form className="row gap" style={{ marginBottom: 12 }} onSubmit={(e) => { e.preventDefault(); if (name.trim()) act(() => social.renameHousehold(h.id, name), 'Household renamed.').then(() => setRenaming(false)) }}>
          <input className="search" style={{ paddingLeft: 12 }} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus />
          <button className="btn small-btn">Save</button>
          <button type="button" className="btn ghost small-btn" onClick={() => { setRenaming(false); setName(h.name) }}>Cancel</button>
        </form>
      )}
      <div className="stats compact">
        <Stat label="Shared monthly spend" value={inr(totals.spend)} tone="out" />
        <Stat label="Shared EMIs" value={`${inr(totals.emi)}/mo`} tone="emi" />
        <Stat label="Shared goals" value={inr(totals.goals)} tone="save" />
      </div>

      <div className="small muted" style={{ marginBottom: 6 }}>{h.members.length} member{h.members.length > 1 ? 's' : ''}</div>
      {h.members.map((m) => {
        const mine = byMember[m.id] || []
        return (
          <div key={m.id} className="member-block">
            <div className="toggle-row" style={{ borderBottom: 0, paddingBottom: 4 }}>
              <div>
                <b>{m.name}{m.id === myId ? ' (you)' : ''} {m.role === 'owner' && <Crown size={13} style={{ verticalAlign: -1, color: 'var(--amber)' }} />}</b>
                <span className="small muted">{m.email} · {mine.length ? `${mine.length} shared entr${mine.length > 1 ? 'ies' : 'y'}` : 'nothing shared yet'}</span>
              </div>
              {owner && m.id !== myId && (
                <button className="btn ghost small-btn danger-btn" onClick={() => confirm(`Remove ${m.name} from ${h.name}? Their shared entries will disappear from this household.`) && act(() => social.removeMember(h.id, m.id), `${m.name} removed.`)}><Trash2 size={13} />Remove</button>
              )}
            </div>
            {mine.length > 0 && (
              <div className="shared-list">
                {mine.sort((a, b) => a.sheet.localeCompare(b.sheet)).map((it) => {
                  const d = describe(it.sheet, it.data)
                  return (
                    <div key={it.id} className="shared-item">
                      <Badge>{d.label}</Badge>
                      <span className="shared-name">{it.data.name || it.data.title || 'Untitled'}</span>
                      <span className="shared-amt">{d.amount}</span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}
      {items && !items.length && (
        <p className="small muted" style={{ margin: '6px 0 12px' }}>Nothing shared yet. Open any expense, loan, goal or saving → Edit → <b>Share with household</b> → <b>{h.name}</b>.</p>
      )}

      <div className="toggle-row" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div><b>Invite someone to {h.name}</b><span className="small muted">They see only entries members choose to share — never your private data</span></div>
        <div style={{ flexBasis: '100%' }}><InviteBox kind="household" household={h} label="Create invite link" /></div>
      </div>
      <div className="row gap" style={{ marginTop: 12 }}>
        {owner
          ? <button className="btn ghost small-btn danger-btn" onClick={() => {
              const t = prompt(`Delete "${h.name}" for everyone? Shared copies are removed (everyone keeps their own entries). Type DELETE to confirm.`)
              if (t === 'DELETE') act(() => social.deleteHousehold(h.id), 'Household deleted.')
            }}><Trash2 size={14} />Delete household</button>
          : <button className="btn ghost small-btn danger-btn" onClick={() => confirm(`Leave ${h.name}? Your shared entries will be removed from it (they stay in your own account).`) && act(() => social.leaveHousehold(h.id), `You left ${h.name}.`)}><LogOut size={14} />Leave</button>}
      </div>
      {err && <p className="form-error" style={{ marginTop: 10 }}>{err}</p>}
    </Card>
  )
}

export default function PeoplePage() {
  const s = useSocial()
  const { user } = useAuth()
  const [msg, setMsg] = useState('')
  const [name, setName] = useState('')
  const [newHome, setNewHome] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (s.me?.name != null) setName(s.me.name) }, [s.me?.name])
  useEffect(() => { s.refresh() }, []) // eslint-disable-line react-hooks/exhaustive-deps -- fresh members / friends on open

  const changed = (m) => { setMsg(m ? `✅ ${m}` : ''); s.refresh() }
  const fail = (e) => setMsg(`❌ ${e.message}`)

  if (!s.enabled) return <Empty icon={Users} text="Family & friends needs a cloud account (Supabase)." />

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Family & friends</h1><p className="muted">Split bills with friends on FinPulse and share chosen entries with your household. Everything else stays private.</p></div>
      </div>
      {s.error && <div className="note-box">{s.error}</div>}
      {msg && <div className={msg.startsWith('❌') ? 'note-box' : 'preview-box'}>{msg}</div>}

      <div className="grid-2">
        <Card title="You" icon={Users}>
          <form className="toggle-row" onSubmit={async (e) => { e.preventDefault(); if (!name.trim()) return; try { await social.setMyName(name); changed('Name saved.') } catch (er) { fail(er) } }}>
            <div style={{ flex: 1 }}>
              <b>Your name</b><span className="small muted">What friends and family see · {user?.email}</span>
              <input className="search" style={{ paddingLeft: 12, marginTop: 8, maxWidth: 320 }} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="e.g. Mohit" />
            </div>
            <button className="btn ghost small-btn" disabled={!name.trim() || name === s.me?.name}>Save</button>
          </form>
          <div className="toggle-row" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div><b>Invite a friend</b><span className="small muted">Then link them in a split — they see what they owe and tap “I've paid”; you approve it</span></div>
            <div style={{ flexBasis: '100%' }}><InviteBox kind="friend" label="Create friend invite link" /></div>
          </div>
        </Card>

        <Card title={`Friends${s.friends.length ? ` · ${s.friends.length}` : ''}`} icon={UserPlus}>
          {!s.ready ? <p className="muted"><Loader2 size={14} className="spin" /> Loading…</p>
            : !s.friends.length ? <p className="muted small" style={{ margin: 0 }}>No friends yet. Create an invite link and send it on WhatsApp.</p>
            : s.friends.map((f) => (
              <div key={f.id} className="toggle-row">
                <div><b>{f.name}</b><span className="small muted">{f.email} · since {fmtDate(f.since)}</span></div>
                <button className="btn ghost small-btn danger-btn" onClick={() => confirm(`Remove ${f.name} from friends? Existing linked splits stay, but you can't link new ones.`) && social.removeFriend(f.id).then(() => changed(`${f.name} removed.`), fail)}><Trash2 size={13} />Remove</button>
              </div>
            ))}
        </Card>
      </div>

      <h2 className="section-title"><Home size={18} />Households</h2>
      {s.households.map((h) => <HouseholdCard key={h.id} h={h} myId={user?.id} onChanged={changed} />)}
      <Card>
        <form className="row gap wrap" onSubmit={async (e) => {
          e.preventDefault(); if (!newHome.trim() || busy) return
          setBusy(true)
          try { await social.createHousehold(newHome); setNewHome(''); changed(`Household "${newHome.trim()}" created. Now invite your family.`) } catch (er) { fail(er) } finally { setBusy(false) }
        }}>
          <div style={{ flex: '1 1 240px' }}>
            <b>{s.households.length ? 'Create another household' : 'Create a household'}</b>
            <p className="small muted" style={{ margin: '2px 0 8px' }}>e.g. your family. Members only see entries someone ticks “Share with household”.</p>
            <input className="search" style={{ paddingLeft: 12 }} value={newHome} onChange={(e) => setNewHome(e.target.value)} maxLength={60} placeholder="Sharma family" />
          </div>
          <button className="btn" disabled={busy || !newHome.trim()} style={{ alignSelf: 'flex-end' }}>{busy ? <Loader2 size={15} className="spin" /> : <Home size={15} />}Create</button>
        </form>
      </Card>
    </div>
  )
}

