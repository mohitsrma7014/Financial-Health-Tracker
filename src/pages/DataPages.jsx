import { useMemo } from 'react'
import EntityPage from '../components/EntityPage.jsx'
import { useData } from '../context/DataContext.jsx'
import { monthlyEquivalent, monthIdx, nextChange, nextCredit, recurringInMonth, loanInfo, validateLoan, amortization, monthsToGoal, isActive, parseDate, num } from '../lib/finance.js'
import { inr, inrShort, fmtDate, fmtMonths, pct } from '../lib/format.js'
import { Stat, Progress, Badge, Card } from '../components/UI.jsx'

const NOW = monthIdx(new Date())

function statusBadge(r) {
  const s = parseDate(r.startDate)
  const e = parseDate(r.endDate)
  if (s && monthIdx(s) > NOW) return <Badge tone="blue">Upcoming</Badge>
  if (e && monthIdx(e) < NOW) return <Badge>Ended</Badge>
  if (e && monthIdx(e) - NOW <= 3) return <Badge tone="amber">Ends {fmtDate(e)}</Badge>
  return <Badge tone="green">Active</Badge>
}

function changeText(r) {
  const nc = nextChange(r)
  if (!nc) return <span className="muted">Fixed</span>
  const v = r.changeType === 'Percent' ? `${r.changeValue}%` : inrShort(r.changeValue)
  return <span title={`Every ${r.changeEvery || 12} months`}>{num(r.changeValue) >= 0 ? '▲' : '▼'} {v} → {inrShort(nc.amount)} <small className="muted">({fmtDate(nc.date)})</small></span>
}

/* ---------- Incomes ---------- */
export function IncomesPage() {
  const { data } = useData()
  const avg = data.Incomes.reduce((a, i) => a + monthlyEquivalent(i, NOW), 0)
  const thisMonth = data.Incomes.reduce((a, i) => a + recurringInMonth(i, NOW, NOW), 0)
  const fixed = data.Incomes.filter((i) => (i.frequency || 'Monthly') === 'Monthly').reduce((a, i) => a + monthlyEquivalent(i, NOW), 0)
  const nextVar = data.Incomes.filter((i) => i.frequency !== 'Monthly' && i.frequency !== 'One-time')
    .map((i) => ({ i, n: nextCredit(i) })).filter((x) => x.n).sort((a, b) => a.n.date - b.n.date)[0]
  return (
    <EntityPage
      sheet="Incomes"
      title="Incomes"
      subtitle="Salary, variable pay, freelance, rent, interest — with credit dates, end dates and hikes"
      addLabel="Add income"
      top={
        <div className="stats">
          <Stat label="Credited this month" value={inr(thisMonth)} tone="pos" sub="actual cash in this month" />
          <Stat label="Fixed monthly income" value={inr(fixed)} />
          <Stat label="Average per month" value={inr(avg)} sub="incl. quarterly/yearly spread out" />
          <Stat label="Next variable / periodic" value={nextVar ? inr(nextVar.n.amount) : '—'} sub={nextVar ? `${nextVar.i.name} · ${fmtDate(nextVar.n.date)}` : 'none'} />
          <Stat label="Yearly income" value={inrShort(avg * 12)} />
        </div>
      }
      extraColumns={[
        {
          label: 'Avg / month',
          render: (r) => {
            const st = parseDate(r.startDate)
            const at = st && monthIdx(st) > NOW ? monthIdx(st) : NOW
            const v = monthlyEquivalent(r, at)
            return <span><b>{inr(v)}</b>{at > NOW && v ? <small className="muted"> from {fmtDate(st)}</small> : ''}{r.amountBasis === 'Per year' ? <small className="muted"> (₹{Number(r.amount).toLocaleString('en-IN')}/yr{r.expectedPercent ? ` @ ${r.expectedPercent}%` : ''})</small> : ''}</span>
          },
        },
        {
          label: 'Next credit',
          render: (r) => {
            const n = nextCredit(r)
            return n ? <span>{inr(n.amount)} <small className="muted">{n.dayKnown ? fmtDate(n.date) : n.date.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}</small></span> : <span className="muted">—</span>
          },
        },
        { label: 'Next change', render: changeText },
        { label: 'Status', render: statusBadge },
      ]}
    />
  )
}

