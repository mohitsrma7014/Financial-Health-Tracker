import { useMemo, useState } from 'react'
import {
  PartyPopper, Plus, ArrowLeft, Pencil, Trash2, Wallet, HandCoins, Banknote, Smartphone, CreditCard, Landmark, Check,
  CalendarDays, Target, PieChart as PieIcon, Users, Filter, Receipt, Sparkles, Gift, Cake, Plane, Flame,
} from 'lucide-react'
import { useData } from '../context/DataContext.jsx'
import { eventSummary, isBorrowed, num, receivables } from '../lib/finance.js'
import { ToCollectList } from './Lent.jsx'
import { inr, inrShort, fmtDate } from '../lib/format.js'
import { PALETTE } from '../lib/theme.jsx'
import { Card, Stat, Progress, Badge, Modal, Empty } from '../components/UI.jsx'
import { EntityForm } from '../components/EntityPage.jsx'

const TYPE_ICON = { Festival: Flame, 'Wedding / function': Gift, Birthday: Cake, 'Puja / ceremony': Sparkles, Party: PartyPopper, Trip: Plane, Other: CalendarDays }
const MODE_ICON = { UPI: Smartphone, Cash: Banknote, Card: CreditCard, 'Bank transfer': Landmark, Other: Wallet }
const PHASE_TONE = { Upcoming: 'blue', Ongoing: 'amber', Done: '' }

const todayIso = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const dateRange = (ev) => (ev.endDate && ev.endDate !== ev.startDate ? `${fmtDate(ev.startDate)} – ${fmtDate(ev.endDate)}` : fmtDate(ev.startDate))

function BudgetBar({ s }) {
  return (
    <>
      <Progress value={s.pct} tone={s.over ? 'red' : s.pct > 0.85 ? 'amber' : 'green'} />
      <div className="row between small muted">
        <span>{inr(s.spent)} spent</span>
        <span>{s.hasBudget ? (s.over ? <b className="neg">{inr(-s.left)} over budget</b> : `${inr(s.left)} left of ${inrShort(s.budget)}`) : 'no budget set'}</span>
      </div>
    </>
  )
}

function Breakdown({ rows, total, iconMap }) {
  if (!rows.length) return <p className="muted small" style={{ margin: 0 }}>Nothing yet.</p>
  return (
    <div className="bar-list">
      {rows.map(([k, v], i) => {
        const Icon = iconMap?.[k]
        return (
          <div key={k} className="bar-row">
            <span className="row" style={{ gap: 8, minWidth: 0 }}>
              {Icon ? <Icon size={14} className="muted" /> : <span className="swatch" style={{ background: PALETTE[i % PALETTE.length] }} />}
              <span className="item-title" style={{ fontWeight: 500 }}>{k}</span>
            </span>
            <span className="num"><b>{inr(v)}</b> <span className="muted small">{total ? Math.round((v / total) * 100) : 0}%</span></span>
            <div className="progress"><div className="progress-bar" style={{ width: `${(v / rows[0][1]) * 100}%`, background: PALETTE[i % PALETTE.length] }} /></div>
          </div>
        )
      })}
    </div>
  )
}

