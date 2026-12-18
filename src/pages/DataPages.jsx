import { useMemo, useState } from 'react'
import EntityPage from '../components/EntityPage.jsx'
import { useData } from '../context/DataContext.jsx'
import { monthlyEquivalent, monthIdx, nextChange, nextCredit, recurringInMonth, loanInfo, validateLoan, amortization, monthsToGoal, isActive, parseDate, num } from '../lib/finance.js'
import { inr, inrShort, fmtDate, fmtMonths, pct } from '../lib/format.js'
import { Stat, Progress, Badge, Card } from '../components/UI.jsx'
import { ThisMonthTick } from '../components/Dues.jsx'
import {
  Wallet, CalendarClock, BarChart3, Gift, ArrowDownLeft, ArrowUpRight, ShoppingBag, Heart, CalendarRange,
  Landmark, CreditCard, Hourglass, PiggyBank, ShieldCheck, Repeat, MapPin, Sparkles, CircleDollarSign,
} from 'lucide-react'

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
      card={(r) => {
        const n = nextCredit(r)
        const st = parseDate(r.startDate)
        const at = st && monthIdx(st) > NOW ? monthIdx(st) : NOW
        return {
          icon: ArrowDownLeft, tone: 'in', title: r.name,
          subtitle: [r.source, r.frequency].filter(Boolean).join(' · '),
          amount: inr(monthlyEquivalent(r, at)), amountTone: 'pos', note: 'avg / month',
          chips: [statusBadge(r), n && <Badge tone="blue">Next {inrShort(n.amount)} · {fmtDate(n.date)}</Badge>].filter(Boolean),
          details: [['Next change', changeText(r)], ['Ends', r.endDate ? fmtDate(r.endDate) : 'Ongoing']],
        }
      }}
      title="Incomes"
      subtitle="Salary, variable pay, freelance, rent, interest — with credit dates, end dates and hikes"
      addLabel="Add income"
      top={
        <div className="stats">
          <Stat icon={Wallet} label="Credited this month" value={inr(thisMonth)} tone="pos" sub="actual cash in this month" />
          <Stat icon={Repeat} tone="brand" label="Fixed monthly income" value={inr(fixed)} />
          <Stat icon={BarChart3} tone="blue" label="Average per month" value={inr(avg)} sub="incl. quarterly/yearly spread out" />
          <Stat icon={Gift} tone="amber" label="Next variable / periodic" value={nextVar ? inr(nextVar.n.amount) : '—'} sub={nextVar ? `${nextVar.i.name} · ${fmtDate(nextVar.n.date)}` : 'none'} />
          <Stat icon={CalendarRange} label="Yearly income" value={inrShort(avg * 12)} />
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
      card={(r) => ({
        icon: ArrowUpRight, tone: 'out', title: r.name,
        subtitle: [r.category, r.frequency !== 'Monthly' ? r.frequency : null, r.dueDay ? `due ${r.dueDay}` : null].filter(Boolean).join(' · '),
        amount: inr(monthlyEquivalent(r, NOW)), note: 'per month',
        chips: [<ThisMonthTick sheet="Expenses" item={r} />, <Badge tone={r.needWant === 'Want' ? 'red' : 'brand'}>{r.needWant || 'Need'}</Badge>, statusBadge(r)],
        details: [['Next change', changeText(r)], ['Paid via', r.paymentMode || '—']],
      })}
      title="Regular expenses"
      subtitle="Rent, bills, food, subscriptions, insurance — anything that repeats"
      addLabel="Add expense"
      sortBy={(a, b) => monthlyEquivalent(b, NOW) - monthlyEquivalent(a, NOW)}
      top={
        <div className="stats">
          <Stat icon={ArrowUpRight} tone="amber" label="Monthly expenses" value={inr(total)} />
          <Stat icon={ShieldCheck} tone="brand" label="Needs" value={inr(total - wants)} sub={total ? pct((total - wants) / total) : ''} />
          <Stat icon={Heart} tone="neg" label="Wants" value={inr(wants)} sub={total ? pct(wants / total) : ''} />
          <Stat icon={CalendarRange} label="Yearly total" value={inrShort(total * 12)} />
        </div>
      }
      extraColumns={[
        { label: 'Per month now', render: (r) => <b>{inr(monthlyEquivalent(r, NOW))}</b> },
        { label: 'This month', render: (r) => <ThisMonthTick sheet="Expenses" item={r} /> },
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

export function LoanPreview(row) {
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
      card={(r) => {
        const i = loanInfo(r)
        return {
          icon: Landmark, tone: 'emi', title: r.name,
          subtitle: [r.lender, r.debitAccount && `from ${r.debitAccount}`].filter(Boolean).join(' · '),
          amount: inr(i.emi), note: i.closed ? 'closed' : `${i.paid}/${i.tenure} paid`,
          chips: i.closed ? [<Badge tone="green">Closed</Badge>] : [<ThisMonthTick sheet="Loans" item={r} />, <Badge>Closes {fmtDate(i.endDate)}</Badge>],
          details: [['Remaining', fmtMonths(i.remaining)], ['Still to pay', inr(i.remainingAmount)]],
        }
      }}
      title="Loans & EMIs"
      subtitle="Running or new — enter what you know, the rest is calculated. Tap a loan for its schedule."
      addLabel="Add loan / EMI"
      preview={LoanPreview}
      sortBy={(a, b) => loanInfo(a).remaining - loanInfo(b).remaining}
      top={
        <>
          <div className="stats">
            <Stat icon={Landmark} tone="neg" label="Monthly EMIs" value={inr(active.reduce((a, l) => a + l.emi, 0))} />
            <Stat icon={Hourglass} tone="amber" label="Still to pay (all EMIs)" value={inr(active.reduce((a, l) => a + l.remainingAmount, 0))} />
            <Stat icon={CalendarClock} tone="blue" label="Running loans" value={active.length} sub={active.length ? `last one closes ${fmtDate(active.reduce((m, l) => (l.endDate > m ? l.endDate : m), active[0].endDate))}` : ''} />
            <Stat icon={CreditCard} tone="brand" label="EMI debit by account" value={Object.keys(byAccount).length || '—'} sub={Object.entries(byAccount).map(([k, v]) => `${k}: ${inrShort(v)}`).join(' · ')} />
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
        { label: 'This month', render: (r) => <ThisMonthTick sheet="Loans" item={r} /> },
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
      card={(r) => ({
        icon: PiggyBank, tone: 'save', title: r.name,
        subtitle: [r.type, r.location].filter(Boolean).join(' · '),
        amount: inr(r.currentBalance), amountTone: 'pos', note: num(r.monthlyContribution) ? `+${inrShort(r.monthlyContribution)}/mo` : null,
        chips: [r.liquid === 'Yes' && <Badge tone="green">Liquid</Badge>, r.expectedReturn && <Badge>{r.expectedReturn}% p.a.</Badge>,
          num(r.goalAmount) ? <Badge tone="brand">Goal {inrShort(r.goalAmount)} · {Math.round((num(r.currentBalance) / num(r.goalAmount)) * 100)}%</Badge> : null].filter(Boolean),
      })}
      title="Savings & investments"
      subtitle="Where your money is kept, how it grows, and progress to goals"
      addLabel="Add saving"
      top={
        <>
          <div className="stats">
            <Stat icon={PiggyBank} label="Total saved" value={inr(total)} tone="pos" />
            <Stat icon={ShieldCheck} tone="blue" label="Liquid (emergency usable)" value={inr(liquid)} />
            <Stat icon={Repeat} tone="brand" label="Monthly contribution" value={inr(contrib)} />
            <Stat icon={MapPin} tone="amber" label="Locations" value={Object.keys(byLoc).length} sub={Object.entries(byLoc).map(([k, v]) => `${k} ${inrShort(v)}`).slice(0, 3).join(' · ')} />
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
  const [eventFilter, setEventFilter] = useState('')
  const evName = (id) => data.Events.find((e) => e.id === id)?.name
  const thisMonth = data.OneTime.filter((o) => { const d = parseDate(o.date); return d && monthIdx(d) === NOW })
  const planned = data.OneTime.filter((o) => { const d = parseDate(o.date); return d && monthIdx(d) >= NOW && o.kind !== 'Income' && o.status === 'Planned' })
  const sum = (a, k) => a.filter((o) => (k ? o.kind === k : true)).reduce((x, o) => x + num(o.amount), 0)
  return (
    <EntityPage
      sheet="OneTime"
      card={(r) => ({
        icon: r.kind === 'Income' ? ArrowDownLeft : Sparkles, tone: r.kind === 'Income' ? 'in' : 'out', title: r.name,
        subtitle: [evName(r.eventId), r.category, fmtDate(r.date)].filter(Boolean).join(' · '),
        amount: `${r.kind === 'Income' ? '+' : '−'}${inr(r.amount)}`, amountTone: r.kind === 'Income' ? 'pos' : '',
        chips: [<Badge tone={r.status === 'Planned' ? 'blue' : ''}>{r.status || 'Done'}</Badge>, r.kind !== 'Income' && <Badge>{r.paidVia || 'UPI'}</Badge>,
          r.fundSource === 'Borrowed from someone' && <Badge tone={r.repaid === 'Yes' ? 'green' : 'amber'}>{r.repaid === 'Yes' ? 'Returned' : 'Borrowed'} · {r.borrowedFrom || 'someone'}</Badge>].filter(Boolean),
      })}
      title="Irregular / one-time"
      subtitle="Unplanned spends, planned big purchases, bonuses, gifts — included in forecasts by date"
      addLabel="Add entry"
      sortBy={(a, b) => String(b.date).localeCompare(String(a.date))}
      filterFn={eventFilter ? (r) => (eventFilter === '__none' ? !r.eventId : r.eventId === eventFilter) : null}
      extraColumns={[
        { label: 'Event', render: (r) => (r.eventId ? <Badge tone="brand">{evName(r.eventId) || 'deleted event'}</Badge> : <span className="muted">—</span>) },
        { label: 'Paid via', render: (r) => (r.kind === 'Income' ? '—' : r.paidVia || 'UPI') },
        { label: 'Money', render: (r) => (r.fundSource === 'Borrowed from someone' ? <Badge tone={r.repaid === 'Yes' ? 'green' : 'amber'}>{r.repaid === 'Yes' ? 'Returned to' : 'Borrowed from'} {r.borrowedFrom || 'someone'}</Badge> : r.kind === 'Income' ? '—' : 'Own') },
      ]}
      top={
        <>
        {data.Events.length > 0 && (
          <div className="chips-row" style={{ margin: 0 }}>
            <span className="small muted">Filter by event:</span>
            <button className={`chip ${!eventFilter ? 'on' : ''}`} onClick={() => setEventFilter('')}>All</button>
            {data.Events.map((e) => <button key={e.id} className={`chip ${eventFilter === e.id ? 'on' : ''}`} onClick={() => setEventFilter(eventFilter === e.id ? '' : e.id)}>{e.name}</button>)}
            <button className={`chip ${eventFilter === '__none' ? 'on' : ''}`} onClick={() => setEventFilter(eventFilter === '__none' ? '' : '__none')}>No event</button>
          </div>
        )}
        <div className="stats">
          <Stat icon={ShoppingBag} tone="amber" label="This month spent" value={inr(sum(thisMonth, 'Expense'))} />
          <Stat icon={ArrowDownLeft} label="This month received" value={inr(sum(thisMonth, 'Income'))} tone="pos" />
          <Stat icon={CalendarClock} tone="blue" label="Planned upcoming spends" value={inr(sum(planned))} sub={`${planned.length} items`} />
          <Stat icon={CalendarRange} label="Last 12 months spent" value={inrShort(data.OneTime.filter((o) => { const d = parseDate(o.date); return d && o.kind !== 'Income' && NOW - monthIdx(d) < 12 && monthIdx(d) <= NOW }).reduce((a, o) => a + num(o.amount), 0))} />
        </div>
        </>
      }
    />
  )
}