/* ---------- Expenses ---------- */
export function ExpensesPage() {
  const { data } = useData()
  const list = data.Expenses.map((e) => ({ e, v: monthlyEquivalent(e, NOW) }))
  const total = list.reduce((a, x) => a + x.v, 0)
  const wants = list.filter((x) => x.e.needWant === 'Want').reduce((a, x) => a + x.v, 0)
  return (
    <EntityPage
      sheet="Expenses"
      title="Regular expenses"
      subtitle="Rent, bills, food, subscriptions, insurance — anything that repeats"
      addLabel="Add expense"
      sortBy={(a, b) => monthlyEquivalent(b, NOW) - monthlyEquivalent(a, NOW)}
      top={
        <div className="stats">
          <Stat label="Monthly expenses" value={inr(total)} />
          <Stat label="Needs" value={inr(total - wants)} sub={total ? pct((total - wants) / total) : ''} />
          <Stat label="Wants" value={inr(wants)} sub={total ? pct(wants / total) : ''} />
          <Stat label="Yearly total" value={inrShort(total * 12)} />
        </div>
      }
      extraColumns={[
        { label: 'Per month now', render: (r) => <b>{inr(monthlyEquivalent(r, NOW))}</b> },
        { label: 'Next change', render: changeText },
        { label: 'Status', render: statusBadge },
      ]}
    />
  )
}

