import { useState } from 'react'
import { useData } from '../context/DataContext.jsx'
import { grownAmount, segmentAt, valueHistory, monthIdx, parseDate, num } from '../lib/finance.js'
import { inr, fmtDate } from '../lib/format.js'
import { uid } from '../lib/api.js'

// Which field a change applies to, per sheet
const FIELD = { Incomes: 'amount', Expenses: 'amount', Savings: 'monthlyContribution' }
const FIELD_LABEL = { amount: 'Amount', monthlyContribution: 'Monthly contribution' }

const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

function valueAt(item, field, idx) {
  return field === 'amount' ? grownAmount(item, idx) : num(segmentAt(item, idx).seg[field])
}

/** Record a change that applies only from a date onward. */
export function RevisionForm({ sheet, item, onDone }) {
  const { save } = useData()
  const field = FIELD[sheet]
  const now = new Date()
  const [date, setDate] = useState(isoOf(new Date(now.getFullYear(), now.getMonth() + 1, 1)))
  const d = parseDate(date)
  const effIdx = d ? monthIdx(d) : monthIdx(now)
  const before = valueAt(item, field, effIdx - 1) // what was paid the month before
  const planned = valueAt(item, field, effIdx) // what the current plan expects from that month
  const { seg } = segmentAt(item, effIdx)

  const [mode, setMode] = useState('percent')
  const [pctChange, setPctChange] = useState('')
  const [amount, setAmount] = useState('')
  const [rule, setRule] = useState({
    changeType: seg.changeType || 'None',
    changeValue: seg.changeValue ?? '',
    changeEvery: seg.changeEvery || 12,
  })
  const [expectedPercent, setExpectedPercent] = useState('')
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')

  const newValue = mode === 'percent' ? (pctChange === '' ? null : before * (1 + num(pctChange) / 100)) : amount === '' ? null : num(amount)
  const hasRule = field === 'amount'
  const isVariable = sheet === 'Incomes' && (item.category === 'Variable pay / Incentive' || item.category === 'Bonus' || item.expectedPercent)

  const [busy, setBusy] = useState(false)
  const submit = (e) => {
    e.preventDefault()
    if (busy) return
    if (!d) return setErr('Pick the date the change applies from.')
    if (newValue == null && expectedPercent === '') return setErr('Enter the new amount or the % change.')
    const st = parseDate(item.startDate)
    if (st && effIdx < monthIdx(st)) return setErr('The change date is before this item starts. Edit the item instead.')
    const row = {
      sheet, itemId: item.id, effectiveDate: date, note,
      amount: '', monthlyContribution: '', changeType: '', changeValue: '', changeEvery: '', expectedPercent: '',
    }
    if (newValue != null) row[field] = Math.round(newValue * 100) / 100
    if (hasRule) {
      row.changeType = rule.changeType
      row.changeValue = rule.changeType === 'None' ? '' : num(rule.changeValue)
      row.changeEvery = rule.changeType === 'None' ? '' : num(rule.changeEvery) || 12
    }
    if (expectedPercent !== '') row.expectedPercent = num(expectedPercent)
    setBusy(true)
    save('Revisions', { ...row, id: uid() })
    onDone()
  }

  return (
    <form onSubmit={submit} className="form">
      <p className="muted small" style={{ marginTop: 0 }}>
        Months <b>before</b> this date keep their old value. The change applies from the date onward, and the old value stays in the history.
      </p>
      <div className="form-grid">
        <label className="field">
          <span>Applies from <em>*</em></span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <small>The month the new amount starts</small>
        </label>
        <div className="field">
          <span>{FIELD_LABEL[field]} before this date</span>
          <div className="readout">{inr(before)}</div>
          <small>
            {Math.round(planned) !== Math.round(before) ? <>Old plan expected <b>{inr(planned)}</b> from this date</> : 'No change was planned for this date'}
          </small>
        </div>

        <div className="field full">
          <span>New {FIELD_LABEL[field].toLowerCase()}</span>
          <div className="seg" style={{ alignSelf: 'flex-start', marginBottom: 6 }}>
            <button type="button" className={mode === 'percent' ? 'on' : ''} onClick={() => setMode('percent')}>By % change</button>
            <button type="button" className={mode === 'amount' ? 'on' : ''} onClick={() => setMode('amount')}>Exact amount</button>
          </div>
          {mode === 'percent' ? (
            <input type="number" step="any" placeholder="e.g. 8 for an 8% hike, -5 for a 5% cut" value={pctChange} onChange={(e) => setPctChange(e.target.value)} />
          ) : (
            <input type="number" step="any" placeholder="New amount in ₹" value={amount} onChange={(e) => setAmount(e.target.value)} />
          )}
          <small>
            {newValue != null ? (
              <>New value: <b>{inr(newValue)}</b> ({newValue >= before ? '+' : ''}{before ? (((newValue - before) / before) * 100).toFixed(1) : '0'}% vs before
              {Math.round(planned) !== Math.round(before) && <>, {newValue >= planned ? '+' : ''}{inr(newValue - planned)} vs plan</>})</>
            ) : mode === 'percent' ? `% is applied to ${inr(before)}, the amount before this date` : ''}
          </small>
        </div>

        {hasRule && (
          <>
            <label className="field">
              <span>Future hikes after this</span>
              <select value={rule.changeType} onChange={(e) => setRule({ ...rule, changeType: e.target.value })}>
                <option>None</option><option>Percent</option><option>Amount</option>
              </select>
              <small>Your expected rule from now on (e.g. still 10%/year)</small>
            </label>
            {rule.changeType !== 'None' && (
              <div className="form-grid" style={{ margin: 0, gap: 10 }}>
                <label className="field">
                  <span>{rule.changeType === 'Percent' ? '% per step' : '₹ per step'}</span>
                  <input type="number" step="any" value={rule.changeValue} onChange={(e) => setRule({ ...rule, changeValue: e.target.value })} />
                </label>
                <label className="field">
                  <span>Every (months)</span>
                  <input type="number" value={rule.changeEvery} onChange={(e) => setRule({ ...rule, changeEvery: e.target.value })} />
                </label>
              </div>
            )}
          </>
        )}

        {isVariable && (
          <label className="field">
            <span>New expected payout % (optional)</span>
            <input type="number" step="any" placeholder={String(seg.expectedPercent || 100)} value={expectedPercent} onChange={(e) => setExpectedPercent(e.target.value)} />
            <small>e.g. sales target changed</small>
          </label>
        )}

        <label className="field full">
          <span>Reason / note</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Appraisal 2027 – got 8%" />
        </label>
      </div>
      {err && <p className="form-error">{err}</p>}
      <div className="form-actions">
        <button type="button" className="btn ghost" onClick={onDone}>Cancel</button>
        <button type="submit" className="btn" disabled={busy}>Save change</button>
      </div>
    </form>
  )
}

