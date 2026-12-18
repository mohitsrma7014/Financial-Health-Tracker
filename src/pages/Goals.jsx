import { useMemo, useState } from 'react'
import { Target, CheckCircle2, AlertTriangle, CalendarClock, Wallet, ShieldCheck, Lightbulb, Calculator, PartyPopper, ShoppingBag, Plane, Siren, GraduationCap, Home, Sparkles } from 'lucide-react'
import EntityPage from '../components/EntityPage.jsx'
import { useData } from '../context/DataContext.jsx'
import { planGoals, GOAL_TYPES } from '../lib/finance.js'
import { inr, inrShort, fmtDate } from '../lib/format.js'
import { Card, Stat, Progress, Badge } from '../components/UI.jsx'
import { uid } from '../lib/api.js'

const TYPE_ICON = { Purchase: ShoppingBag, 'Occasion / event': PartyPopper, Travel: Plane, 'Emergency / urgent': Siren, Education: GraduationCap, 'Home / vehicle': Home, Other: Sparkles }
const TONE = { 'On track': 'green', Funded: 'green', 'Uses savings': 'blue', 'Uses emergency fund': 'amber', Short: 'red' }
const LABEL = { 'On track': 'On track', Funded: 'Funded', 'Uses savings': 'Possible with savings', 'Uses emergency fund': 'Uses emergency fund', Short: 'Not by this date' }

