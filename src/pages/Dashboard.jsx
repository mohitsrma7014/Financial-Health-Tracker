import { useMemo, useState } from 'react'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, PieChart, Pie, Cell, Legend } from 'recharts'
import {
  ArrowDownLeft, ArrowUpRight, Landmark, PiggyBank, Wallet, Scale, CalendarDays, ChevronRight, CheckCircle2, AlertTriangle,
  Lightbulb, TrendingUp, PieChart as PieIcon, MapPin, Plus,
} from 'lucide-react'
import { useData } from '../context/DataContext.jsx'
import { insights, thisMonth, upcoming, num } from '../lib/finance.js'
import { inr, inrShort, fmtDate, pct } from '../lib/format.js'
import { useTheme, SERIES, PALETTE } from '../lib/theme.jsx'
import { Card, Stat, Progress, Empty, Badge, DateChip } from '../components/UI.jsx'
import { ScoreRing } from './Insights.jsx'
import { DuesCard } from '../components/Dues.jsx'
import { usePrefs } from '../lib/prefs.jsx'

export { PALETTE }

const KIND_ICON = { in: ArrowDownLeft, out: ArrowUpRight, emi: Landmark, save: PiggyBank }

export function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="card" style={{ padding: '10px 12px', boxShadow: 'var(--shadow-lg)', fontSize: 12 }}>
      <b style={{ display: 'block', marginBottom: 6 }}>{label}</b>
      {payload.filter((p) => p.value).map((p) => (
        <div key={p.dataKey} className="row gap" style={{ justifyContent: 'space-between', gap: 16 }}>
          <span className="row gap" style={{ gap: 6 }}><span className="swatch" style={{ background: p.color || p.fill }} />{p.name}</span>
          <b className="num">{inr(p.value)}</b>
        </div>
      ))}
    </div>
  )
}

