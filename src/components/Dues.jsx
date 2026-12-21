import { useMemo, useRef } from 'react'
import { Check, Landmark, Receipt, Sparkles, HandCoins, ArrowDownLeft, BellRing, AlertTriangle, CalendarClock, CheckCircle2 } from 'lucide-react'
import { useData } from '../context/DataContext.jsx'
import { usePrefs } from '../lib/prefs.jsx'
import { dues, monthItems, monthIdx, paymentId, recvState, addReceipt, undoLastReceipt } from '../lib/finance.js'
import { inr, inrShort, fmtDate } from '../lib/format.js'
import { Card, Stat, Empty, Badge, DateChip } from './UI.jsx'

export function useDues() {
  const { data } = useData()
  const { prefs } = usePrefs()
  return useMemo(
    () => dues(data, { days: Number(prefs.dueDays) || 20, includeBills: prefs.dueBills, since: prefs.duesSince }),
    [data, prefs.dueDays, prefs.dueBills, prefs.duesSince]
  )
}

const todayIso = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

function whenText(d) {
  if (d.paid) return `${d.kind === 'payback' ? 'Given back' : d.kind === 'collect' ? 'Received' : 'Paid'}${d.paidOn ? ' on ' + fmtDate(d.paidOn) : ''}`
  if (d.daysLeft < 0) return `${-d.daysLeft} day${d.daysLeft === -1 ? '' : 's'} overdue`
  if (d.daysLeft === 0) return 'Due today'
  if (d.daysLeft === 1) return 'Due tomorrow'
  return `in ${d.daysLeft} days`
}

const ICON = { Loans: Landmark, Expenses: Receipt, OneTime: Sparkles, payback: HandCoins, collect: ArrowDownLeft }

/** One due with a green "paid" checkbox */
// ignore a second click on the same tick for a moment (prevents double toggles)
function useOnce() {
  const t = useRef(0)
  return () => {
    const now = Date.now()
    if (now - t.current < 800) return false
    t.current = now
    return true
  }
}

export function DueRow({ d }) {
  const { save, remove } = useData()
  const once = useOnce()
  const toggle = () => {
    if (!once()) return
    if (d.kind === 'payback') return save('OneTime', { ...d.row, repaid: d.paid ? 'No' : 'Yes', repaidOn: d.paid ? '' : todayIso() })
    if (d.kind === 'collect') return save('Receivables', d.paid ? undoLastReceipt(d.row) : addReceipt(d.row, recvState(d.row).remaining, todayIso()))
    if (d.paid) return remove('Payments', d.payId)
    save('Payments', {
      id: d.payId, sheet: d.sheet, itemId: d.id, name: d.name, dueDate: iso(d.date), amount: Math.round(d.amount), paidOn: todayIso(),
    })
  }
  const Icon = ICON[d.kind === 'payback' || d.kind === 'collect' ? d.kind : d.sheet] || Receipt
  return (
    <div className={`due-row ${d.status}`}>
      <button className={`pay-check ${d.paid ? 'on' : ''}`} onClick={toggle} aria-label={d.paid ? 'Mark as not paid' : 'Mark as paid'} title={d.paid ? 'Paid — click to undo' : 'Mark as paid'}>
        {d.paid && <Check size={16} strokeWidth={3} />}
      </button>
      <DateChip date={d.date} />
      <div className="grow">
        <div className="item-title">{d.name}</div>
        <div className="item-sub row" style={{ gap: 5 }}><Icon size={12} />{d.sub}</div>
      </div>
      <div className="item-right">
        <div className={`item-amount num ${d.kind === 'collect' ? 'pos' : ''}`}>{d.kind === 'collect' ? '+' : ''}{inr(d.amount)}</div>
        <div className={`due-when ${d.status}`}>{whenText(d)}</div>
      </div>
    </div>
  )
}

/** This month's occurrence of a bill / EMI with a paid tick (for the Expenses & Loans pages) */
export function ThisMonthTick({ sheet, item }) {
  const { data, save, remove } = useData()
  const once = useOnce()
  const { prefs } = usePrefs()
  const now = new Date()
  const occ = monthItems(data, monthIdx(now)).find((i) => i.id === item.id && i.sheet === sheet)
  if (!occ) return <span className="muted small">Not due this month</span>
  if (!occ.date) return <span className="muted small" title="Edit and set a due day to get reminders and a paid tick">Set a due day for reminders</span>
  const id = paymentId(item.id, occ.date)
  const paid = data.Payments.find((p) => p.id === id)
  const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const days = Math.round((occ.date - t0) / 86400000)
  const since = prefs.duesSince ? new Date(prefs.duesSince + 'T00:00:00') : null
  const untracked = since && occ.date < since // before reminders started: don't call it overdue
  const toggle = (e) => {
    e.stopPropagation()
    if (!once()) return
    if (paid) return remove('Payments', id)
    save('Payments', { id, sheet, itemId: item.id, name: item.name, dueDate: iso(occ.date), amount: Math.round(occ.amount), paidOn: todayIso() })
  }
  return (
    <span className="month-tick" onClick={(e) => e.stopPropagation()}>
      <button className={`pay-check ${paid ? 'on' : ''}`} style={{ width: 22, height: 22, borderRadius: 7 }} onClick={toggle} title={paid ? 'Paid — click to undo' : 'Mark this month as paid'}>
        {paid && <Check size={14} strokeWidth={3} />}
      </button>
      <span className={`due-when ${paid ? 'paid' : untracked ? '' : days < 0 ? 'overdue' : days === 0 ? 'today' : ''}`} style={{ marginTop: 0 }}>
        {paid ? `Paid ${fmtDate(paid.paidOn || occ.date).slice(0, 6)}` : untracked ? `Was due ${fmtDate(occ.date).slice(0, 6)}` : days < 0 ? `${-days}d overdue` : days === 0 ? 'Due today' : `Due ${fmtDate(occ.date).slice(0, 6)}`}
      </span>
    </span>
  )
}