const todayIso = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Funding breakdown + advice for one goal */
export function GoalAnalysis({ r }) {
  if (!r) return <p className="muted small">Mark the goal Active to see its plan.</p>
  const parts = [
    ['Already set aside', r.saved, 'var(--green)'],
    ['From free cash', r.fromFree, 'var(--brand)'],
    ['From spare savings', r.fromSpare, 'var(--blue)'],
    ['From emergency fund', r.fromReserve, 'var(--amber)'],
    ['Short', r.shortfall, 'var(--red)'],
  ].filter(([, v]) => v > 0.5)
  return (
    <div className="goal-analysis">
      <div className="stacked-bar">
        {parts.map(([k, v, c]) => <div key={k} title={`${k}: ${inr(v)}`} style={{ width: `${(v / (r.target || 1)) * 100}%`, background: c }} />)}
      </div>
      <div className="row wrap" style={{ gap: '6px 16px', margin: '8px 0 14px' }}>
        {parts.map(([k, v, c]) => <span key={k} className="small row" style={{ gap: 6 }}><span className="swatch" style={{ background: c }} />{k} <b>{inr(v)}</b></span>)}
      </div>
      <div className="kv" style={{ marginBottom: 14 }}>
        <div><span>Needed by</span>{fmtDate(r.date)} · {r.months} month{r.months > 1 ? 's' : ''}</div>
        <div><span>Set aside per month</span>{r.need ? inr(Math.ceil(r.perMonth)) : '—'}</div>
        {r.earliest && <div><span>Earliest possible</span>{r.earliest.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</div>}
        <div><span>Still needed</span>{inr(r.need)}</div>
      </div>
      <b className="row" style={{ gap: 6, marginBottom: 8 }}><Lightbulb size={15} style={{ color: 'var(--brand)' }} />{r.ok ? 'Your plan' : 'How to make it happen'}</b>
      <ul className="tip-list">{r.tips.map((t, i) => <li key={i}>{r.ok ? <CheckCircle2 size={15} className="pos" /> : <span className="tip-num">{i === 0 ? '!' : i}</span>}{t}</li>)}</ul>
    </div>
  )
}

function AffordCheck({ onSave }) {
  const { data } = useData()
  const [f, setF] = useState({ name: '', targetAmount: '', targetDate: todayIso(), goalType: 'Purchase', fundFrom: 'Free cash + spare savings' })
  const amt = Number(f.targetAmount)
  const r = useMemo(() => {
    if (!amt) return null
    return planGoals(data, new Date(), { extra: { id: '__check', priority: 'Low', ...f, name: f.name || 'This' } }).results.__check
  }, [data, f, amt])
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  return (
    <Card title="Can I afford it?" icon={Calculator} className="afford">
      <div className="afford-form">
        <label className="field"><span>What</span><input placeholder="e.g. New phone" value={f.name} onChange={set('name')} /></label>
        <label className="field"><span>Amount (₹)</span><input type="number" placeholder="25000" value={f.targetAmount} onChange={set('targetAmount')} /></label>
        <label className="field"><span>When</span><input type="date" value={f.targetDate} onChange={set('targetDate')} /></label>
        <label className="field"><span>Type</span><select value={f.goalType} onChange={set('goalType')}>{GOAL_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
      </div>
      {r ? (
        <div className={`verdict ${r.ok ? (r.fromReserve ? 'warn' : 'yes') : 'no'}`}>
          <div className="row between wrap" style={{ gap: 10 }}>
            <b className="row" style={{ gap: 8 }}>
              {r.ok ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
              {r.ok
                ? r.fromReserve ? `Possible, but it uses ${inr(r.fromReserve)} of your emergency fund` : `Yes — you can afford ${inr(amt)} by ${fmtDate(r.date)}`
                : `Not by ${fmtDate(r.date)} — short by ${inr(r.shortfall)}`}
            </b>
            <button className="btn small-btn" onClick={() => { onSave({ ...f, id: uid(), name: f.name || 'New goal', targetAmount: amt }); setF({ ...f, name: '', targetAmount: '' }) }}>Save as goal</button>
          </div>
          <p className="small" style={{ margin: '6px 0 0' }}>Checked after your existing goals, keeping a 3-month emergency reserve{f.goalType === 'Emergency / urgent' ? ' (emergencies may use it)' : ''}.</p>
          <ul className="tip-list" style={{ marginTop: 10 }}>{r.tips.slice(0, 5).map((t, i) => <li key={i}><Lightbulb size={15} />{t}</li>)}</ul>
        </div>
      ) : <p className="muted small" style={{ margin: 0 }}>Type an amount to instantly see if you can pay for it — before you buy or commit.</p>}
    </Card>
  )
}

export default function GoalsPage() {
  const { data, save } = useData()
  const plan = useMemo(() => planGoals(data), [data])
  const active = plan.list
  const onTrack = active.filter((r) => r.ok).length
  const byId = plan.results

  return (
    <EntityPage
      sheet="Goals"
      title="Goals & planning"
      subtitle="Purchases, occasions, trips or emergencies — see if you can make it by the date, and how"
      addLabel="Add goal"
      sortBy={(a, b) => String(a.targetDate).localeCompare(String(b.targetDate))}
      top={
        <>
          <AffordCheck onSave={(g) => save('Goals', { priority: 'Medium', status: 'Active', savedSoFar: 0, ...g })} />
          <div className="stats">
            <Stat icon={Target} tone="brand" label="Active goals" value={active.length} sub={`${onTrack} achievable on time`} />
            <Stat icon={Wallet} tone="amber" label="Still needed" value={inr(plan.totalNeed)} sub="across active goals" />
            <Stat icon={CalendarClock} tone="blue" label="Set aside per month" value={inr(plan.monthlySetAside)} sub={`of ~${inrShort(plan.avgFree)}/mo free cash`} />
            <Stat icon={ShieldCheck} tone="pos" label="Emergency reserve kept" value={inr(plan.reserve)} sub={`spare savings left ${inrShort(plan.spareLeft)}`} />
          </div>
        </>
      }
      extraColumns={[
        { label: 'Status', render: (g) => { const r = byId[g.id]; return r ? <Badge tone={TONE[r.status]}>{LABEL[r.status]}</Badge> : <Badge>{g.status}</Badge> } },
        { label: 'Per month', render: (g) => { const r = byId[g.id]; return r && r.need ? inr(Math.ceil(r.perMonth)) : '—' } },
        { label: 'Funded by date', render: (g) => { const r = byId[g.id]; return r ? <div style={{ minWidth: 120 }}><Progress value={r.fundedPct} tone={r.ok ? 'green' : 'red'} /><small className="muted">{Math.round(r.fundedPct * 100)}%{r.earliest ? ` · full by ${r.earliest.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })}` : ''}</small></div> : '—' } },
      ]}
      detail={(g) => <GoalAnalysis r={byId[g.id]} />}
      card={(g) => {
        const r = byId[g.id]
        return {
          icon: TYPE_ICON[g.goalType] || Target, tone: r ? (r.ok ? 'in' : 'emi') : '', title: g.name,
          subtitle: `${g.goalType || 'Goal'} · by ${fmtDate(g.targetDate)}`,
          amount: inr(g.targetAmount), note: r && r.need ? `${inr(Math.ceil(r.perMonth))}/mo` : g.status,
          chips: [r ? <Badge tone={TONE[r.status]}>{LABEL[r.status]}</Badge> : <Badge>{g.status}</Badge>, g.priority && <Badge>{g.priority} priority</Badge>].filter(Boolean),
        }
      }}
    />
  )
}