const ruleText = (seg) =>
  !seg.changeType || seg.changeType === 'None' || !num(seg.changeValue)
    ? 'no planned hikes'
    : `${seg.changeType === 'Percent' ? `${seg.changeValue}%` : inr(seg.changeValue)} every ${seg.changeEvery || 12} mo`

/** Timeline of the item's value: start + each recorded change. */
export function History({ sheet, item, onRecord }) {
  const { remove } = useData()
  const field = FIELD[sheet]
  const rows = valueHistory(item, field)
  const nowIdx = monthIdx(new Date())
  return (
    <div className="history">
      <div className="row between" style={{ marginBottom: 10 }}>
        <b>Change history</b>
        <button className="btn ghost small-btn" onClick={onRecord}>+ Record change</button>
      </div>
      <ol className="timeline">
        {rows.map((r, i) => {
          const d = parseDate(r.date)
          const future = d && monthIdx(d) > nowIdx
          const diff = r.before ? ((r.value - r.before) / r.before) * 100 : 0
          return (
            <li key={i} className={future ? 'future' : ''}>
              <div className="tl-date">{fmtDate(r.date)}{future && <span className="badge blue">upcoming</span>}</div>
              <div className="tl-body">
                <div>
                  <b>{inr(r.value)}</b>{' '}
                  {r.start ? <span className="muted">start</span> : (
                    <span className={diff >= 0 ? 'pos' : 'neg'}>
                      {diff >= 0 ? '▲' : '▼'} {Math.abs(diff).toFixed(1)}% from {inr(r.before)}
                    </span>
                  )}
                  {!r.start && Math.round(r.planned) !== Math.round(r.before) && (
                    <span className="muted small"> · plan was {inr(r.planned)} ({r.value - r.planned >= 0 ? '+' : ''}{inr(r.value - r.planned)})</span>
                  )}
                </div>
                <div className="muted small">
                  {field === 'amount' && <>Rule: {ruleText(r.seg)}</>}
                  {r.rev?.expectedPercent !== '' && r.rev?.expectedPercent != null && <> · payout {r.rev.expectedPercent}%</>}
                  {r.rev?.note && <> · {r.rev.note}</>}
                </div>
              </div>
              {r.rev && (
                <button className="icon-btn danger" title="Delete this change" onClick={() => confirm('Delete this recorded change? Values go back to the previous plan from this date.') && remove('Revisions', r.rev.id)}>🗑</button>
              )}
            </li>
          )
        })}
      </ol>
      {rows.length === 1 && <p className="muted small">No changes recorded yet. Use "Record change" when a hike, price change or contribution change happens. Earlier months stay as they were.</p>}
    </div>
  )
}
