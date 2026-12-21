import { useEffect, useMemo, useState } from 'react'
import { useSocial } from '../context/SocialContext.jsx'
import { ApprovalsCard, YouOweCard } from '../components/SharedSplits.jsx'
import {
  HandCoins, Users, Plus, Link2, Trash2, Pencil, Check, MessageCircle, AlertTriangle, CalendarClock, ArrowDownLeft, Split, UserPlus, X, CheckCheck, Receipt, IndianRupee, Undo2,
} from 'lucide-react'
import { useData } from '../context/DataContext.jsx'
import { receivables, num, parseDate, recvState, addReceipt, undoLastReceipt, allocateFromPerson, withReceipts } from '../lib/finance.js'
import { EXPENSE_CATEGORIES } from '../lib/schemas.js'
import { uid } from '../lib/api.js'
import { inr, inrShort, fmtDate } from '../lib/format.js'
import { Card, Stat, Badge, Modal, Empty, Progress } from '../components/UI.jsx'

const todayIso = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const plusDays = (n) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const r2 = (v) => Math.round(v * 100) / 100

function dueText(r) {
  const st = recvState(r)
  if (st.full) return { t: `Received${r.receivedOn ? ' ' + fmtDate(r.receivedOn).slice(0, 6) : ''}`, c: 'paid' }
  const d = parseDate(r.dueBy)
  const pre = st.partial ? `${inr(st.remaining)} left · ` : ''
  if (!d) return { t: `${pre}no date set`, c: '' }
  const t0 = new Date(); t0.setHours(0, 0, 0, 0)
  const days = Math.round((d - t0) / 86400000)
  if (days < 0) return { t: `${pre}${-days}d overdue`, c: 'overdue' }
  if (days === 0) return { t: `${pre}due today`, c: 'today' }
  return { t: `${pre}by ${fmtDate(r.dueBy).slice(0, 6)}`, c: '' }
}

function waLink(person) {
  const open = person.rows.filter((r) => !recvState(r).full)
  const lines = open.map((r) => {
    const st = recvState(r)
    return `• ${inr(st.remaining)} — ${r.kind === 'Lent' ? 'money I lent' : `your share of ${r.title}`} (${fmtDate(r.date)})${st.partial ? ` [${inr(st.got)} of ${inr(r.amount)} already received]` : ''}`
  })
  const msg = `Hi ${person.name} 👋\nJust a gentle reminder:\n${lines.join('\n')}\nTotal: ${inr(person.open)}\nThanks! 🙂`
  return `https://wa.me/?text=${encodeURIComponent(msg)}`
}

