import { useMemo } from 'react'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend, CartesianGrid, PieChart, Pie, Cell } from 'recharts'
import { useData } from '../context/DataContext.jsx'
import { insights, thisMonth } from '../lib/finance.js'
import { inr, inrShort, fmtDate, pct } from '../lib/format.js'
import { Card, Stat, Progress, Empty, Badge } from '../components/UI.jsx'
import { ScoreRing } from './Insights.jsx'

export const PALETTE = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316', '#64748b', '#84cc16', '#06b6d4']

export default function Dashboard({ go }) {
  const { data } = useData()
  const ins = useMemo(() => insights(data), [data])
  const tm = useMemo(() => thisMonth(data), [data])
  const { s, proj } = ins
  const empty = !data.Incomes.length && !data.Expenses.length && !data.Loans.length

  if (empty)
    return (
      <div className="page">
        <h1>Welcome 👋</h1>
        <Card>
          <Empty
            text="Add your incomes, expenses, EMIs and savings to see your financial picture. Or load sample data from Settings to explore."
            action={
              <div className="row gap">
                <button className="btn" onClick={() => go('Incomes')}>Add income</button>
                <button className="btn ghost" onClick={() => go('Settings')}>Settings</button>
              </div>
            }
          />
        </Card>
      </div>
    )

  const pie = Object.entries(s.categories).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)
  const monthName = new Date().toLocaleDateString('en-IN', { month: 'long' })

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Dashboard</h1>
          <p className="muted">Your money at a glance · {fmtDate(new Date())}</p>
        </div>
      </div>

      <div className="stats">
        <Stat label="Monthly income" value={inr(s.monthlyIncome)} tone="pos" />
        <Stat label="Monthly expenses" value={inr(s.monthlyExpenses)} sub={`Needs ${inrShort(s.needs)} · Wants ${inrShort(s.wants)}`} />
        <Stat label="Monthly EMIs" value={inr(s.monthlyEMI)} sub={`${pct(s.monthlyIncome ? s.monthlyEMI / s.monthlyIncome : 0)} of income`} />
        <Stat label="Saving / investing" value={inr(s.monthlyContrib)} sub="auto contributions" />
        <Stat label="Free cash / month" value={inr(s.surplus)} tone={s.surplus >= 0 ? 'pos' : 'neg'} sub="after everything" />
        <Stat label="Net worth" value={inrShort(s.netWorth)} sub={`Savings ${inrShort(s.totalSavings)} − Debt ${inrShort(s.totalDebt)}`} tone={s.netWorth >= 0 ? 'pos' : 'neg'} />
      </div>

      <div className="grid-2">
        <Card title="Financial health" action={<button className="link" onClick={() => go('Insights')}>Full report →</button>}>
          <div className="health-mini">
            <ScoreRing score={ins.score} grade={ins.grade} />
            <div className="health-lists">
              {ins.positives.slice(0, 2).map((t, i) => <p key={'p' + i} className="pos-line">✓ {t}</p>)}
              {ins.negatives.slice(0, 2).map((t, i) => <p key={'n' + i} className="neg-line">! {t}</p>)}
            </div>
          </div>
        </Card>

        <Card title={`${monthName}: ${tm.daysLeft} days left`}>
          <div className="month-summary">
            <div>
              <span className="muted">To pay this month</span>
              <strong>{inr(tm.outPending)}</strong>
              <small className="muted">of {inr(tm.outTotal)} total outflow</small>
            </div>
            <div>
              <span className="muted">Income still expected</span>
              <strong className="pos">{inr(tm.incomePending)}</strong>
              <small className="muted">of {inr(tm.incomeTotal)}</small>
            </div>
          </div>
          <Progress value={tm.outTotal ? 1 - tm.outPending / tm.outTotal : 0} />
          <ul className="due-list">
            {tm.items.filter((i) => i.done !== true).slice(0, 7).map((i, k) => (
              <li key={k}>
                <span className={`dot ${i.kind}`} />
                <span className="grow">
                  {i.name} <small className="muted">{i.sub}</small>
                </span>
                <small className="muted">{i.day ? `on ${i.day}` : 'anytime'}</small>
                <b className={i.kind === 'in' ? 'pos' : ''}>{i.kind === 'in' ? '+' : '−'}{inrShort(i.amount)}</b>
              </li>
            ))}
            {!tm.items.some((i) => i.done !== true) && <li className="muted">All done for this month 🎉</li>}
          </ul>
        </Card>
      </div>

      <div className="grid-2 wide-left">
        <Card title="Next 12 months cash flow" action={<button className="link" onClick={() => go('Projection')}>Details →</button>}>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={proj} margin={{ left: 0, right: 8, top: 8 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
              <XAxis dataKey="label" fontSize={11} tickLine={false} />
              <YAxis tickFormatter={inrShort} fontSize={11} width={56} tickLine={false} axisLine={false} />
              <Tooltip formatter={(v) => inr(v)} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="totalIn" name="Income" fill="#10b981" radius={[4, 4, 0, 0]} />
              <Bar dataKey="expenses" name="Expenses" stackId="o" fill="#f59e0b" />
              <Bar dataKey="emi" name="EMIs" stackId="o" fill="#ef4444" />
              <Bar dataKey="oneExpense" name="One-time" stackId="o" fill="#8b5cf6" />
              <Bar dataKey="contrib" name="Savings" stackId="o" fill="#4f46e5" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card title="Where money goes (monthly)">
          {pie.length ? (
            <>
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie data={pie} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={2}>
                    {pie.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v) => inr(v)} />
                </PieChart>
              </ResponsiveContainer>
              <ul className="legend-list">
                {pie.slice(0, 6).map((p, i) => (
                  <li key={p.name}>
                    <span className="swatch" style={{ background: PALETTE[i % PALETTE.length] }} />
                    <span className="grow">{p.name}</span>
                    <b>{inrShort(p.value)}</b>
                  </li>
                ))}
              </ul>
            </>
          ) : <Empty text="No expenses yet." />}
        </Card>
      </div>

      <div className="grid-2">
        <Card title="Running loans" action={<button className="link" onClick={() => go('Loans')}>All EMIs →</button>}>
          {s.loans.filter((l) => !l.closed && !l.invalid).length ? s.loans.filter((l) => !l.closed && !l.invalid).map((l) => (
            <div key={l.id} className="loan-mini">
              <div className="row between">
                <b>{l.name}</b>
                <span className="muted">{inr(l.emi)}/mo · {l.remaining} left</span>
              </div>
              <Progress value={l.progress} tone="green" />
              <div className="row between small muted">
                <span>Next EMI {fmtDate(l.nextDate)}</span>
                <span>{l.debitAccount ? `${l.debitAccount} · ` : ''}Still to pay {inr(l.remainingAmount)}</span>
              </div>
            </div>
          )) : <Empty text="No running loans. 🎉" />}
        </Card>

        <Card title="Savings & investments" action={<button className="link" onClick={() => go('Savings')}>All savings →</button>}>
          {data.Savings.length ? (
            <ul className="legend-list">
              {data.Savings.map((x, i) => (
                <li key={x.id}>
                  <span className="swatch" style={{ background: PALETTE[i % PALETTE.length] }} />
                  <span className="grow">{x.name} <small className="muted">{x.location}</small></span>
                  {x.liquid === 'Yes' && <Badge tone="green">liquid</Badge>}
                  <b>{inr(x.currentBalance)}</b>
                </li>
              ))}
              <li className="total"><span className="grow">Total</span><b>{inr(s.totalSavings)}</b></li>
            </ul>
          ) : <Empty text="No savings recorded yet." />}
        </Card>
      </div>
    </div>
  )
}