/** Compact card for the dashboard */
export function DuesCard({ go }) {
  const { prefs } = usePrefs()
  const r = useDues()
  if (!r.list.length) return null
  const show = [...r.open.slice(0, 5)]
  return (
    <Card
      title={r.overdue.length ? `${r.overdue.length} overdue · ${r.open.length} due` : `${r.open.length} due in next ${prefs.dueDays} days`}
      icon={r.overdue.length ? AlertTriangle : BellRing}
      className={r.overdue.length ? 'dues-card dues-alert' : 'dues-card'}
      action={<button className="link" onClick={() => go('Dues')}>All dues →</button>}
    >
      {show.length ? show.map((d) => <DueRow key={d.payId} d={d} />) : <p className="muted small" style={{ margin: 0 }}>Everything in the next {prefs.dueDays} days is paid ✅</p>}
      {r.open.length > 5 && <p className="small muted" style={{ margin: '10px 0 0' }}>+{r.open.length - 5} more · {inr(r.openTotal)} total</p>}
    </Card>
  )
}

/** Full page */
export default function DuesPage({ go }) {
  const { prefs, update } = usePrefs()
  const r = useDues()
  const paid = r.list.filter((d) => d.paid)
  const groups = [
    { key: 'overdue', title: 'Overdue', icon: AlertTriangle, items: r.overdue },
    { key: 'soon', title: `Due in next ${prefs.dueDays} days`, icon: CalendarClock, items: r.open.filter((d) => d.status !== 'overdue') },
    { key: 'paid', title: 'Paid', icon: CheckCircle2, items: paid },
  ]
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Dues & reminders</h1>
          <p className="muted">Tick the green box when you pay. Unticked dues stay as alerts until you do.</p>
        </div>
        <div className="row gap">
          <span className="small muted">Remind me</span>
          <div className="seg">
            {[7, 15, 20, 30].map((n) => (
              <button key={n} className={Number(prefs.dueDays) === n ? 'on' : ''} onClick={() => update({ dueDays: n })}>{n}d</button>
            ))}
          </div>
        </div>
      </div>

      <div className="stats">
        <Stat icon={AlertTriangle} tone={r.overdue.length ? 'neg' : 'pos'} label="Overdue" value={r.overdue.length} sub={r.overdue.length ? inr(r.overdue.reduce((a, d) => a + d.amount, 0)) : 'nothing pending'} />
        <Stat icon={CalendarClock} tone="amber" label={`To pay in ${prefs.dueDays} days`} value={inr(r.openTotal)} sub={`${r.open.filter((d) => d.kind !== 'collect').length} payments${r.collectTotal ? ` · +${inrShort(r.collectTotal)} to collect` : ''}`} />
        <Stat icon={BellRing} tone="blue" label="Due within 3 days" value={r.soon.length} sub={r.soon.length ? r.soon.map((d) => d.name).slice(0, 2).join(', ') : 'none'} />
        <Stat icon={CheckCircle2} tone="pos" label="Marked paid" value={paid.length} sub={inrShort(paid.reduce((a, d) => a + d.amount, 0)) + ' in this window'} />
      </div>

      {!r.list.length && (
        <Card><Empty icon={BellRing} text={`No EMIs${prefs.dueBills ? ' or bills with a due day' : ''} in the next ${prefs.dueDays} days. Add a due day to expenses to track bills here.`} /></Card>
      )}

      {groups.map((g) => g.items.length > 0 && (
        <Card key={g.key} title={`${g.title} · ${g.items.length}`} icon={g.icon} className={g.key === 'overdue' ? 'dues-card dues-alert' : ''}>
          {g.items.map((d) => <DueRow key={d.payId} d={d} />)}
        </Card>
      ))}

      <p className="small muted">
        Showing EMIs{prefs.dueBills ? ', bills with a due day and planned one-time spends' : ''} from {fmtDate(prefs.duesSince)}.
        Change the window, bills and notifications in <button className="link" onClick={() => go('Settings')}>Settings</button>.
      </p>
    </div>
  )
}