/** Record money received — for one share, or for a person (applied to their oldest shares first) */
function ReceiveForm({ row, person, onDone }) {
  const { save } = useData()
  const open = person ? person.rows.filter((r) => !recvState(r).full) : [row]
  const owed = open.reduce((a, r) => a + recvState(r).remaining, 0)
  const [amt, setAmt] = useState(String(owed))
  const [on, setOn] = useState(todayIso())
  const [busy, setBusy] = useState(false)
  const plan = useMemo(() => allocateFromPerson(open, Number(amt) || 0, on), [amt, on]) // eslint-disable-line react-hooks/exhaustive-deps
  const submit = (e) => {
    e.preventDefault()
    if (busy || !(Number(amt) > 0)) return
    setBusy(true)
    plan.rows.forEach((r) => save('Receivables', r))
    onDone()
  }
  return (
    <form className="form" onSubmit={submit}>
      <p className="muted small" style={{ marginTop: 0 }}>
        {person ? <>{person.name} owes <b>{inr(owed)}</b> in total. Enter what they paid — it fills their oldest shares first.</> : <>{row.person} owes <b>{inr(owed)}</b> for {row.title}{recvState(row).got ? ` (${inr(recvState(row).got)} already received)` : ''}.</>}
      </p>
      <div className="form-grid">
        <label className="field"><span>Amount received (₹)</span><input type="number" step="any" autoFocus value={amt} onChange={(e) => setAmt(e.target.value)} /></label>
        <label className="field"><span>Received on</span><input type="date" value={on} onChange={(e) => setOn(e.target.value)} /></label>
      </div>
      <div className="row gap wrap" style={{ marginBottom: 12 }}>
        <button type="button" className="chip" onClick={() => setAmt(String(owed))}>Full {inr(owed)}</button>
        <button type="button" className="chip" onClick={() => setAmt(String(Math.round(owed / 2)))}>Half {inr(Math.round(owed / 2))}</button>
        {[500, 1000, 2000].filter((v) => v < owed).map((v) => <button type="button" key={v} className="chip" onClick={() => setAmt(String(v))}>{inr(v)}</button>)}
      </div>
      {Number(amt) > 0 && (
        <div className="preview-box">
          {plan.rows.map((r) => {
            const before = recvState(open.find((o) => o.id === r.id))
            const after = recvState(r)
            return <div key={r.id}>{inr(after.got - before.got)} → {r.title}{after.full ? ' · fully paid ✓' : ` · ${inr(after.remaining)} still left`}</div>
          })}
          {plan.extra > 0 && <div className="neg">{inr(plan.extra)} is more than they owe — it won't be recorded.</div>}
        </div>
      )}
      <div className="form-actions">
        <button type="button" className="btn ghost" onClick={onDone}>Cancel</button>
        <button type="submit" className="btn" disabled={busy || !(Number(amt) > 0)}><IndianRupee size={15} />Record payment</button>
      </div>
    </form>
  )
}

/** Add / edit one transaction: money lent, or a bill you paid that others share */
export function SplitForm({ group, onDone }) {
  const { data, save, remove } = useData()
  const { linkable } = useSocial()
  const names = useMemo(() => receivables(data).names, [data])
  const editing = !!group
  const [f, setF] = useState(() =>
    group
      ? {
          groupId: group.groupId, kind: group.kind || 'Split', title: group.title, date: group.date, total: group.total || '', paidVia: group.paidVia || 'UPI',
          dueBy: group.dueBy || '', eventId: group.eventId || '', notes: group.notes || '', includeMe: group.includeMe !== 'No', splitMode: group.splitMode || 'Equal',
          addMyShare: !!group.myShareExpenseId, category: data.OneTime.find((o) => o.id === group.myShareExpenseId)?.category || 'Eating Out',
          people: group.rows.map((r) => ({ name: r.person, amount: r.amount, receipts: recvState(r).list, linkedUser: r.linkedUser || '' })),
        }
      : {
          groupId: uid(), kind: 'Split', title: '', date: todayIso(), total: '', paidVia: 'UPI', dueBy: plusDays(7), eventId: '', notes: '',
          includeMe: true, splitMode: 'Equal', addMyShare: true, category: 'Eating Out', people: [{ name: '', amount: '' }, { name: '', amount: '' }],
        }
  )
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (patch) => setF((x) => ({ ...x, ...patch }))
  const setPerson = (i, patch) => set({ people: f.people.map((p, k) => (k === i ? { ...p, ...patch } : p)) })

  const lent = f.kind === 'Lent'
  const named = f.people.filter((p) => p.name.trim())
  const total = lent ? named.reduce((a, p) => a + num(p.amount), 0) : num(f.total)
  const heads = named.length + (f.includeMe && !lent ? 1 : 0)
  // computed amount per person
  const amounts = f.people.map((p) => {
    if (lent || f.splitMode === 'Custom') return num(p.amount)
    if (!p.name.trim() || !heads) return 0
    return Math.floor((total / heads) * 100) / 100
  })
  const othersTotal = f.people.reduce((a, p, i) => a + (p.name.trim() ? amounts[i] : 0), 0)
  const myShare = lent ? 0 : r2(total - othersTotal)

  const submit = (e) => {
    e.preventDefault()
    if (busy) return
    if (!f.title.trim()) return setErr(lent ? 'Add a note, e.g. "Emergency help" or "Phone repair"' : 'What was it for? e.g. "Dinner at Barbeque Nation"')
    if (!named.length) return setErr('Add at least one person.')
    if (!lent && !total) return setErr('Enter the total amount you paid.')
    if (named.some((p, i) => amounts[f.people.indexOf(p)] <= 0)) return setErr('Each person needs an amount above ₹0.')
    if (!lent && f.splitMode === 'Custom') {
      if (othersTotal > total + 0.5) return setErr(`People's shares (${inr(othersTotal)}) are more than the total (${inr(total)}).`)
      if (!f.includeMe && Math.abs(othersTotal - total) > 0.5) return setErr(`Shares add up to ${inr(othersTotal)} but the total is ${inr(total)}. Fix the amounts or turn on "Include me".`)
    }
    setBusy(true)
    const keep = new Set()
    let i = 0
    f.people.forEach((p, k) => {
      if (!p.name.trim()) return
      const id = `${f.groupId}-p${i++}`
      keep.add(id)
      save('Receivables', withReceipts({
        id, groupId: f.groupId, title: f.title.trim(), kind: f.kind, date: f.date, total: r2(total), myShare, includeMe: f.includeMe && !lent ? 'Yes' : 'No',
        splitMode: lent ? 'Custom' : f.splitMode, person: p.name.trim(), amount: r2(amounts[k]), dueBy: f.dueBy,
        paidVia: f.paidVia, eventId: f.eventId, notes: f.notes, linkedUser: p.linkedUser || '',
        myShareExpenseId: !lent && f.addMyShare && myShare > 0 ? `${f.groupId}-me` : '',
      }, p.receipts || []))
    })
    // people removed while editing
    ;(group?.rows || []).forEach((r) => { if (!keep.has(r.id)) remove('Receivables', r.id) })
    // your own share as an expense
    const meId = `${f.groupId}-me`
    if (!lent && f.addMyShare && myShare > 0) {
      save('OneTime', {
        id: meId, name: `${f.title.trim()} (my share)`, kind: 'Expense', category: f.category, amount: myShare, date: f.date, status: 'Done',
        paidVia: f.paidVia, fundSource: 'Own money', eventId: f.eventId,
      })
    } else if (data.OneTime.some((o) => o.id === meId)) remove('OneTime', meId)
    onDone()
  }

  return (
    <form className="form" onSubmit={submit}>
      <div className="seg" style={{ marginBottom: 14 }}>
        <button type="button" className={!lent ? 'on' : ''} onClick={() => set({ kind: 'Split' })}><Split size={14} style={{ marginRight: 5, verticalAlign: -2 }} />I paid for a group</button>
        <button type="button" className={lent ? 'on' : ''} onClick={() => set({ kind: 'Lent' })}><HandCoins size={14} style={{ marginRight: 5, verticalAlign: -2 }} />I lent money</button>
      </div>
      <div className="form-grid">
        <label className="field full"><span>{lent ? 'What for' : 'What did you pay for'} <em>*</em></span>
          <input value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder={lent ? 'Emergency help / Phone repair' : 'Dinner / Movie tickets / Goa trip hotel'} />
        </label>
        {!lent && (
          <label className="field"><span>Total you paid (₹) <em>*</em></span>
            <input type="number" step="any" value={f.total} onChange={(e) => set({ total: e.target.value })} placeholder="3000" />
          </label>
        )}
        <label className="field"><span>Date</span><input type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} /></label>
        <label className="field"><span>Take back by</span><input type="date" value={f.dueBy} onChange={(e) => set({ dueBy: e.target.value })} /><small>Reminder in Dues until marked received</small></label>
        <label className="field"><span>Paid via</span>
          <select value={f.paidVia} onChange={(e) => set({ paidVia: e.target.value })}>{['UPI', 'Cash', 'Card', 'Bank transfer', 'Other'].map((o) => <option key={o}>{o}</option>)}</select>
        </label>
        {data.Events.length > 0 && (
          <label className="field"><span>Event (optional)</span>
            <select value={f.eventId} onChange={(e) => set({ eventId: e.target.value })}>
              <option value="">— None —</option>
              {data.Events.map((ev) => <option key={ev.id} value={ev.id}>{ev.name}</option>)}
            </select>
          </label>
        )}
      </div>

      {!lent && (
        <div className="row wrap" style={{ gap: 14, marginBottom: 12 }}>
          <div className="seg">
            <button type="button" className={f.splitMode === 'Equal' ? 'on' : ''} onClick={() => set({ splitMode: 'Equal' })}>Split equally</button>
            <button type="button" className={f.splitMode === 'Custom' ? 'on' : ''} onClick={() => set({ splitMode: 'Custom' })}>Custom amounts</button>
          </div>
          <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={f.includeMe} onChange={(e) => set({ includeMe: e.target.checked })} />Include me in the split</label>
        </div>
      )}

      <div className="people-list">
        <div className="row between" style={{ marginBottom: 6 }}>
          <b className="small">{lent ? 'Lent to' : 'Who owes you'}</b>
          <span className="small muted">{named.length} person{named.length === 1 ? '' : 's'}</span>
        </div>
        <datalist id="people-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
        {f.people.map((p, i) => (
          <div key={i} className="person-row">
            <input list="people-names" className="search" style={{ paddingLeft: 12 }} placeholder={`Person ${i + 1}`} value={p.name} onChange={(e) => setPerson(i, { name: e.target.value })} />
            {lent || f.splitMode === 'Custom' ? (
              <input type="number" step="any" className="search" style={{ paddingLeft: 12, width: 130 }} placeholder="₹ amount" value={p.amount} onChange={(e) => setPerson(i, { amount: e.target.value })} />
            ) : (
              <span className="readout" style={{ width: 130, textAlign: 'right' }}>{p.name.trim() ? inr(amounts[i]) : '—'}</span>
            )}
            {linkable.length > 0 && (
              <select className="search link-select" style={{ paddingLeft: 10, width: 150 }} value={p.linkedUser || ''} title="Link to a friend on FinPulse — they see it and can mark it paid"
                onChange={(e) => { const fr = linkable.find((x) => x.id === e.target.value); setPerson(i, { linkedUser: e.target.value, ...(fr && !p.name.trim() ? { name: fr.name } : {}) }) }}>
                <option value="">Not on FinPulse</option>
                {linkable.map((fr) => <option key={fr.id} value={fr.id}>🔗 {fr.name}</option>)}
              </select>
            )}
            {editing && p.receipts?.length > 0 && <Badge tone="green">{inr(p.receipts.reduce((a, x) => a + num(x.amt), 0))} received</Badge>}
            <button type="button" className="icon-btn danger" onClick={() => set({ people: f.people.filter((_, k) => k !== i) })} aria-label="Remove person"><X size={15} /></button>
          </div>
        ))}
        <button type="button" className="link" onClick={() => set({ people: [...f.people, { name: '', amount: '' }] })}><UserPlus size={14} />Add person</button>
        {linkable.length > 0 && <p className="small muted" style={{ margin: '8px 0 0' }}>🔗 Linked friends see their share in FinPulse and can tap “I've paid” — it counts once you approve.</p>}
      </div>

      {total > 0 && named.length > 0 && (
        <div className="preview-box" style={{ marginTop: 12 }}>
          {lent
            ? <>You lent <b>{inr(total)}</b> to {named.map((p) => p.name.trim()).join(', ')}. You'll be reminded{f.dueBy ? ` on ${fmtDate(f.dueBy)}` : ''} until it's back.</>
            : <>Total <b>{inr(total)}</b> · {f.includeMe ? <>your share <b>{inr(myShare)}</b> · </> : null}to collect <b>{inr(othersTotal)}</b> from {named.length} {named.length === 1 ? 'person' : 'people'}
              {f.splitMode === 'Equal' && named.length > 1 ? <> ({inr(amounts[f.people.findIndex((p) => p.name.trim())])} each)</> : null}</>}
        </div>
      )}

      {!lent && myShare > 0 && (
        <div className="row wrap" style={{ gap: 10, marginBottom: 12 }}>
          <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={f.addMyShare} onChange={(e) => set({ addMyShare: e.target.checked })} />Add my share ({inr(myShare)}) to my expenses as</label>
          {f.addMyShare && (
            <select className="search" style={{ paddingLeft: 10, width: 190 }} value={f.category} onChange={(e) => set({ category: e.target.value })}>
              {EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          )}
        </div>
      )}

      <label className="field" style={{ marginBottom: 12 }}><span>Notes</span><input value={f.notes} onChange={(e) => set({ notes: e.target.value })} /></label>
      {err && <p className="form-error">{err}</p>}
      <div className="form-actions">
        <button type="button" className="btn ghost" onClick={onDone}>Cancel</button>
        <button type="submit" className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  )
}

export default function LentPage() {
  const { owedLinked, refresh: refreshSocial } = useSocial()
  useEffect(() => { refreshSocial() }, []) // eslint-disable-line react-hooks/exhaustive-deps -- friends' payments on open
  const { data, save, remove } = useData()
  const r = useMemo(() => receivables(data), [data])
  const [form, setForm] = useState(null) // null | {group?}
  const [view, setView] = useState('Open')
  const [person, setPerson] = useState('')
  const [receiving, setReceiving] = useState(null) // { row } | { person }

  // tick = received in full; ticking a fully received share undoes its last payment
  const toggle = (row) => save('Receivables', recvState(row).full ? undoLastReceipt(row) : addReceipt(row, recvState(row).remaining, todayIso()))
  const allReceived = (p) => allocateFromPerson(p.rows, p.open, todayIso()).rows.forEach((x) => save('Receivables', x))
  const delGroup = (g) => {
    if (!confirm(`Delete "${g.title}" and its ${g.rows.length} share(s)?`)) return
    g.rows.forEach((x) => remove('Receivables', x.id))
    if (g.myShareExpenseId && data.OneTime.some((o) => o.id === g.myShareExpenseId) && confirm('Also delete your share from expenses?')) remove('OneTime', g.myShareExpenseId)
  }

  const groups = r.groups
    .filter((g) => (view === 'Open' ? !g.settled : view === 'Settled' ? g.settled : true))
    .filter((g) => !person || g.rows.some((x) => (x.person || '').trim().toLowerCase() === person.toLowerCase()))
  const peopleOpen = r.people.filter((p) => p.open > 0.5)
  const month = todayIso().slice(0, 7)
  const collectedThisMonth = (data.Receivables || []).reduce((a, x) => a + recvState(x).list.filter((p) => String(p.on).slice(0, 7) === month).reduce((b, p) => b + num(p.amt), 0), 0)

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Lent & splits</h1>
          <p className="muted">Money you lent, and bills you paid that others share — who owes what, and when to take it back</p>
        </div>
        <button className="btn" onClick={() => setForm({})}><Plus size={16} />Add</button>
      </div>

      <div className="stats">
        <Stat icon={ArrowDownLeft} tone="pos" label="To collect" value={inr(r.totalOpen)} sub={`from ${peopleOpen.length} ${peopleOpen.length === 1 ? 'person' : 'people'}`} />
        <Stat icon={AlertTriangle} tone={r.overdue ? 'neg' : 'pos'} label="Overdue" value={inr(r.overdue)} sub={r.overdue ? 'past the take-back date' : 'nothing overdue'} />
        <Stat icon={CheckCheck} tone="blue" label="Collected this month" value={inr(collectedThisMonth)} />
        <Stat icon={Receipt} tone="brand" label="Entries" value={r.groups.length} sub={`${r.groups.filter((g) => !g.settled).length} still open`} />
      </div>

      <ApprovalsCard />
      <YouOweCard />

      {peopleOpen.length > 0 && (
        <Card title="Who owes you" icon={Users} action={person && <button className="link" onClick={() => setPerson('')}>Show everyone</button>}>
          {peopleOpen.map((p) => (
            <div key={p.name} className={`due-row ${person === p.name ? 'selected' : ''}`}>
              <span className="item-avatar in">{p.name.slice(0, 1).toUpperCase()}</span>
              <div className="grow" style={{ cursor: 'pointer' }} onClick={() => setPerson(person === p.name ? '' : p.name)}>
                <div className="item-title">{p.name}</div>
                <div className="item-sub">{p.rows.filter((x) => !recvState(x).full).length} open{p.got ? ` · ${inr(p.got)} received so far` : ''} · {p.overdue ? <span className="neg">{inr(p.overdue)} overdue</span> : p.nextDue ? `next by ${fmtDate(p.nextDue)}` : 'no date set'}</div>
              </div>
              <b className="num pos">{inr(p.open)}</b>
              <button className="icon-btn change-btn" onClick={() => setReceiving({ person: p })} title={`Record money received from ${p.name}`}><IndianRupee size={15} /><span className="only-desktop">Got money</span></button>
              <a className="icon-btn wa" href={waLink(p)} target="_blank" rel="noreferrer" title={`Send ${p.name} a WhatsApp reminder`}><MessageCircle size={15} /><span className="only-desktop">Remind</span></a>
              <button className="icon-btn change-btn" onClick={() => confirm(`Mark everything from ${p.name} (${inr(p.open)}) as received?`) && allReceived(p)} title="Mark all received"><CheckCheck size={15} /><span className="only-desktop">All received</span></button>
            </div>
          ))}
        </Card>
      )}

      <Card
        title={person ? `With ${person}` : 'Entries'}
        icon={Split}
        action={<div className="seg">{['Open', 'Settled', 'All'].map((v) => <button key={v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{v}</button>)}</div>}
      >
        {groups.length ? (
          <div className="split-list">
            {groups.map((g) => {
              const ev = data.Events.find((e) => e.id === g.eventId)
              return (
                <div key={g.groupId} className={`split-card ${g.settled ? 'settled' : ''}`}>
                  <div className="row between wrap" style={{ gap: 8 }}>
                    <div className="row" style={{ gap: 10, minWidth: 0 }}>
                      <span className={`item-avatar ${g.kind === 'Lent' ? 'save' : 'out'}`}>{g.kind === 'Lent' ? <HandCoins size={17} /> : <Split size={17} />}</span>
                      <div style={{ minWidth: 0 }}>
                        <div className="item-title">{g.title}</div>
                        <div className="item-sub">
                          {g.kind === 'Lent' ? 'Lent' : `Paid ${inr(g.total)}${g.includeMe === 'Yes' ? ` · your share ${inr(g.myShare)}` : ''}`} · {fmtDate(g.date)} · {g.paidVia}{ev ? ` · ${ev.name}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="row" style={{ gap: 4 }}>
                      {g.settled ? <Badge tone="green">Settled</Badge> : <Badge tone="amber">{inr(g.open)} to collect</Badge>}
                      <button className="icon-btn" title="Edit" onClick={() => setForm({ group: g })}><Pencil size={14} /></button>
                      <button className="icon-btn danger" title="Delete" onClick={() => delGroup(g)}><Trash2 size={14} /></button>
                    </div>
                  </div>
                  <div className="share-rows">
                    {g.rows.map((x) => {
                      const d = dueText(x)
                      const st = recvState(x)
                      return (
                        <div key={x.id} className={`share-block ${st.full ? 'is-paid' : ''}`}>
                          <div className="share-row">
                            <button className={`pay-check ${st.full ? 'on' : st.partial ? 'part' : ''}`} style={{ width: 22, height: 22, borderRadius: 7 }} onClick={() => toggle(x)} title={st.full ? 'Received — click to undo the last payment' : 'Mark as fully received'}>
                              {st.full && <Check size={14} strokeWidth={3} />}
                            </button>
                            <span className="grow item-title" style={{ fontWeight: 500 }}>
                              {x.person}
                              {x.linkedUser && <span className="linked-tag" title="Linked to their FinPulse account"><Link2 size={10} />{owedLinked[x.id]?.status === 'claimed' ? 'says paid · approve above' : 'FinPulse'}</span>}
                            </span>
                            <span className={`due-when ${d.c}`} style={{ marginTop: 0 }}>{d.t}</span>
                            {!st.full && <button className="icon-btn change-btn" onClick={() => setReceiving({ row: x })} title="Record a part payment"><Plus size={13} />Part</button>}
                            <b className="num" style={{ minWidth: 76, textAlign: 'right' }}>{inr(x.amount)}</b>
                          </div>
                          {st.got > 0 && (
                            <div className="receipts">
                              {!st.full && <Progress value={st.got / num(x.amount)} tone="green" />}
                              <span className="small muted">
                                Received {st.list.map((p) => `${inr(p.amt)} on ${fmtDate(p.on).slice(0, 6)}`).join(', ')}
                              </span>
                              <button className="link small" onClick={() => save('Receivables', undoLastReceipt(x))}><Undo2 size={12} />Undo last</button>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <Empty
            icon={HandCoins}
            text={r.groups.length ? `Nothing ${view.toLowerCase()} here.` : 'Lent someone money, or paid a bill that friends will share? Add it here and get reminded to take it back.'}
            action={!r.groups.length && <button className="btn" onClick={() => setForm({})}><Plus size={16} />Add</button>}
          />
        )}
      </Card>

      {receiving && (
        <Modal title={receiving.person ? `Money received from ${receiving.person.name}` : `Part payment · ${receiving.row.person}`} onClose={() => setReceiving(null)}>
          <ReceiveForm row={receiving.row} person={receiving.person} onDone={() => setReceiving(null)} />
        </Modal>
      )}

      {form && (
        <Modal title={form.group ? `Edit · ${form.group.title}` : 'Lent money / split a bill'} onClose={() => setForm(null)} wide>
          <SplitForm group={form.group} onDone={() => setForm(null)} />
        </Modal>
      )}
    </div>
  )
}

export function ToCollectList({ groups }) {
  if (!groups.length) return null
  return (
    <Card title="To collect for this event" icon={HandCoins}>
      {groups.flatMap((g) => g.rows.filter((x) => !recvState(x).full).map((x) => (
        <div key={x.id} className="share-row">
          <span className="grow"><b>{x.person}</b> <span className="muted small">· {g.title}</span></span>
          <span className={`due-when ${dueText(x).c}`} style={{ marginTop: 0 }}>{dueText(x).t}</span>
          <b className="num pos">{inr(recvState(x).remaining)}</b>
        </div>
      )))}
      {groups.every((g) => g.settled) && <p className="muted small" style={{ margin: 0 }}>Everyone has paid you back ✓</p>}
    </Card>
  )
}
