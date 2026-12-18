import { useMemo } from 'react'
import { useData } from '../context/DataContext.jsx'
import { insights } from '../lib/finance.js'
import { inr, pct } from '../lib/format.js'
import { Card, Progress } from '../components/UI.jsx'

export function ScoreRing({ score, grade, size = 132 }) {
  const color = score >= 80 ? '#10b981' : score >= 65 ? '#22c55e' : score >= 45 ? '#f59e0b' : '#ef4444'
  return (
    <div className="ring" style={{ width: size, height: size, background: `conic-gradient(${color} ${score * 3.6}deg, #e5e7eb 0deg)` }}>
      <div className="ring-inner">
        <strong style={{ color }}>{score}</strong>
        <small>{grade}</small>
      </div>
    </div>
  )
}

export default function Insights() {
  const { data } = useData()
  const ins = useMemo(() => insights(data), [data])
  const { s } = ins
  const I = s.monthlyIncome || 1

  const rule = [
    { label: 'Needs', actual: s.needs + s.monthlyEMI, target: 0.5, tone: 'brand' },
    { label: 'Wants', actual: s.wants, target: 0.3, tone: 'amber' },
    { label: 'Savings & free cash', actual: Math.max(0, s.monthlyIncome - s.needs - s.wants - s.monthlyEMI), target: 0.2, tone: 'green' },
  ]

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Financial health</h1>
          <p className="muted">How you're doing, what's working, what needs fixing</p>
        </div>
      </div>

      <div className="grid-2">
        <Card title="Health score">
          <div className="health-mini">
            <ScoreRing score={ins.score} grade={ins.grade} size={160} />
            <div className="small muted">
              <p>Score out of 100, built from:</p>
              <ul className="plain">
                <li>Savings rate — 25 pts</li>
                <li>EMI burden — 25 pts</li>
                <li>Emergency fund — 25 pts</li>
                <li>Lifestyle (wants) spending — 15 pts</li>
                <li>No negative months ahead — 10 pts</li>
              </ul>
            </div>
          </div>
        </Card>

        <Card title="50 / 30 / 20 check">
          {rule.map((r) => (
            <div key={r.label} className="rule-row">
              <div className="row between">
                <b>{r.label}</b>
                <span>
                  {inr(r.actual)} · <b>{pct(r.actual / I)}</b> <span className="muted">(target {r.label === 'Savings & free cash' ? '≥' : '≤'} {pct(r.target)})</span>
                </span>
              </div>
              <Progress value={r.actual / I} tone={r.tone} />
            </div>
          ))}
          <p className="small muted">Needs include EMIs. Guideline: 50% needs, 30% wants, 20%+ savings.</p>
        </Card>
      </div>

      <div className="metrics">
        {ins.metrics.map((m) => (
          <div key={m.label} className={`metric ${m.status}`}>
            <span className="muted small">{m.label}</span>
            <strong>{m.value}</strong>
            <small>Target {m.target}</small>
            <small className="muted">{m.hint}</small>
          </div>
        ))}
      </div>

      <div className="grid-3">
        <Card title="✅ Positives" className="list-card pos-card">
          {ins.positives.length ? <ul>{ins.positives.map((t, i) => <li key={i}>{t}</li>)}</ul> : <p className="muted">Nothing yet — keep adding data.</p>}
        </Card>
        <Card title="⚠️ Negatives" className="list-card neg-card">
          {ins.negatives.length ? <ul>{ins.negatives.map((t, i) => <li key={i}>{t}</li>)}</ul> : <p className="muted">No red flags. 👏</p>}
        </Card>
        <Card title="💡 How to improve" className="list-card tip-card">
          {ins.tips.length ? <ol>{ins.tips.map((t, i) => <li key={i}>{t}</li>)}</ol> : <p className="muted">You're on track.</p>}
        </Card>
      </div>
    </div>
  )
}
