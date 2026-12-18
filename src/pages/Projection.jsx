import { useMemo, useState } from 'react'
import { ResponsiveContainer, ComposedChart, Line, Bar, XAxis, YAxis, Tooltip, Legend, CartesianGrid, ReferenceLine } from 'recharts'
import { useData } from '../context/DataContext.jsx'
import { buildProjection } from '../lib/finance.js'
import { inr, inrShort } from '../lib/format.js'
import { Card, Stat, Badge } from '../components/UI.jsx'
import { useTheme, SERIES } from '../lib/theme.jsx'
import { ChartTooltip } from './Dashboard.jsx'
import { Wallet, PiggyBank, Landmark, AlertTriangle, ArrowDownLeft } from 'lucide-react'

export default function Projection() {
  const { data } = useData()
  const { c } = useTheme()
  const [months, setMonths] = useState(12)
  const rows = useMemo(() => buildProjection(data, months), [data, months])
  const last = rows[rows.length - 1] || {}
  const neg = rows.filter((r) => r.net < 0)
  const best = [...rows].sort((a, b) => b.net - a.net)[0]
  const worst = [...rows].sort((a, b) => a.net - b.net)[0]
  const totalIn = rows.reduce((a, r) => a + r.totalIn, 0)

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Monthly forecast</h1>
          <p className="muted">Month-by-month view of what comes in, what goes out, and what's left</p>
        </div>
        <div className="seg">
          {[6, 12, 24, 36, 60].map((m) => (
            <button key={m} className={months === m ? 'on' : ''} onClick={() => setMonths(m)}>{m < 24 ? `${m}m` : `${m / 12}y`}</button>
          ))}
        </div>
      </div>

      <div className="stats">
        <Stat icon={ArrowDownLeft} label={`Total income (${months}m)`} value={inrShort(totalIn)} tone="pos" />
        <Stat icon={Wallet} label="Free cash accumulated" value={inrShort(last.cum)} tone={last.cum >= 0 ? 'pos' : 'neg'} sub="after expenses, EMIs & savings" />
        <Stat icon={PiggyBank} tone="brand" label="Savings value at end" value={inrShort(last.savings)} sub="with expected returns" />
        <Stat icon={Landmark} tone="amber" label="Debt left at end" value={inrShort(last.debt)} />
        <Stat icon={AlertTriangle} label="Negative months" value={neg.length} tone={neg.length ? 'neg' : 'pos'} sub={worst ? `Tightest: ${worst.label}` : ''} />
      </div>

      <Card title="Cash flow & growth">
        <ResponsiveContainer width="100%" height={320}>
          <ComposedChart data={rows} margin={{ left: 0, right: 8, top: 8 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={c.grid} />
            <XAxis dataKey="label" fontSize={11} tickLine={false} axisLine={false} stroke={c.axis} />
            <YAxis tickFormatter={inrShort} fontSize={11} width={56} tickLine={false} axisLine={false} stroke={c.axis} />
            <Tooltip content={<ChartTooltip />} cursor={{ fill: c.grid, opacity: 0.5 }} />
            <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" iconSize={8} />
            <ReferenceLine y={0} stroke={c.axis} />
            <Bar dataKey="net" name="Free cash (month)" fill={SERIES.net} radius={[5, 5, 0, 0]} maxBarSize={26} />
            <Line dataKey="cum" name="Free cash (cumulative)" stroke={SERIES.income} strokeWidth={2.5} dot={false} />
            <Line dataKey="savings" name="Savings value" stroke={SERIES.save} strokeWidth={2.5} dot={false} />
            <Line dataKey="debt" name="Debt outstanding" stroke={SERIES.emi} strokeWidth={2} dot={false} strokeDasharray="5 4" />
          </ComposedChart>
        </ResponsiveContainer>
      </Card>

      <Card title="Month by month">
        <div className="month-cards only-mobile">
          {rows.map((r, i) => (
            <div key={r.idx} className={`month-card ${i === 0 ? 'current' : ''}`}>
              <div className="row between">
                <b>{r.label}{i === 0 && <Badge tone="brand">now</Badge>}</b>
                <b className={`num ${r.net < 0 ? 'neg' : 'pos'}`}>{r.net >= 0 ? '+' : ''}{inr(r.net)}</b>
              </div>
              <div className="mc-grid num">
                <div><span>In</span>{inrShort(r.totalIn)}</div>
                <div><span>Spend + EMI</span>{inrShort(r.totalOut)}</div>
                <div><span>Saved</span>{inrShort(r.contrib)}</div>
              </div>
              {r.events.length > 0 && <div className="small muted" style={{ marginTop: 8 }}>{r.events.map((e) => e.name).join(' · ')}</div>}
              <div className="small muted" style={{ marginTop: 6 }}>Running total {inr(r.cum)}</div>
            </div>
          ))}
        </div>
        <div className="table-wrap only-desktop">
          <table>
            <thead>
              <tr>
                <th>Month</th><th>Income</th><th>One-time in</th><th>Expenses</th><th>EMIs</th><th>One-time out</th>
                <th>To savings</th><th>Free cash</th><th>Cumulative</th><th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.idx} className={i === 0 ? 'current' : ''}>
                  <td><b>{r.label}</b>{i === 0 && <Badge tone="blue">now</Badge>}</td>
                  <td className="num pos">{inr(r.income)}</td>
                  <td className="num">{r.oneIncome ? inr(r.oneIncome) : '—'}</td>
                  <td className="num">{inr(r.expenses)}</td>
                  <td className="num">{r.emi ? inr(r.emi) : '—'}</td>
                  <td className="num">{r.oneExpense ? inr(r.oneExpense) : '—'}</td>
                  <td className="num">{inr(r.contrib)}</td>
                  <td className={`num ${r.net < 0 ? 'neg' : 'pos'}`}><b>{inr(r.net)}</b></td>
                  <td className={`num ${r.cum < 0 ? 'neg' : ''}`}>{inr(r.cum)}</td>
                  <td className="small">{r.events.map((e, k) => <div key={k} className="muted">{e.kind === 'Info' ? 'ℹ️' : e.kind === 'Income' ? '➕' : '➖'} {e.name}</div>)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {best && <p className="small muted">Best month: {best.label} ({inr(best.net)}). Tightest month: {worst.label} ({inr(worst.net)}).</p>}
      </Card>
    </div>
  )
}
