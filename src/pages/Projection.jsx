import { useMemo, useState } from 'react'
import { ResponsiveContainer, ComposedChart, Line, Bar, XAxis, YAxis, Tooltip, Legend, CartesianGrid, ReferenceLine } from 'recharts'
import { useData } from '../context/DataContext.jsx'
import { buildProjection } from '../lib/finance.js'
import { inr, inrShort } from '../lib/format.js'
import { Card, Stat, Badge } from '../components/UI.jsx'

export default function Projection() {
  const { data } = useData()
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
        <Stat label={`Total income (${months}m)`} value={inrShort(totalIn)} tone="pos" />
        <Stat label="Free cash accumulated" value={inrShort(last.cum)} tone={last.cum >= 0 ? 'pos' : 'neg'} sub="after expenses, EMIs & savings" />
        <Stat label="Savings value at end" value={inrShort(last.savings)} sub="with expected returns" />
        <Stat label="Debt left at end" value={inrShort(last.debt)} />
        <Stat label="Negative months" value={neg.length} tone={neg.length ? 'neg' : 'pos'} sub={worst ? `Tightest: ${worst.label}` : ''} />
      </div>

      <Card title="Cash flow & growth">
        <ResponsiveContainer width="100%" height={320}>
          <ComposedChart data={rows} margin={{ left: 0, right: 8, top: 8 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
            <XAxis dataKey="label" fontSize={11} tickLine={false} />
            <YAxis tickFormatter={inrShort} fontSize={11} width={60} tickLine={false} axisLine={false} />
            <Tooltip formatter={(v) => inr(v)} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <ReferenceLine y={0} stroke="#94a3b8" />
            <Bar dataKey="net" name="Free cash (month)" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
            <Line dataKey="cum" name="Free cash (cumulative)" stroke="#10b981" strokeWidth={2} dot={false} />
            <Line dataKey="savings" name="Savings value" stroke="#4f46e5" strokeWidth={2} dot={false} />
            <Line dataKey="debt" name="Debt outstanding" stroke="#ef4444" strokeWidth={2} dot={false} strokeDasharray="5 4" />
          </ComposedChart>
        </ResponsiveContainer>
      </Card>

      <Card title="Month by month">
        <div className="table-wrap">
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