function EventDetail({ ev, onBack, onEdit }) {
  const { data, save, remove } = useData()
  const s = useMemo(() => eventSummary(data, ev), [data, ev])
  const [adding, setAdding] = useState(null) // null | {} new | row edit
  const [filter, setFilter] = useState({ category: '', mode: '', source: '' })
  const shown = s.items
    .filter((o) => (!filter.category || (o.category || 'Other') === filter.category) && (!filter.mode || (o.paidVia || 'UPI') === filter.mode)
      && (!filter.source || (filter.source === 'Borrowed' ? isBorrowed(o) : !isBorrowed(o))))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
  const shownTotal = shown.reduce((a, o) => a + num(o.amount), 0)
  const TypeIcon = TYPE_ICON[ev.eventType] || CalendarDays

  const markPerson = (p, repaid) => p.items.forEach((o) => save('OneTime', { ...o, repaid: repaid ? 'Yes' : 'No', repaidOn: repaid ? todayIso() : '' }))
  const chip = (key, value, label) => (
    <button key={value} className={`chip ${filter[key] === value ? 'on' : ''}`} onClick={() => setFilter({ ...filter, [key]: filter[key] === value ? '' : value })}>{label || value}</button>
  )

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <button className="link" onClick={onBack} style={{ marginBottom: 8 }}><ArrowLeft size={15} />All events</button>
          <h1 className="row" style={{ gap: 10 }}><span className="item-avatar save"><TypeIcon size={18} /></span>{ev.name}</h1>
          <p className="muted">{ev.eventType} · {dateRange(ev)} <Badge tone={PHASE_TONE[s.phase]}>{s.phase}</Badge></p>
        </div>
        <div className="row gap">
          <button className="btn ghost" onClick={onEdit}><Pencil size={15} />Edit event</button>
          <button className="btn" onClick={() => setAdding({})}><Plus size={16} />Add expense</button>
        </div>
      </div>

      <Card>
        <div className="row between wrap" style={{ gap: 10 }}>
          <div>
            <div className="muted small">{s.hasBudget ? 'Budget used' : 'Total spent (no budget set)'}</div>
            <div className="hero-big" style={{ color: 'var(--text)', fontSize: 32, margin: '2px 0' }}>{inr(s.spent)}{s.hasBudget && <span className="muted" style={{ fontSize: 16, fontWeight: 600 }}> / {inr(s.budget)}</span>}</div>
          </div>
          {s.hasBudget && <Badge tone={s.over ? 'red' : 'green'}>{s.over ? `Over by ${inr(-s.left)}` : `${Math.round(s.pct * 100)}% used`}</Badge>}
        </div>
        <BudgetBar s={s} />
      </Card>

      <div className="stats">
        <Stat icon={Receipt} tone="amber" label="Expenses" value={s.items.length} sub={`avg ${inrShort(s.items.length ? s.spent / s.items.length : 0)} each`} />
        <Stat icon={Wallet} tone="brand" label="From own money" value={inr(s.own)} />
        <Stat icon={HandCoins} tone="blue" label="Borrowed" value={inr(s.borrowedTotal)} sub={`${s.owe.length} person${s.owe.length === 1 ? '' : 's'}`} />
        <Stat icon={Users} tone={s.toGiveBack ? 'neg' : 'pos'} label="Still to give back" value={inr(s.toGiveBack)} sub={s.toGiveBack ? 'see list below' : 'all settled ✓'} />
      </div>

      {s.owe.length > 0 && (
        <Card title="To give back" icon={HandCoins}>
          {s.owe.map((p) => (
            <div key={p.person} className="due-row">
              <button className={`pay-check ${p.open === 0 ? 'on' : ''}`} onClick={() => markPerson(p, p.open > 0)} title={p.open ? `Mark everything borrowed from ${p.person} as given back` : 'Undo'}>
                {p.open === 0 && <Check size={16} strokeWidth={3} />}
              </button>
              <span className="item-avatar"><Users size={16} /></span>
              <div className="grow">
                <div className="item-title">{p.person}</div>
                <div className="item-sub">{p.items.map((o) => o.name).join(', ')}{p.items.find((o) => o.repayBy && o.repaid !== 'Yes') ? ` · give back by ${fmtDate(p.items.find((o) => o.repayBy && o.repaid !== 'Yes').repayBy)}` : ''}</div>
              </div>
              <div className="item-right">
                <div className="item-amount num">{inr(p.open || p.total)}</div>
                <div className={`due-when ${p.open ? 'overdue' : 'paid'}`}>{p.open ? (p.open < p.total ? `${inr(p.total - p.open)} returned` : 'to give back') : 'Given back ✓'}</div>
              </div>
            </div>
          ))}
        </Card>
      )}

      <ToCollectList groups={receivables(data).groups.filter((g) => g.eventId === ev.id)} />

      <div className="grid-3">
        <Card title="By category" icon={PieIcon}><Breakdown rows={s.byCategory} total={s.spent} /></Card>
        <Card title="By payment mode" icon={Wallet}><Breakdown rows={s.byMode} total={s.spent} iconMap={MODE_ICON} /></Card>
        <Card title="Whose money" icon={HandCoins}>
          <Breakdown rows={[['Own money', s.own], ['Borrowed', s.borrowedTotal]].filter(([, v]) => v > 0)} total={s.spent} />
        </Card>
      </div>

      <Card title={`Expenses · ${shown.length}${shown.length !== s.items.length ? ` of ${s.items.length}` : ''}`} icon={Receipt} action={<b className="num">{inr(shownTotal)}</b>}>
        {s.items.length > 0 && (
          <div className="chips-row">
            <Filter size={14} className="muted" />
            {s.byCategory.map(([k]) => chip('category', k))}
            <span className="chip-sep" />
            {s.byMode.map(([k]) => chip('mode', k))}
            <span className="chip-sep" />
            {chip('source', 'Own', 'Own money')}
            {chip('source', 'Borrowed')}
          </div>
        )}
        {shown.length ? shown.map((o) => {
          const Mode = MODE_ICON[o.paidVia] || Wallet
          return (
            <div key={o.id} className="due-row">
              <span className="item-avatar out"><Mode size={16} /></span>
              <div className="grow">
                <div className="item-title">{o.name}</div>
                <div className="item-sub">{[o.category, o.paidVia || 'UPI', fmtDate(o.date)].filter(Boolean).join(' · ')}</div>
                {isBorrowed(o) && <div style={{ marginTop: 4 }}><Badge tone={o.repaid === 'Yes' ? 'green' : 'amber'}>{o.repaid === 'Yes' ? 'Returned to' : 'Borrowed from'} {o.borrowedFrom || 'someone'}</Badge></div>}
              </div>
              <b className="num" style={{ minWidth: 80, textAlign: 'right' }}>{inr(o.amount)}</b>
              <button className="icon-btn" title="Edit" onClick={() => setAdding(o)}><Pencil size={14} /></button>
              <button className="icon-btn danger" title="Delete" onClick={() => confirm(`Delete "${o.name}"?`) && remove('OneTime', o.id)}><Trash2 size={14} /></button>
            </div>
          )
        }) : <Empty icon={Receipt} text={s.items.length ? 'No expenses match these filters.' : 'No expenses yet. Add what you spend for this event.'} action={!s.items.length && <button className="btn" onClick={() => setAdding({})}><Plus size={16} />Add expense</button>} />}
      </Card>

      {adding && (
        <Modal title={adding.id ? `Edit ${adding.name}` : `Add expense · ${ev.name}`} onClose={() => setAdding(null)} wide>
          <EntityForm
            sheet="OneTime"
            initial={adding.id ? adding : { kind: 'Expense', status: 'Done', eventId: ev.id, date: ev.startDate > todayIso() ? ev.startDate : todayIso() }}
            onDone={() => setAdding(null)}
          />
        </Modal>
      )}
    </div>
  )
}