export default function Dashboard({ go, onAdd }) {
  const { data } = useData()
  const { c } = useTheme()
  const ins = useMemo(() => insights(data), [data])
  const { prefs } = usePrefs()
  const tm = useMemo(() => thisMonth(data, new Date(), { since: prefs.duesSince }), [data, prefs.duesSince])
  const next30 = useMemo(() => upcoming(data, 30), [data])
  const next30Open = next30.filter((i) => !i.paid)
  const [range, setRange] = useState(12)
  const { s } = ins
  const proj = ins.proj.slice(0, range)
  const empty = !data.Incomes.length && !data.Expenses.length && !data.Loans.length

  if (empty)
    return (
      <div className="page">
        <div className="page-head"><div><h1>Welcome 👋</h1><p className="muted">Let's set up your money picture.</p></div></div>
        <Card>
          <Empty
            icon={Wallet}
            text="Add your incomes, expenses, EMIs and savings to see where your money goes and how healthy your finances are. Or load sample data from Settings to explore first."
            action={
              <div className="row gap wrap" style={{ justifyContent: 'center' }}>
                <button className="btn" onClick={() => onAdd('Incomes')}><Plus size={16} />Add income</button>
                <button className="btn ghost" onClick={() => go('Settings')}>Load sample data</button>
              </div>
            }
          />
        </Card>
      </div>
    )

  const monthName = new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
  const left = tm.incomeTotal - tm.outTotal
  const pie = Object.entries(s.categories).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)
  const pieTotal = pie.reduce((a, p) => a + p.value, 0)
  const pieTop = pie.slice(0, 7)
  if (pie.length > 7) pieTop.push({ name: 'Others', value: pie.slice(7).reduce((a, p) => a + p.value, 0) })
  const loans = s.loans.filter((l) => !l.closed && !l.invalid)
  const byLoc = {}
  data.Savings.forEach((x) => { const k = x.location || 'Unspecified'; byLoc[k] = (byLoc[k] || 0) + num(x.currentBalance) })
  const locs = Object.entries(byLoc).sort((a, b) => b[1] - a[1])
  const topTip = ins.tips[0]

  // group upcoming by month
  let lastMonth = null

  return (
    <div className="page">
      <div className="page-head only-desktop">
        <div>
          <h1>Good {new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'} 👋</h1>
          <p className="muted">Here's your money at a glance · {fmtDate(new Date())}</p>
        </div>
      </div>

      {/* Hero: this month */}
      <section className="hero">
        <div style={{ position: 'relative', zIndex: 1 }}>
          <div className="hero-label"><CalendarDays size={15} />{monthName} · {tm.daysLeft} days left</div>
          <div className="hero-big">{inr(left)}</div>
          <div className="hero-sub">{left >= 0 ? 'left this month after all bills, EMIs & savings' : 'short this month — outflow is more than income'}</div>
          <div className="hero-flows">
            <div className="hero-flow"><span><ArrowDownLeft size={13} />Income</span><b>{inrShort(tm.incomeTotal)}</b></div>
            <div className="hero-flow"><span><ArrowUpRight size={13} />Spend + EMI</span><b>{inrShort(tm.spendTotal)}</b></div>
            <div className="hero-flow"><span><PiggyBank size={13} />Saving</span><b>{inrShort(tm.saveTotal)}</b></div>
          </div>
          <Progress value={tm.outTotal ? 1 - tm.outPending / tm.outTotal : 0} />
          <div className="hero-sub">{inr(tm.outTotal - tm.outPending)} paid · <b>{inr(tm.outPending)}</b> still to go out{tm.incomePending ? ` · ${inr(tm.incomePending)} income expected` : ''}</div>
        </div>
        <div className="hero-side">
          <ScoreRing score={ins.score} grade={ins.grade} size={104} onDark />
          <div>
            <p><b>Financial health</b></p>
            {topTip && <p style={{ opacity: 0.9 }}>{topTip.length > 120 ? topTip.slice(0, 118) + '…' : topTip}</p>}
            <button className="link" onClick={() => go('Insights')}>See full report <ChevronRight size={14} /></button>
          </div>
        </div>
      </section>

      <DuesCard go={go} />

      {/* KPIs */}
      <div className="stats six">
        <Stat icon={ArrowDownLeft} tone="pos" label="Monthly income" value={inr(s.monthlyIncome)} sub="average incl. variable pay" />
        <Stat icon={ArrowUpRight} tone="amber" label="Expenses" value={inr(s.monthlyExpenses)} sub={`Needs ${inrShort(s.needs)} · Wants ${inrShort(s.wants)}`} />
        <Stat icon={Landmark} tone="neg" label="EMIs" value={inr(s.monthlyEMI)} sub={`${pct(s.monthlyIncome ? s.monthlyEMI / s.monthlyIncome : 0)} of income`} />
        <Stat icon={PiggyBank} tone="brand" label="Saving / investing" value={inr(s.monthlyContrib)} sub="every month" />
        <Stat icon={Wallet} tone={s.surplus >= 0 ? 'pos' : 'neg'} label="Free cash" value={inr(s.surplus)} sub="per month, unallocated" />
        <Stat icon={Scale} tone="blue" label="Net worth" value={inrShort(s.netWorth)} sub={`${inrShort(s.totalSavings)} saved${s.toCollect ? ` + ${inrShort(s.toCollect)} to collect` : ''} − ${inrShort(s.totalDebt)} owed`} />
      </div>

      <div className="grid-main">
        <Card
          title="Cash flow"
          icon={TrendingUp}
          action={
            <div className="seg">
              {[6, 12].map((m) => <button key={m} className={range === m ? 'on' : ''} onClick={() => setRange(m)}>{m}m</button>)}
            </div>
          }
        >
          <ResponsiveContainer width="100%" height={290}>
            <BarChart data={proj} margin={{ left: -8, right: 4, top: 4 }} barGap={2}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={c.grid} />
              <XAxis dataKey="label" fontSize={11} tickLine={false} axisLine={false} stroke={c.axis} />
              <YAxis tickFormatter={inrShort} fontSize={11} width={52} tickLine={false} axisLine={false} stroke={c.axis} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: c.grid, opacity: 0.5 }} />
              <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" iconSize={8} />
              <Bar dataKey="totalIn" name="Income" fill={SERIES.income} radius={[5, 5, 0, 0]} maxBarSize={22} />
              <Bar dataKey="expenses" name="Expenses" stackId="o" fill={SERIES.expense} maxBarSize={22} />
              <Bar dataKey="emi" name="EMIs" stackId="o" fill={SERIES.emi} maxBarSize={22} />
              <Bar dataKey="oneExpense" name="One-time" stackId="o" fill={SERIES.onetime} maxBarSize={22} />
              <Bar dataKey="contrib" name="Savings" stackId="o" fill={SERIES.save} radius={[5, 5, 0, 0]} maxBarSize={22} />
            </BarChart>
          </ResponsiveContainer>
          <div className="row between small muted" style={{ marginTop: 6 }}>
            <span>Free cash over {range} months: <b className={proj[proj.length - 1]?.cum >= 0 ? 'pos' : 'neg'}>{inr(proj[proj.length - 1]?.cum)}</b></span>
            <button className="link" onClick={() => go('Projection')}>Month by month <ChevronRight size={14} /></button>
          </div>
        </Card>

        <Card title="Next 30 days" icon={CalendarDays} action={<Badge tone="brand">{next30Open.length} to come{next30.length > next30Open.length ? ` · ${next30.length - next30Open.length} paid` : ''}</Badge>}>
          {next30.length ? (
            <ul className="timeline-list" style={{ maxHeight: 360, overflowY: 'auto' }}>
              {next30.map((i, k) => {
                const m = i.date.getMonth()
                const sep = m !== lastMonth
                lastMonth = m
                const Icon = KIND_ICON[i.kind]
                return (
                  <li key={k} style={{ display: 'contents' }}>
                    {sep && k > 0 && <div className="month-sep">{i.date.toLocaleDateString('en-IN', { month: 'long' })}</div>}
                    <div className={`tl-item ${i.paid ? 'is-paid' : ''}`}>
                      <DateChip date={i.date} />
                      <div className="grow">
                        <div className="item-title">{i.name}</div>
                        <div className="item-sub row gap" style={{ gap: 5 }}><Icon size={12} />{i.sub}</div>
                      </div>
                      <div className="item-right">
                        <b className={`num ${i.kind === 'in' ? 'pos' : ''}`}>{i.kind === 'in' ? '+' : '−'}{inrShort(i.amount)}</b>
                        {i.paid && <div className="due-when paid">✓ Paid</div>}
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          ) : <Empty text="Nothing scheduled with a date in the next 30 days." />}
        </Card>
      </div>

      <div className="grid-3">
        <Card title="Where money goes" icon={PieIcon} className="span-2">
          {pie.length ? (
            <div className="donut-wrap">
              <div className="donut-center">
                <ResponsiveContainer width="100%" height={170}>
                  <PieChart>
                    <Pie data={pieTop} dataKey="value" nameKey="name" innerRadius={56} outerRadius={80} paddingAngle={2} stroke="none" isAnimationActive={false}>
                      {pieTop.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="donut-label"><div><b>{inrShort(pieTotal)}</b><small>per month</small></div></div>
              </div>
              <div className="bar-list">
                {pieTop.slice(0, 6).map((p, i) => (
                  <div key={p.name} className="bar-row">
                    <span className="row gap" style={{ gap: 8, minWidth: 0 }}><span className="swatch" style={{ background: PALETTE[i % PALETTE.length] }} /><span className="item-title" style={{ fontWeight: 500 }}>{p.name}</span></span>
                    <span className="num"><b>{inrShort(p.value)}</b> <span className="muted small">{pct(p.value / pieTotal)}</span></span>
                    <div className="progress"><div className="progress-bar" style={{ width: `${(p.value / pie[0].value) * 100}%`, background: PALETTE[i % PALETTE.length] }} /></div>
                  </div>
                ))}
              </div>
            </div>
          ) : <Empty text="No expenses yet." />}
        </Card>

        <Card title="Running loans" icon={Landmark} action={<button className="link" onClick={() => go('Loans')}>All <ChevronRight size={14} /></button>}>
          {loans.length ? loans.map((l) => (
            <div key={l.id} className="loan-mini">
              <div className="row between"><b>{l.name}</b><span className="num">{inr(l.emi)}<span className="muted small">/mo</span></span></div>
              <Progress value={l.progress} tone="green" />
              <div className="row between small muted">
                <span>{l.paid}/{l.tenure} paid · next {fmtDate(l.nextDate)}</span>
                <span>{l.remaining} left</span>
              </div>
            </div>
          )) : <Empty text="No running loans 🎉" />}
        </Card>

        <Card title="Savings by place" icon={MapPin} action={<button className="link" onClick={() => go('Savings')}>All <ChevronRight size={14} /></button>}>
          {locs.length ? (
            <ul className="legend-list">
              {locs.map(([k, v], i) => (
                <li key={k}>
                  <span className="swatch" style={{ background: PALETTE[i % PALETTE.length] }} />
                  <span className="grow">{k}</span>
                  <b className="num">{inr(v)}</b>
                </li>
              ))}
              <li className="total"><span className="grow">Total · {inrShort(s.liquidSavings)} liquid</span><b className="num">{inr(s.totalSavings)}</b></li>
            </ul>
          ) : <Empty text="No savings recorded yet." />}
        </Card>
      </div>

      <div className="grid-3">
        <Card title="What's going well" icon={CheckCircle2}>
          <ul className="tip-list">{ins.positives.slice(0, 4).map((t, i) => <li key={i}><CheckCircle2 size={16} className="pos" />{t}</li>)}</ul>
          {!ins.positives.length && <p className="muted small">Add more data to see positives.</p>}
        </Card>
        <Card title="Needs attention" icon={AlertTriangle}>
          <ul className="tip-list">{ins.negatives.slice(0, 4).map((t, i) => <li key={i}><AlertTriangle size={16} className="neg" />{t}</li>)}</ul>
          {!ins.negatives.length && <p className="muted small">No red flags 👏</p>}
        </Card>
        <Card title="Do next" icon={Lightbulb} action={<button className="link" onClick={() => go('Insights')}>All <ChevronRight size={14} /></button>}>
          <ul className="tip-list">{ins.tips.slice(0, 4).map((t, i) => <li key={i}><Lightbulb size={16} style={{ color: 'var(--brand)' }} />{t}</li>)}</ul>
        </Card>
      </div>
    </div>
  )
}