/* ---------- Loans / EMIs ---------- */
function Schedule({ loan }) {
  const rows = amortization(loan)
  const info = loanInfo(loan)
  const split = rows.length && rows[0].interest !== undefined
  return (
    <div className="loan-detail">
      <div className="stats compact">
        <Stat label="Total payable" value={inr(info.totalPayable)} sub={`${info.tenure} EMIs × ${inr(info.emi)}`} />
        <Stat label="Total interest" value={info.totalInterest != null ? inr(info.totalInterest) : '—'} sub={info.totalInterest == null ? 'add loan amount to see' : info.rateEstimated ? `≈ ${info.rate}% p.a. (estimated)` : `${info.rate}% p.a.`} />
        <Stat label="Paid so far" value={inr(info.paidAmount)} sub={`${info.paid} EMIs`} />
        <Stat label="Still to pay" value={inr(info.remainingAmount)} sub={`${info.remaining} EMIs`} />
        <Stat label="Loan closes" value={fmtDate(info.endDate)} sub={info.debitAccount ? `Debited from ${info.debitAccount}` : ''} />
      </div>
      {rows.length > 0 && (
        <div className="table-wrap schedule">
          <table>
            <thead>
              <tr><th>#</th><th>Date</th><th>EMI</th>{split && <><th>Interest</th><th>Principal</th></>}<th>{split ? 'Principal left' : 'EMIs left to pay'}</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.no} className={r.paid ? 'paid' : ''}>
                  <td>{r.no}</td><td>{fmtDate(r.date)}{r.paid ? ' ✓' : ''}</td><td className="num">{inr(r.emi)}</td>
                  {split && <><td className="num">{inr(r.interest)}</td><td className="num">{inr(r.principal)}</td></>}
                  <td className="num">{inr(r.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!split && <p className="muted small">Add the loan amount (or interest rate) to see the interest/principal split.</p>}
    </div>
  )
}

function LoanPreview(row) {
  const err = validateLoan(row)
  if (err) return <div className="note-box">{err}</div>
  const i = loanInfo(row)
  return (
    <div className="preview-box">
      <b>Calculated:</b>{' '}
      {inr(i.emi)}/month × {i.tenure} EMIs · <b>{i.paid}</b> paid · <b>{i.remaining}</b> left ({fmtMonths(i.remaining)}) ·
      first {fmtDate(i.startDate)} · next <b>{fmtDate(i.nextDate)}</b> · closes <b>{fmtDate(i.endDate)}</b> ·
      still to pay {inr(i.remainingAmount)}
      {i.outstandingKnown && i.remaining > 0 && <> · principal left ≈ {inr(i.outstanding)}</>}
      {i.rateEstimated && i.rate > 0 && <> · interest ≈ <b>{i.rate}%</b> p.a. (estimated)</>}
      {i.totalInterest != null && <> · total interest {inr(i.totalInterest)}</>}
    </div>
  )
}

export function LoansPage() {
  const { data } = useData()
  const infos = useMemo(() => data.Loans.map((l) => loanInfo(l)), [data.Loans])
  const active = infos.filter((l) => !l.closed && !l.invalid)
  const byAccount = {}
  active.forEach((l) => { const k = l.debitAccount || 'Not set'; byAccount[k] = (byAccount[k] || 0) + l.emi })
  return (
    <EntityPage
      sheet="Loans"
      title="Loans & EMIs"
      subtitle="Running or new — enter what you know, the rest is calculated. Tap a loan for its schedule."
      addLabel="Add loan / EMI"
      preview={LoanPreview}
      sortBy={(a, b) => loanInfo(a).remaining - loanInfo(b).remaining}
      top={
        <>
          <div className="stats">
            <Stat label="Monthly EMIs" value={inr(active.reduce((a, l) => a + l.emi, 0))} />
            <Stat label="Still to pay (all EMIs)" value={inr(active.reduce((a, l) => a + l.remainingAmount, 0))} tone="neg" />
            <Stat label="Running loans" value={active.length} sub={active.length ? `last one closes ${fmtDate(active.reduce((m, l) => (l.endDate > m ? l.endDate : m), active[0].endDate))}` : ''} />
            <Stat label="EMI debit by account" value={Object.keys(byAccount).length || '—'} sub={Object.entries(byAccount).map(([k, v]) => `${k}: ${inrShort(v)}`).join(' · ')} />
          </div>
          {active.length > 0 && (
            <div className="loan-cards">
              {active.map((l) => (
                <Card key={l.id} className="loan-card">
                  <div className="row between"><b>{l.name}</b><Badge tone="blue">{l.loanType}</Badge></div>
                  <div className="muted small">{[l.lender, l.hasRate && l.rate ? `${l.rateEstimated ? '≈' : ''}${l.rate}% p.a.` : null].filter(Boolean).join(' · ')}</div>
                  <div className="big">{inr(l.emi)}<small className="muted"> /month</small></div>
                  <Progress value={l.progress} tone="green" />
                  <div className="row between small"><span>{l.paid}/{l.tenure} paid</span><span>{fmtMonths(l.remaining)} left</span></div>
                  <div className="row between small muted"><span>Next: {fmtDate(l.nextDate)}</span><span>Closes: {fmtDate(l.endDate)}</span></div>
                  <div className="small muted">💳 {l.debitAccount || 'Account not set'} · on {l.emiDay}{[1, 21, 31].includes(l.emiDay) ? 'st' : [2, 22].includes(l.emiDay) ? 'nd' : [3, 23].includes(l.emiDay) ? 'rd' : 'th'}</div>
                </Card>
              ))}
            </div>
          )}
        </>
      }
      extraColumns={[
        { label: 'EMI', render: (r) => <b>{inr(loanInfo(r).emi)}</b> },
        { label: 'Debit day', render: (r) => { const i = loanInfo(r); return `${i.emiDay} of month` } },
        { label: 'From account', render: (r) => r.debitAccount || <span className="muted">—</span> },
        { label: 'Paid / total', render: (r) => { const i = loanInfo(r); return i.invalid ? '—' : `${i.paid}/${i.tenure}` } },
        { label: 'Remaining', render: (r) => { const i = loanInfo(r); return i.closed ? <Badge tone="green">Closed</Badge> : fmtMonths(i.remaining) } },
        { label: 'Next EMI', render: (r) => fmtDate(loanInfo(r).nextDate) },
        { label: 'Closes on', render: (r) => fmtDate(loanInfo(r).endDate) },
        { label: 'Still to pay', render: (r) => inr(loanInfo(r).remainingAmount) },
      ]}
      detail={(r) => <Schedule loan={r} />}
    />
  )
}

/* ---------- Savings ---------- */
export function SavingsPage() {
  const { data } = useData()
  const total = data.Savings.reduce((a, s) => a + num(s.currentBalance), 0)
  const liquid = data.Savings.filter((s) => s.liquid === 'Yes').reduce((a, s) => a + num(s.currentBalance), 0)
  const contrib = data.Savings.reduce((a, s) => a + (isActive(s, NOW) ? num(s.monthlyContribution) : 0), 0)
  const byLoc = {}
  data.Savings.forEach((s) => { const k = s.location || 'Unspecified'; byLoc[k] = (byLoc[k] || 0) + num(s.currentBalance) })
  return (
    <EntityPage
      sheet="Savings"
      title="Savings & investments"
      subtitle="Where your money is kept, how it grows, and progress to goals"
      addLabel="Add saving"
      top={
        <>
          <div className="stats">
            <Stat label="Total saved" value={inr(total)} tone="pos" />
            <Stat label="Liquid (emergency usable)" value={inr(liquid)} />
            <Stat label="Monthly contribution" value={inr(contrib)} />
            <Stat label="Locations" value={Object.keys(byLoc).length} sub={Object.entries(byLoc).map(([k, v]) => `${k} ${inrShort(v)}`).slice(0, 3).join(' · ')} />
          </div>
        </>
      }
      extraColumns={[
        { label: 'Liquid', render: (r) => (r.liquid === 'Yes' ? <Badge tone="green">Yes</Badge> : <Badge>No</Badge>) },
        { label: 'Return', render: (r) => (r.expectedReturn ? `${r.expectedReturn}%` : '—') },
        {
          label: 'Goal',
          render: (r) => {
            if (!num(r.goalAmount)) return <span className="muted">—</span>
            const m = monthsToGoal(r)
            return (
              <div style={{ minWidth: 140 }}>
                <Progress value={num(r.currentBalance) / num(r.goalAmount)} />
                <small className="muted">{inrShort(r.goalAmount)} · {m === 0 ? 'reached 🎉' : m === Infinity ? 'add contribution' : `in ${fmtMonths(m)}`}</small>
              </div>
            )
          },
        },
      ]}
    />
  )
}

/* ---------- One-time ---------- */
export function OneTimePage() {
  const { data } = useData()
  const thisMonth = data.OneTime.filter((o) => { const d = parseDate(o.date); return d && monthIdx(d) === NOW })
  const planned = data.OneTime.filter((o) => { const d = parseDate(o.date); return d && monthIdx(d) >= NOW && o.kind !== 'Income' && o.status === 'Planned' })
  const sum = (a, k) => a.filter((o) => (k ? o.kind === k : true)).reduce((x, o) => x + num(o.amount), 0)
  return (
    <EntityPage
      sheet="OneTime"
      title="Irregular / one-time"
      subtitle="Unplanned spends, planned big purchases, bonuses, gifts — included in forecasts by date"
      addLabel="Add entry"
      sortBy={(a, b) => String(b.date).localeCompare(String(a.date))}
      top={
        <div className="stats">
          <Stat label="This month spent" value={inr(sum(thisMonth, 'Expense'))} />
          <Stat label="This month received" value={inr(sum(thisMonth, 'Income'))} tone="pos" />
          <Stat label="Planned upcoming spends" value={inr(sum(planned))} sub={`${planned.length} items`} />
          <Stat label="Last 12 months spent" value={inrShort(data.OneTime.filter((o) => { const d = parseDate(o.date); return d && o.kind !== 'Income' && NOW - monthIdx(d) < 12 && monthIdx(d) <= NOW }).reduce((a, o) => a + num(o.amount), 0))} />
        </div>
      }
    />
  )
}