export default function EventsPage() {
  const { data, remove } = useData()
  const [openId, setOpenId] = useState(null)
  const [editing, setEditing] = useState(null)
  const events = [...data.Events].sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)))
  const sums = useMemo(() => Object.fromEntries(data.Events.map((e) => [e.id, eventSummary(data, e)])), [data])
  const open = data.Events.find((e) => e.id === openId)

  const form = editing && (
    <Modal title={editing.id ? `Edit ${editing.name}` : 'New event'} onClose={() => setEditing(null)}>
      <EntityForm sheet="Events" initial={editing.id ? editing : null} onDone={() => setEditing(null)} />
    </Modal>
  )

  if (open) return <>{<EventDetail ev={open} onBack={() => setOpenId(null)} onEdit={() => setEditing(open)} />}{form}</>

  const all = Object.values(sums)
  const totalOwe = all.reduce((a, s) => a + s.toGiveBack, 0)
  const year = new Date().getFullYear()
  const thisYear = data.Events.filter((e) => String(e.startDate).startsWith(String(year))).reduce((a, e) => a + sums[e.id].spent, 0)

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Events</h1>
          <p className="muted">Festivals, functions and occasions — every expense in one place, with budget and who to give back</p>
        </div>
        <button className="btn" onClick={() => setEditing({})}><Plus size={16} />New event</button>
      </div>

      <div className="stats">
        <Stat icon={PartyPopper} tone="brand" label="Events" value={data.Events.length} sub={`${all.filter((s) => s.phase !== 'Done').length} upcoming / ongoing`} />
        <Stat icon={Receipt} tone="amber" label={`Spent on events in ${year}`} value={inr(thisYear)} />
        <Stat icon={Target} tone="neg" label="Over budget" value={all.filter((s) => s.over).length} sub="events" />
        <Stat icon={HandCoins} tone={totalOwe ? 'neg' : 'pos'} label="Still to give back" value={inr(totalOwe)} sub="borrowed for events" />
      </div>

      {events.length ? (
        <div className="event-grid">
          {events.map((ev) => {
            const s = sums[ev.id]
            const Icon = TYPE_ICON[ev.eventType] || CalendarDays
            return (
              <div key={ev.id} className="card event-card" onClick={() => setOpenId(ev.id)}>
                <div className="row between">
                  <span className="row" style={{ gap: 10, minWidth: 0 }}>
                    <span className="item-avatar save"><Icon size={18} /></span>
                    <span style={{ minWidth: 0 }}>
                      <b className="item-title" style={{ display: 'block' }}>{ev.name}</b>
                      <span className="item-sub" style={{ display: 'block' }}>{dateRange(ev)}</span>
                    </span>
                  </span>
                  <Badge tone={PHASE_TONE[s.phase]}>{s.phase}</Badge>
                </div>
                <BudgetBar s={s} />
                <div className="row between small" style={{ marginTop: 6 }}>
                  <span className="muted">{s.items.length} expense{s.items.length === 1 ? '' : 's'}</span>
                  {s.toGiveBack > 0 ? <span className="neg"><HandCoins size={12} /> {inr(s.toGiveBack)} to give back</span> : s.borrowedTotal > 0 ? <span className="pos">borrowed money returned ✓</span> : null}
                </div>
                <div className="row gap event-actions" onClick={(e) => e.stopPropagation()}>
                  <button className="icon-btn" onClick={() => setEditing(ev)}><Pencil size={14} />Edit</button>
                  <button
                    className="icon-btn danger"
                    onClick={() => confirm(`Delete event "${ev.name}"? Its ${s.items.length} expense(s) are kept as one-time entries.`) && remove('Events', ev.id)}
                  ><Trash2 size={14} />Delete</button>
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <Card>
          <Empty icon={PartyPopper} text="Create an event for a festival, function or occasion, then add its expenses to see the total, budget, payment modes and whom to give back." action={<button className="btn" onClick={() => setEditing({})}><Plus size={16} />New event</button>} />
        </Card>
      )}
      {form}
    </div>
  )
}
