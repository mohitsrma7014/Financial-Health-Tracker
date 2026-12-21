// Core finance engine: recurring items, EMIs, savings growth, projections and health insights.
import { inr, pct, fmtDate, fmtMonths } from './format.js'

export const num = (v) => {
  const n = parseFloat(v)
  return isFinite(n) ? n : 0
}

export function parseDate(s) {
  if (!s) return null
  if (s instanceof Date) return s
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number)
  if (!y || !m) return null
  return new Date(y, m - 1, d || 1)
}

export const monthIdx = (d) => d.getFullYear() * 12 + d.getMonth()
export const idxToDate = (i) => new Date(Math.floor(i / 12), i % 12, 1)
export const monthLabel = (i) => idxToDate(i).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })
const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate()

export function addMonths(d, k) {
  const y = d.getFullYear()
  const m = d.getMonth() + k
  const t = new Date(y, m, 1)
  return new Date(t.getFullYear(), t.getMonth(), Math.min(d.getDate(), daysInMonth(t.getFullYear(), t.getMonth())))
}

export const FREQ = { Monthly: 1, Quarterly: 3, 'Every 4 months': 4, 'Half-yearly': 6, Yearly: 12, 'One-time': 0 }

// Months between payouts (0 = one-time). "Custom" uses the item's everyMonths field.
export function freqOf(item) {
  if (item.frequency === 'Custom') return Math.max(1, Math.round(num(item.everyMonths)) || 1)
  return FREQ[item.frequency] ?? 1
}
const mod = (a, b) => ((a % b) + b) % b

/* ---------- Recurring incomes / expenses ---------- */

/* ---------- Effective-dated changes (history) ----------
 * A "revision" says: from effectiveDate onward, use these values (new amount, new hike rule, …).
 * Months before the date keep the old values, so past months never change and history is kept.
 */
export const REV_FIELDS = ['amount', 'monthlyContribution', 'changeType', 'changeValue', 'changeEvery', 'expectedPercent']
export const REVISABLE = ['Incomes', 'Expenses', 'Savings']
const filled = (v) => v !== '' && v != null

// Attach each item's revisions (sorted by date) as item._revs
export function attachRevisions(data) {
  const by = {}
  ;(data.Revisions || []).forEach((r) => {
    const k = `${r.sheet}|${r.itemId}`
    ;(by[k] = by[k] || []).push(r)
  })
  Object.values(by).forEach((a) => a.sort((x, y) => String(x.effectiveDate).localeCompare(String(y.effectiveDate))))
  const out = { ...data }
  REVISABLE.forEach((sh) => {
    out[sh] = (data[sh] || []).map((it) => ({ ...it, _revs: by[`${sh}|${it.id}`] || [] }))
  })
  return out
}

// Values in force in month idx (base item + all revisions effective on/before idx)
export function segmentAt(item, idx, revs = item._revs) {
  let seg = item
  let growthStart = item.startDate
  let rev = null
  for (const r of revs || []) {
    const d = parseDate(r.effectiveDate)
    if (!d || monthIdx(d) > idx) break
    seg = { ...seg }
    REV_FIELDS.forEach((f) => { if (filled(r[f])) seg[f] = r[f] })
    growthStart = r.effectiveDate
    rev = r
  }
  return { seg, growthStart, rev }
}

// Amount after scheduled increments (e.g. +10% every 12 months), counted from the start
// or from the latest recorded change.
export function grownAmount(item, idx, revs = item._revs) {
  const { seg, growthStart } = segmentAt(item, idx, revs)
  const base = num(seg.amount)
  const s = parseDate(growthStart)
  if (!s) return base
  const every = Math.max(1, num(seg.changeEvery) || 12)
  const steps = Math.max(0, Math.floor((idx - monthIdx(s)) / every))
  const v = num(seg.changeValue)
  if (seg.changeType === 'Percent') return base * Math.pow(1 + v / 100, steps)
  if (seg.changeType === 'Amount') return Math.max(0, base + v * steps)
  return base
}

export function isActive(item, idx) {
  const s = parseDate(item.startDate)
  const e = parseDate(item.endDate)
  if (s && idx < monthIdx(s)) return false
  if (e && idx > monthIdx(e)) return false
  return true
}

// Amount of ONE payout in month idx: handles "per year" amounts (e.g. annual variable ÷ 4 for quarterly),
// expected payout % (variable pay depends on performance/sales) and an optional different first payout.
export function payoutAmount(item, idx, { ignoreFirst = false } = {}) {
  const f = freqOf(item)
  const s = parseDate(item.startDate)
  if (!ignoreFirst && s && idx === monthIdx(s) && item.firstPayoutAmount !== '' && item.firstPayoutAmount != null && num(item.firstPayoutAmount))
    return num(item.firstPayoutAmount)
  let amt = grownAmount(item, idx)
  if (item.amountBasis === 'Per year' && f > 0) amt = amt / (12 / f)
  const pctVal = segmentAt(item, idx).seg.expectedPercent
  if (filled(pctVal) && !isNaN(parseFloat(pctVal))) amt = (amt * num(pctVal)) / 100
  return amt
}

// Actual cash amount that hits in month idx
export function recurringInMonth(item, idx, todayIdx) {
  if (!isActive(item, idx)) return 0
  const f = freqOf(item)
  const s = parseDate(item.startDate)
  const sIdx = s ? monthIdx(s) : todayIdx
  if (f === 0) return idx === sIdx ? payoutAmount(item, idx) : 0
  if (mod(idx - sIdx, f) !== 0) return 0
  return payoutAmount(item, idx)
}

// Normalised per-month value (quarterly ÷ 3, yearly ÷ 12 …) — an average, not the cash of a given month
export function monthlyEquivalent(item, idx) {
  if (!isActive(item, idx)) return 0
  const f = freqOf(item)
  if (f === 0) return 0
  return payoutAmount(item, idx, { ignoreFirst: true }) / f
}

// Day of month an item is paid in a given month.
// rule: 'Last day of month' | 'Last working day' (Mon–Fri) | fixed day (31 = last day)
export function payDayIn(dayVal, year, month, rule) {
  const dim = daysInMonth(year, month)
  if (rule === 'Last day of month') return dim
  if (rule === 'Last working day') {
    let d = dim
    while ([0, 6].includes(new Date(year, month, d).getDay())) d--
    return d
  }
  const d = num(dayVal)
  if (!d) return null
  return Math.min(d, dim)
}

export const creditDay = (item, key, year, month) => payDayIn(item[key], year, month, item.creditDayType)

// Next date money is actually credited/paid for a recurring item
export function nextCredit(item, dayKey = 'payDay', today = new Date()) {
  const t = monthIdx(today)
  for (let idx = t; idx < t + 37; idx++) {
    const amt = recurringInMonth(item, idx, t)
    if (!amt) continue
    const y = Math.floor(idx / 12)
    const m = idx % 12
    const day = creditDay(item, dayKey, y, m)
    if (idx === t && day && day < today.getDate()) continue
    return { date: new Date(y, m, day || 1), amount: amt, dayKnown: !!day }
  }
  return null
}

// Next change (increment) date & amount for display
export function nextChange(item, today = new Date()) {
  const t = monthIdx(today)
  const e = parseDate(item.endDate)
  const cands = []
  // next recorded (future) change
  const fut = (item._revs || []).find((r) => { const d = parseDate(r.effectiveDate); return d && monthIdx(d) > t })
  if (fut) { const d = parseDate(fut.effectiveDate); cands.push({ idx: monthIdx(d), date: d, recorded: true }) }
  // next scheduled hike under the rule in force now
  const { seg, growthStart } = segmentAt(item, t)
  const s = parseDate(growthStart)
  if (s && seg.changeType && seg.changeType !== 'None' && num(seg.changeValue)) {
    const every = Math.max(1, num(seg.changeEvery) || 12)
    const steps = Math.max(0, Math.floor((t - monthIdx(s)) / every)) + 1
    const idx = monthIdx(s) + steps * every
    const dt = idxToDate(idx)
    cands.push({ idx, date: new Date(dt.getFullYear(), dt.getMonth(), Math.min(s.getDate(), daysInMonth(dt.getFullYear(), dt.getMonth()))) })
  }
  const c = cands.filter((x) => !(e && x.idx > monthIdx(e))).sort((a, b) => a.idx - b.idx)[0]
  if (!c) return null
  const amount = item.monthlyContribution !== undefined && item.amount === undefined
    ? num(segmentAt(item, c.idx).seg.monthlyContribution)
    : payoutAmount(item, c.idx, { ignoreFirst: true })
  return { date: c.date, amount, recorded: !!c.recorded }
}

// Full value history for display: start + every recorded change, with what it replaced
export function valueHistory(item, field = 'amount') {
  const revs = item._revs || []
  const rows = []
  const valueAt = (idx, upto) =>
    field === 'amount' ? grownAmount(item, idx, revs.slice(0, upto)) : num(segmentAt(item, idx, revs.slice(0, upto)).seg[field])
  rows.push({ start: true, date: item.startDate, value: num(item[field]), seg: item })
  revs.forEach((r, i) => {
    const d = parseDate(r.effectiveDate)
    if (!d) return
    const idx = monthIdx(d)
    const before = valueAt(idx - 1, i) // what was being paid the month before
    const planned = valueAt(idx, i) // what the old plan expected from this date
    const value = valueAt(idx, i + 1)
    rows.push({ rev: r, date: r.effectiveDate, value, before, planned, seg: segmentAt(item, idx, revs.slice(0, i + 1)).seg })
  })
  return rows
}

/* ---------- Loans / EMIs ----------
 * Works with whatever the user knows. Running loans: EMI + any two of
 * (first EMI date, last EMI date, total EMIs, EMIs already paid). Interest rate,
 * loan amount and outstanding balance are optional; missing values are estimated.
 */

export function calcEmi(P, annualRate, n) {
  const r = annualRate / 1200
  if (!P || !n) return 0
  if (!r) return P / n
  return (P * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1)
}

// Annual interest rate (%) implied by principal, EMI and number of EMIs
export function solveRate(P, E, n) {
  if (!P || !E || !n || E * n <= P) return 0
  let lo = 0
  let hi = 100
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2
    if (calcEmi(P, mid, n) > E) hi = mid
    else lo = mid
  }
  return Math.round(((lo + hi) / 2) * 100) / 100
}

// Present value of remaining EMIs (= principal outstanding) at a monthly rate
const pv = (E, r, k) => (k <= 0 ? 0 : r ? (E * (1 - Math.pow(1 + r, -k))) / r : E * k)

const emiDateIn = (idx, day) => {
  const y = Math.floor(idx / 12)
  const m = idx % 12
  return new Date(y, m, Math.min(day, daysInMonth(y, m)))
}

export function validateLoan(l) {
  const has = (k) => l[k] !== '' && l[k] != null
  if (!has('emiAmount') && !(has('principal') && has('interestRate') && has('tenureMonths')))
    return 'Enter the monthly EMI (or loan amount + interest rate + tenure so it can be calculated).'
  const ok = has('endDate') || (has('startDate') && has('tenureMonths')) || (has('paidEmis') && has('tenureMonths'))
  if (!ok) return 'Enter the last EMI date, OR the first EMI date + total EMIs, OR EMIs paid + total EMIs.'
  return null
}

export function loanInfo(l, today = new Date()) {
  const has = (k) => l[k] !== '' && l[k] != null
  const t = monthIdx(today)
  let start = parseDate(l.startDate)
  let end = parseDate(l.endDate)
  const emiDay = num(l.emiDay) || (start ? start.getDate() : end ? end.getDate() : 5)
  const dayIn = (idx) => Math.min(emiDay, daysInMonth(Math.floor(idx / 12), idx % 12))
  // last month whose EMI has already been debited (as of today)
  const lastDebitedIdx = today.getDate() >= dayIn(t) ? t : t - 1
  let n = Math.round(num(l.tenureMonths))
  let paidGiven = has('paidEmis') ? Math.max(0, Math.round(num(l.paidEmis))) : null
  let startIdx = start ? monthIdx(start) : null
  let endIdx = end ? monthIdx(end) : null

  if (!n && startIdx != null && endIdx != null) n = endIdx - startIdx + 1
  if (!n && endIdx != null && paidGiven != null) n = paidGiven + Math.max(0, endIdx - lastDebitedIdx)
  if (endIdx == null && n) {
    if (startIdx != null && paidGiven == null) endIdx = startIdx + n - 1
    else if (paidGiven != null) endIdx = lastDebitedIdx + (n - paidGiven)
  }
  if (endIdx != null && n) startIdx = endIdx - n + 1
  n = Math.max(0, n)

  let paid
  if (paidGiven != null) paid = Math.min(paidGiven, n)
  else if (startIdx != null) paid = Math.min(Math.max(0, lastDebitedIdx - startIdx + 1), n)
  else paid = 0
  const remaining = Math.max(0, n - paid)

  // money
  let P = num(l.principal)
  let E = num(l.emiAmount)
  let rate = num(l.interestRate)
  let rateEstimated = false
  let principalEstimated = false
  if (!E && P && n) E = calcEmi(P, rate, n)
  if (!has('interestRate') && P && E && n) { rate = solveRate(P, E, n); rateEstimated = true }
  const r = rate / 1200
  if (!P && has('interestRate') && E && n) { P = pv(E, r, n); principalEstimated = true }

  let outstanding = null // principal still owed
  if (has('outstandingNow')) outstanding = num(l.outstandingNow)
  else if (P) outstanding = pv(E, r, remaining)
  if (!remaining) outstanding = 0

  const nextIdx = remaining > 0 && endIdx != null ? endIdx - remaining + 1 : null

  return {
    ...l,
    emi: E,
    principal: P,
    principalEstimated,
    rate,
    rateEstimated,
    hasRate: has('interestRate') || rateEstimated,
    tenure: n,
    paid,
    remaining,
    outstanding: outstanding ?? E * remaining, // for totals: principal if known, else EMIs left
    outstandingKnown: outstanding != null,
    progress: n ? paid / n : 0,
    totalPayable: E * n,
    totalInterest: P ? Math.max(0, E * n - P) : null,
    paidAmount: E * paid,
    remainingAmount: E * remaining,
    startIdx,
    endIdx,
    emiDay,
    emiDayIn: dayIn,
    startDate: startIdx != null ? emiDateIn(startIdx, emiDay) : null,
    nextDate: nextIdx != null ? emiDateIn(nextIdx, emiDay) : null,
    endDate: endIdx != null ? emiDateIn(endIdx, emiDay) : null,
    closed: n > 0 && remaining === 0,
    invalid: !n || endIdx == null,
  }
}

export const loanEmiInMonth = (info, idx) =>
  info.startIdx != null && idx >= info.startIdx && idx <= info.endIdx ? info.emi : 0

// Outstanding after a future month idx (for the forecast)
export function loanBalanceAt(info, idx, today = new Date()) {
  if (info.invalid) return 0
  const lastDebited = today.getDate() >= info.emiDayIn(monthIdx(today)) ? monthIdx(today) : monthIdx(today) - 1
  const extraPaid = Math.max(0, Math.min(idx, info.endIdx) - lastDebited)
  const rem = Math.max(0, info.remaining - extraPaid)
  if (!rem) return 0
  if (info.outstandingKnown && info.remaining) {
    // scale using the loan's own rate (or straight-line if unknown)
    const r = info.rate / 1200
    return info.principal || info.hasRate ? pv(info.emi, r, rem) * (info.outstanding / (pv(info.emi, r, info.remaining) || 1)) : info.outstanding * (rem / info.remaining)
  }
  return info.emi * rem
}

export function amortization(l) {
  const info = loanInfo(l)
  if (info.invalid) return []
  const r = info.rate / 1200
  const split = !!info.principal
  let bal = info.principal
  const rows = []
  for (let k = 0; k < info.tenure; k++) {
    const idx = info.startIdx + k
    const row = { no: k + 1, date: emiDateIn(idx, info.emiDay), emi: info.emi, paid: k < info.paid }
    if (split) {
      const interest = bal * r
      const principal = Math.min(bal, info.emi - interest)
      bal = Math.max(0, bal - principal)
      Object.assign(row, { interest, principal, balance: bal })
    } else {
      row.balance = info.emi * (info.tenure - k - 1) // EMIs still to pay after this one
    }
    rows.push(row)
  }
  return rows
}

/* ---------- Savings ---------- */

export function contributionInMonth(s, idx) {
  if (!isActive(s, idx)) return 0
  return num(segmentAt(s, idx).seg.monthlyContribution)
}

export function monthsToGoal(s) {
  const goal = num(s.goalAmount)
  let bal = num(s.currentBalance)
  if (!goal) return null
  if (bal >= goal) return 0
  const c = num(s.monthlyContribution)
  const r = num(s.expectedReturn) / 1200
  for (let m = 1; m <= 600; m++) {
    bal = bal * (1 + r) + c
    if (bal >= goal) return m
  }
  return Infinity
}

/* ---------- Snapshot (current month) ---------- */

export function snapshot(data, today = new Date()) {
  const idx = monthIdx(today)
  const loans = data.Loans.map((l) => loanInfo(l, today))

  const monthlyIncome = data.Incomes.reduce((a, i) => a + monthlyEquivalent(i, idx), 0)
  let needs = 0
  let wants = 0
  const categories = {}
  data.Expenses.forEach((e) => {
    const v = monthlyEquivalent(e, idx)
    if (!v) return
    if (e.needWant === 'Want') wants += v
    else needs += v
    const c = e.category || 'Other'
    categories[c] = (categories[c] || 0) + v
  })
  const monthlyExpenses = needs + wants
  const monthlyEMI = loans.reduce((a, l) => a + loanEmiInMonth(l, idx), 0)
  if (monthlyEMI) categories['EMIs'] = monthlyEMI
  const monthlyContrib = data.Savings.reduce((a, s) => a + contributionInMonth(s, idx), 0)
  const surplus = monthlyIncome - monthlyExpenses - monthlyEMI - monthlyContrib

  const totalSavings = data.Savings.reduce((a, s) => a + num(s.currentBalance), 0)
  const liquidSavings = data.Savings.filter((s) => s.liquid === 'Yes').reduce((a, s) => a + num(s.currentBalance), 0)
  const totalDebt = loans.reduce((a, l) => a + l.outstanding, 0)
  const toCollect = (data.Receivables || []).reduce((a, r) => a + recvState(r).remaining, 0)

  const incomeBySource = {}
  data.Incomes.forEach((i) => {
    const v = monthlyEquivalent(i, idx)
    if (v) incomeBySource[i.source || i.name] = (incomeBySource[i.source || i.name] || 0) + v
  })

  return {
    idx, loans, monthlyIncome, monthlyExpenses, needs, wants, monthlyEMI, monthlyContrib, surplus,
    totalSavings, liquidSavings, totalDebt, toCollect, netWorth: totalSavings + toCollect - totalDebt, categories, incomeBySource,
  }
}

/* ---------- Cash events by month (this month, upcoming) ---------- */

// All money movements in month idx, with exact dates where known
export function monthItems(data, idx) {
  const y = Math.floor(idx / 12)
  const m = idx % 12
  const items = []
  const at = (d) => (d ? new Date(y, m, d) : null)
  data.Incomes.forEach((i) => {
    const v = recurringInMonth(i, idx, idx)
    if (v) items.push({ kind: 'in', name: i.name, sub: i.source || i.category, amount: v, date: at(creditDay(i, 'payDay', y, m)) })
  })
  data.Expenses.forEach((e) => {
    const v = recurringInMonth(e, idx, idx)
    if (v) items.push({ kind: 'out', sheet: 'Expenses', id: e.id, name: e.name, sub: [e.category, e.paymentMode].filter(Boolean).join(' · '), amount: v, date: at(creditDay(e, 'dueDay', y, m)) })
  })
  data.Loans.forEach((l) => {
    const info = loanInfo(l)
    const v = loanEmiInMonth(info, idx)
    if (v) items.push({ kind: 'emi', sheet: 'Loans', id: l.id, name: l.name, sub: `EMI${l.debitAccount ? ' · ' + l.debitAccount : l.lender ? ' · ' + l.lender : ''}`, amount: v, date: at(info.emiDayIn(idx)) })
  })
  data.Savings.forEach((s) => {
    const v = contributionInMonth(s, idx)
    if (v) items.push({ kind: 'save', name: s.name, sub: `Saving${s.location ? ' · ' + s.location : ''}`, amount: v, date: null })
  })
  data.OneTime.forEach((o) => {
    const d = parseDate(o.date)
    if (!d || monthIdx(d) !== idx) return
    items.push({ kind: o.kind === 'Income' ? 'in' : 'out', sheet: 'OneTime', id: o.id, name: o.name, sub: `One-time · ${o.category || ''}`, amount: num(o.amount), date: d, oneTime: true, status: o.status })
  })
  return items.sort((a, b) => (a.date ? a.date.getDate() : 99) - (b.date ? b.date.getDate() : 99))
}

// Which dated dues have been ticked as paid (Payments tab)
const paidIds = (data) => new Set((data.Payments || []).map((p) => String(p.id)))
const isPaid = (set, i) => !!(i.id && i.date && set.has(paymentId(i.id, i.date)))
// EMIs / bills / planned one-time spends are tracked with paid ticks
const isTracked = (i) => i.kind === 'emi' || (i.kind === 'out' && (i.sheet === 'Expenses' || (i.sheet === 'OneTime' && i.status === 'Planned')))

export function thisMonth(data, today = new Date(), { since } = {}) {
  const idx = monthIdx(today)
  const day = today.getDate()
  const paid = paidIds(data)
  const from = parseDate(since)
  const items = monthItems(data, idx).map((i) => {
    const ticked = isPaid(paid, i)
    let done
    if (ticked || (i.oneTime && i.status === 'Done')) done = true
    // tracked dues since the tracking date stay pending until ticked, even if the date has passed
    else if (from && i.date && i.date >= from && isTracked(i)) done = false
    else done = i.date ? i.date.getDate() <= day : null
    return { ...i, paid: ticked, day: i.date ? i.date.getDate() : null, done }
  })
  const out = items.filter((i) => i.kind !== 'in')
  const sum = (arr) => arr.reduce((a, i) => a + i.amount, 0)
  const lastDay = daysInMonth(today.getFullYear(), today.getMonth())
  return {
    items,
    daysLeft: lastDay - day,
    incomeTotal: sum(items.filter((i) => i.kind === 'in')),
    incomePending: sum(items.filter((i) => i.kind === 'in' && i.done === false)),
    outTotal: sum(out),
    outPending: sum(out.filter((i) => i.done !== true)),
    spendTotal: sum(out.filter((i) => i.kind !== 'save')),
    saveTotal: sum(out.filter((i) => i.kind === 'save')),
  }
}

// Dated money movements in the next `days` days (today included)
export function upcoming(data, days = 30, today = new Date()) {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const end = new Date(start.getTime() + days * 86400000)
  const out = []
  const paid = paidIds(data)
  for (let idx = monthIdx(start); idx <= monthIdx(end); idx++) {
    monthItems(data, idx).forEach((i) => {
      if (i.date && i.date >= start && i.date <= end && !(i.oneTime && i.status === 'Done')) out.push({ ...i, paid: isPaid(paid, i) })
    })
  }
  return out.sort((a, b) => a.date - b.date)
}

/* ---------- Dues & reminders ---------- */
const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const paymentId = (itemId, date) => `pay-${itemId}-${isoDay(date)}`

/**
 * EMIs (and optionally bills / planned one-time spends) due from `since` up to `days` ahead,
 * each with paid status from the Payments tab. Unpaid past dues are "overdue".
 */
export function dues(data, { days = 20, includeBills = true, since, today = new Date() } = {}) {
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const end = new Date(t0.getTime() + days * 86400000)
  const from = parseDate(since) || t0
  const paid = new Map((data.Payments || []).map((p) => [p.id, p]))
  const out = []
  for (let idx = monthIdx(from); idx <= monthIdx(end); idx++) {
    monthItems(data, idx).forEach((i) => {
      if (!i.date || !i.id) return
      const isEmi = i.kind === 'emi'
      const isBill = i.kind === 'out' && (i.sheet === 'Expenses' || (i.sheet === 'OneTime' && i.status === 'Planned'))
      if (!isEmi && !(includeBills && isBill)) return
      if (i.date < from || i.date > end) return
      const id = paymentId(i.id, i.date)
      const p = paid.get(id)
      const daysLeft = Math.round((i.date - t0) / 86400000)
      out.push({
        ...i, payId: id, paid: !!p, paidOn: p?.paidOn, daysLeft,
        status: p ? 'paid' : daysLeft < 0 ? 'overdue' : daysLeft === 0 ? 'today' : 'upcoming',
      })
    })
  }
  // money borrowed (e.g. for an event) with a give-back date
  ;(data.OneTime || []).forEach((o) => {
    if (!isBorrowed(o)) return
    const dt = parseDate(o.repayBy)
    if (!dt || dt > end || (dt < from && o.repaid === 'Yes')) return
    const paidBack = o.repaid === 'Yes'
    const daysLeft = Math.round((dt - t0) / 86400000)
    out.push({
      kind: 'payback', sheet: 'OneTime', id: o.id, row: o, name: `Give back to ${o.borrowedFrom || 'someone'}`,
      sub: `Borrowed for ${o.name}`, amount: num(o.amount), date: dt, payId: `back-${o.id}`, paid: paidBack, paidOn: o.repaidOn,
      daysLeft, status: paidBack ? 'paid' : daysLeft < 0 ? 'overdue' : daysLeft === 0 ? 'today' : 'upcoming',
    })
  })
  // money others owe you (lent / your share of a split) with a take-back date
  ;(data.Receivables || []).forEach((r) => {
    const dt = parseDate(r.dueBy)
    const st = recvState(r)
    if (!dt || dt > end || (dt < from && st.full)) return
    const got = st.full
    const daysLeft = Math.round((dt - t0) / 86400000)
    out.push({
      kind: 'collect', sheet: 'Receivables', id: r.id, row: r, name: `Collect from ${r.person || 'someone'}`,
      sub: `${r.kind === 'Lent' ? `Lent · ${r.title}` : `Share of ${r.title}`}${st.partial ? ` · ${inr(st.got)} of ${inr(num(r.amount))} received` : ''}`,
      amount: got ? num(r.amount) : st.remaining, date: dt, payId: `get-${r.id}`,
      paid: got, paidOn: r.receivedOn, daysLeft, status: got ? 'paid' : daysLeft < 0 ? 'overdue' : daysLeft === 0 ? 'today' : 'upcoming',
    })
  })
  const rank = { overdue: 0, today: 1, upcoming: 2, paid: 3 }
  out.sort((a, b) => rank[a.status] - rank[b.status] || a.date - b.date)
  const open = out.filter((d) => !d.paid)
  return {
    list: out,
    open,
    overdue: open.filter((d) => d.status === 'overdue'),
    openTotal: open.filter((d) => d.kind !== 'collect').reduce((a, d) => a + d.amount, 0),
    collectTotal: open.filter((d) => d.kind === 'collect').reduce((a, d) => a + d.amount, 0),
    soon: open.filter((d) => d.daysLeft <= 3),
  }
}

/* ---------- Monthly projection ---------- */

export function buildProjection(data, months = 12, today = new Date()) {
  const t = monthIdx(today)
  const loans = data.Loans.map((l) => loanInfo(l, today))
  let balances = data.Savings.map((s) => num(s.currentBalance))
  let cum = 0
  let debt = loans.reduce((a, l) => a + l.outstanding, 0)
  const rows = []

  for (let i = 0; i < months; i++) {
    const idx = t + i
    const income = data.Incomes.reduce((a, x) => a + recurringInMonth(x, idx, t), 0)
    const expenses = data.Expenses.reduce((a, x) => a + recurringInMonth(x, idx, t), 0)
    const emi = loans.reduce((a, l) => a + loanEmiInMonth(l, idx), 0)
    const contrib = data.Savings.reduce((a, s) => a + contributionInMonth(s, idx), 0)
    let oneIncome = 0
    let oneExpense = 0
    const events = []
    data.OneTime.forEach((o) => {
      const d = parseDate(o.date)
      if (!d || monthIdx(d) !== idx) return
      if (o.kind === 'Income') oneIncome += num(o.amount)
      else oneExpense += num(o.amount)
      events.push(o)
    })
    // lent / split: others' shares leave on the date, come back when received (or by the take-back date)
    ;(data.Receivables || []).forEach((r) => {
      const out = parseDate(r.date)
      if (out && monthIdx(out) === idx && idx >= t) { oneExpense += num(r.amount); events.push({ name: r.kind === 'Lent' ? `Lent to ${r.person}` : `Paid ${r.person}'s share (${r.title})`, kind: 'Expense' }) }
      const st = recvState(r)
      st.list.forEach((x) => {
        const on = parseDate(x.on)
        if (on && monthIdx(on) === idx && idx >= t) { oneIncome += num(x.amt); events.push({ name: `${r.person} paid back ${inr(num(x.amt))}`, kind: 'Income' }) }
      })
      const due = parseDate(r.dueBy)
      if (st.remaining > 0 && due && Math.max(monthIdx(due), t) === idx) { oneIncome += st.remaining; events.push({ name: `${r.person} returns ${inr(st.remaining)}`, kind: 'Income' }) }
    })
    // loans ending / incomes ending this month
    loans.forEach((l) => { if (l.endIdx === idx) events.push({ name: `${l.name} last EMI`, kind: 'Info' }) })
    data.Incomes.forEach((x) => {
      const e = parseDate(x.endDate)
      if (e && monthIdx(e) === idx) events.push({ name: `${x.name} ends`, kind: 'Info' })
      if (freqOf(x) !== 1) {
        const v = recurringInMonth(x, idx, t)
        if (v) events.push({ name: `${x.name} credited (${inr(v)})`, kind: 'Income' })
      }
    })

    balances = balances.map((b, k) => {
      const s = data.Savings[k]
      return b * (1 + num(s.expectedReturn) / 1200) + contributionInMonth(s, idx)
    })
    debt = loans.reduce((a, l) => a + loanBalanceAt(l, idx, today), 0)

    const totalIn = income + oneIncome
    const totalOut = expenses + emi + oneExpense
    const net = totalIn - totalOut - contrib
    cum += net
    rows.push({
      idx, label: monthLabel(idx), income, oneIncome, totalIn, expenses, emi, oneExpense, contrib,
      totalOut, net, cum, savings: balances.reduce((a, b) => a + b, 0), debt, events,
    })
  }
  return rows
}

/* ---------- Events: festivals, functions, occasions ---------- */
export const isBorrowed = (o) => o.fundSource === 'Borrowed from someone'

export function eventSummary(data, ev, today = new Date()) {
  const items = (data.OneTime || []).filter((o) => o.eventId === ev.id && o.kind !== 'Income')
  const spent = items.reduce((a, o) => a + num(o.amount), 0)
  const hasBudget = num(ev.budget) > 0
  const budget = hasBudget ? num(ev.budget) : spent
  const group = (key, fallback) => {
    const m = {}
    items.forEach((o) => { const k = o[key] || fallback; m[k] = (m[k] || 0) + num(o.amount) })
    return Object.entries(m).sort((a, b) => b[1] - a[1])
  }
  const borrowed = items.filter(isBorrowed)
  const owe = {}
  borrowed.forEach((o) => {
    const k = (o.borrowedFrom || 'Someone').trim()
    const p = (owe[k] = owe[k] || { person: k, total: 0, open: 0, items: [] })
    p.total += num(o.amount)
    if (o.repaid !== 'Yes') p.open += num(o.amount)
    p.items.push(o)
  })
  const start = parseDate(ev.startDate)
  const end = parseDate(ev.endDate) || start
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const phase = !start ? 'Upcoming' : t0 < start ? 'Upcoming' : end && t0 > end ? 'Done' : 'Ongoing'
  return {
    items, spent, budget, hasBudget,
    left: budget - spent,
    over: hasBudget && spent > budget,
    pct: budget ? spent / budget : 0,
    byCategory: group('category', 'Other'),
    byMode: group('paidVia', 'UPI'),
    own: items.filter((o) => !isBorrowed(o)).reduce((a, o) => a + num(o.amount), 0),
    borrowedTotal: borrowed.reduce((a, o) => a + num(o.amount), 0),
    toGiveBack: Object.values(owe).reduce((a, p) => a + p.open, 0),
    owe: Object.values(owe).sort((a, b) => b.open - a.open),
    phase,
  }
}

/* ---------- Lent money & split expenses (others owe me) ----------
 * Receivables tab: one row per person who owes you, rows of one transaction share a groupId.
 */
// Part payments: each share keeps a JSON log of receipts [{amt, on}]
export function recvState(r) {
  let list = []
  try { list = typeof r.receipts === 'string' ? (r.receipts ? JSON.parse(r.receipts) : []) : Array.isArray(r.receipts) ? r.receipts : [] } catch { list = [] }
  if (!list.length && r.received === 'Yes') list = [{ amt: num(r.amount), on: r.receivedOn || r.date }] // rows saved before part payments existed
  const got = list.reduce((a, x) => a + num(x.amt), 0)
  const amount = num(r.amount)
  const remaining = Math.max(0, Math.round((amount - got) * 100) / 100)
  return { list, got, remaining, full: remaining < 0.5, partial: got > 0 && remaining >= 0.5 }
}

export const withReceipts = (r, list) => {
  const got = list.reduce((a, x) => a + num(x.amt), 0)
  const full = num(r.amount) - got < 0.5
  return { ...r, receipts: JSON.stringify(list), receivedAmount: Math.round(got * 100) / 100, received: full ? 'Yes' : 'No', receivedOn: full ? list[list.length - 1]?.on || '' : '' }
}
// add money received for one share (capped at what's left)
export function addReceipt(r, amt, on) {
  const st = recvState(r)
  const x = Math.min(num(amt), st.remaining)
  if (x <= 0) return r
  return withReceipts(r, [...st.list, { amt: Math.round(x * 100) / 100, on }])
}
export function undoLastReceipt(r) {
  const st = recvState(r)
  return withReceipts(r, st.list.slice(0, -1))
}
// money received from a person: fill their oldest open shares first
export function allocateFromPerson(rows, amt, on) {
  let left = num(amt)
  const out = []
  ;[...rows].sort((a, b) => String(a.dueBy || a.date).localeCompare(String(b.dueBy || b.date))).forEach((r) => {
    const st = recvState(r)
    if (left <= 0.005 || st.full) return
    const x = Math.min(left, st.remaining)
    out.push(addReceipt(r, x, on))
    left -= x
  })
  return { rows: out, extra: Math.max(0, Math.round(left * 100) / 100) }
}

export function receivables(data, today = new Date()) {
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const rows = data.Receivables || []
  const groups = {}
  rows.forEach((r) => {
    const g = (groups[r.groupId] = groups[r.groupId] || {
      groupId: r.groupId, title: r.title, kind: r.kind, date: r.date, total: num(r.total), myShare: num(r.myShare),
      includeMe: r.includeMe, splitMode: r.splitMode, paidVia: r.paidVia, dueBy: r.dueBy, eventId: r.eventId, notes: r.notes,
      myShareExpenseId: r.myShareExpenseId, rows: [], open: 0, collected: 0,
    })
    g.rows.push(r)
    const st = recvState(r)
    g.collected += st.got
    g.open += st.remaining
  })
  const people = {}
  rows.forEach((r) => {
    const k = (r.person || 'Someone').trim()
    const key = k.toLowerCase()
    const p = (people[key] = people[key] || { name: k, open: 0, total: 0, overdue: 0, rows: [], nextDue: null })
    p.total += num(r.amount)
    p.rows.push(r)
    const st = recvState(r)
    p.got = (p.got || 0) + st.got
    if (!st.full) {
      p.open += st.remaining
      const d = parseDate(r.dueBy)
      if (d && d < t0) p.overdue += st.remaining
      if (d && (!p.nextDue || d < p.nextDue)) p.nextDue = d
    }
  })
  const g = Object.values(groups).map((x) => ({ ...x, rows: x.rows.sort((a, b) => String(a.id).localeCompare(String(b.id))), settled: x.open < 0.5 }))
  g.sort((a, b) => (a.settled - b.settled) || String(b.date).localeCompare(String(a.date)))
  const ppl = Object.values(people).sort((a, b) => b.open - a.open || a.name.localeCompare(b.name))
  return {
    groups: g,
    people: ppl,
    totalOpen: ppl.reduce((a, p) => a + p.open, 0),
    overdue: ppl.reduce((a, p) => a + p.overdue, 0),
    names: ppl.map((p) => p.name),
  }
}

/* ---------- Goals: can I reach this amount by this date? ----------
 * Free cash from the forecast is shared between active goals (higher priority / earlier date first).
 * "Spare savings" = liquid savings above an emergency reserve (3 months of expenses + EMIs).
 * Emergency goals may also use the reserve itself.
 */
export const GOAL_TYPES = ['Purchase', 'Occasion / event', 'Travel', 'Emergency / urgent', 'Education', 'Home / vehicle', 'Other']
const PRIO = { High: 0, Medium: 1, Low: 2 }
const isEmergency = (g) => /emergency/i.test(g.goalType || '')

export function planGoals(data, today = new Date(), { extra, reserveMonths = 3 } = {}) {
  const H = 60
  const t = monthIdx(today)
  const proj = buildProjection(data, H, today)
  const s = snapshot(data, today)
  const outflow = s.monthlyExpenses + s.monthlyEMI
  const reserve = outflow * reserveMonths
  let spare = Math.max(0, s.liquidSavings - reserve)
  let reserveLeft = Math.min(reserve, s.liquidSavings)
  const free = proj.map((r) => Math.max(0, r.net))
  const takenBy = proj.map(() => []) // which goals use each month's free cash
  const avgFree = free.slice(0, 12).reduce((a, b) => a + b, 0) / 12

  let goals = (data.Goals || []).filter((g) => (g.status || 'Active') === 'Active')
  if (extra) goals = [...goals, extra]
  goals = [...goals].sort((a, b) =>
    (isEmergency(b) - isEmergency(a)) || (PRIO[a.priority] ?? 1) - (PRIO[b.priority] ?? 1) || String(a.targetDate).localeCompare(String(b.targetDate)))

  const wants = data.Expenses.filter((e) => e.needWant === 'Want')
    .map((e) => ({ name: e.name, v: monthlyEquivalent(e, t) })).filter((w) => w.v > 0).sort((a, b) => b.v - a.v)

  const results = {}
  goals.forEach((g) => {
    const target = num(g.targetAmount)
    const saved = num(g.savedSoFar)
    const need = Math.max(0, target - saved)
    const d = parseDate(g.targetDate) || addMonths(today, 12)
    const m = Math.min(H, Math.max(1, monthIdx(d) - t + 1))
    const mode = g.fundFrom || 'Free cash + spare savings'
    const useFree = mode !== 'Savings only'
    const useSpare = mode !== 'Free cash only'
    const emergency = isEmergency(g)

    let rem = need
    let fromFree = 0
    let fromSpare = 0
    let fromReserve = 0
    if (useFree) for (let i = 0; i < m && rem > 0.5; i++) {
      const x = Math.min(free[i], rem)
      free[i] -= x; rem -= x; fromFree += x
      if (x > 0) takenBy[i].push({ name: g.name, amt: x })
    }
    if (useSpare && rem > 0.5) { const x = Math.min(spare, rem); spare -= x; rem -= x; fromSpare = x }
    if (emergency && rem > 0.5) { const x = Math.min(reserveLeft, rem); reserveLeft -= x; rem -= x; fromReserve = x }
    const shortfall = Math.max(0, rem)
    const ok = shortfall <= 0.5

    // earliest month it would be fully funded from future free cash (simulation only)
    let earliest = null
    if (!ok) {
      let r = shortfall
      for (let i = m; i < H; i++) { r -= free[i]; if (r <= 0.5) { earliest = idxToDate(t + i); break } }
    }

    const perMonth = need / m
    const status = need <= 0 ? 'Funded' : ok ? (fromReserve ? 'Uses emergency fund' : fromSpare ? 'Uses savings' : 'On track') : 'Short'
    const tips = []
    if (need <= 0) tips.push('Fully funded with what you have already set aside 🎉')
    else if (ok) {
      if (fromFree) tips.push(m > 1 ? `Set aside about ${inr(Math.ceil(fromFree / m))}/month from free cash for ${m} months.` : `Use ${inr(fromFree)} from this month's free cash.`)
      if (fromSpare) tips.push(`Use ${inr(fromSpare)} from spare savings (you still keep a ${reserveMonths}-month emergency reserve of ${inr(reserve)}).`)
      if (fromReserve) tips.push(`This uses ${inr(fromReserve)} of your emergency fund — refill it afterwards at ${inr(Math.ceil(fromReserve / 6))}/month over 6 months.`)
      if (!isEmergency(g) && m > 1 && avgFree) tips.push(`After this goal you'd still have about ${inr(Math.max(0, avgFree - fromFree / m))}/month of free cash on average.`)
    } else {
      const gapPm = shortfall / m
      tips.push(m > 1 ? `You're short by ${inr(shortfall)} by ${fmtDate(d)} — that's ${inr(Math.ceil(gapPm))} more per month.` : `You're short by ${inr(shortfall)} this month.`)
      // cut wants
      let acc = 0
      const cut = []
      for (const w of wants) { if (acc >= gapPm) break; cut.push(w); acc += w.v }
      if (cut.length) tips.push(`Cut or pause ${cut.map((w) => `${w.name} (${inr(w.v)})`).join(', ')} — saves ${inr(acc)}/month${acc >= gapPm ? ', enough to close the gap' : ''}.`)
      if (s.monthlyContrib) tips.push(`Temporarily reduce SIP/RD contributions by ${inr(Math.min(s.monthlyContrib, Math.ceil(gapPm)))}${m > 1 ? `/month until ${fmtDate(d)}` : ' this month'}${s.monthlyContrib >= gapPm ? ' — this alone closes the gap' : ''}.`)
      const others = {}
      for (let i = 0; i < m; i++) takenBy[i].forEach((x) => { if (x.name !== g.name) others[x.name] = (others[x.name] || 0) + x.amt })
      const otherList = Object.entries(others).sort((a, b) => b[1] - a[1])
      if (otherList.length)
        tips.push(`Free cash until then is already planned for ${otherList.map(([n, v]) => `${n} (${inr(v)})`).join(', ')} — move their dates or lower their priority to free it up.`)
      if (!emergency && s.liquidSavings >= shortfall + fromSpare) {
        const left = s.liquidSavings - shortfall - fromSpare
        tips.push(`You could pay from savings today, but it leaves ${inr(left)} — only ${outflow ? (left / outflow).toFixed(1) : '∞'} months of emergency cover (keep at least ${reserveMonths}).`)
      }
      if (!useSpare && spare >= shortfall) tips.push(`Allow this goal to use spare savings — ${inr(spare)} is available above your emergency reserve.`)
      if (earliest) tips.push(`Or move the date to ${earliest.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })} — it's fully funded by then at your current pace.`)
      else tips.push('At your current pace it is not reachable within 5 years — consider a smaller target or extra income.')
      if (target - shortfall >= 1000) tips.push(`Or aim lower: about ${inr(target - shortfall)} is affordable by ${fmtDate(d)}.`)
      else tips.push(`Higher-priority goals use up the free cash until then — raise this goal's priority or move its date.`)
      tips.push(`Or add ${inr(Math.ceil(gapPm))}${m > 1 ? '/month' : ''} of extra income (freelance, overtime, selling unused items).`)
      if (!emergency && s.liquidSavings > reserve * 0.5 && spare < shortfall)
        tips.push(`Avoid dipping into your emergency fund (${inr(Math.min(s.liquidSavings, reserve))}) for a planned goal.`)
    }
    results[g.id] = {
      goal: g, target, saved, need, months: m, date: d, perMonth, fromFree, fromSpare, fromReserve, shortfall, ok, status, earliest, tips,
      progress: target ? Math.min(1, saved / target) : 0,
      fundedPct: need ? Math.min(1, (need - shortfall) / need) : 1,
    }
  })

  const list = Object.values(results)
  return {
    results,
    list,
    reserve,
    spareLeft: spare,
    totalNeed: list.filter((r) => r.goal.id !== extra?.id).reduce((a, r) => a + r.need, 0),
    monthlySetAside: list.filter((r) => r.goal.id !== extra?.id).reduce((a, r) => a + (r.months ? r.fromFree / r.months : 0), 0),
    avgFree,
  }
}

/* ---------- Financial health insights ---------- */

export function insights(data, today = new Date()) {
  const s = snapshot(data, today)
  const proj = buildProjection(data, 12, today)
  const positives = []
  const negatives = []
  const tips = []
  const I = s.monthlyIncome

  if (!I) {
    return {
      score: 0, grade: 'No data', s, proj, metrics: [],
      positives, negatives: ['No active income added yet.'],
      tips: ['Start by adding your incomes, then expenses, EMIs and savings to unlock insights.'],
    }
  }

  const consumed = s.monthlyExpenses + s.monthlyEMI
  const saveRate = (I - consumed) / I
  const foir = s.monthlyEMI / I
  const efMonths = consumed ? s.liquidSavings / consumed : 99
  const wantsRatio = s.wants / I
  const needsRatio = (s.needs + s.monthlyEMI) / I
  const negMonths = proj.filter((r) => r.net < 0)
  const debtToIncome = s.totalDebt / (I * 12)

  // Score (0-100)
  let score = 0
  score += saveRate >= 0.3 ? 25 : saveRate >= 0.2 ? 20 : saveRate >= 0.1 ? 12 : saveRate > 0 ? 6 : 0
  score += foir <= 0.2 ? 25 : foir <= 0.3 ? 20 : foir <= 0.4 ? 12 : foir <= 0.5 ? 5 : 0
  score += efMonths >= 6 ? 25 : efMonths >= 3 ? 16 : efMonths >= 1 ? 8 : 0
  score += wantsRatio <= 0.3 ? 15 : wantsRatio <= 0.4 ? 9 : wantsRatio <= 0.5 ? 3 : 0
  score += Math.max(0, 10 - negMonths.length * 2)
  const grade = score >= 80 ? 'Excellent' : score >= 65 ? 'Good' : score >= 45 ? 'Fair' : 'Needs attention'

  const status = (v, good, warn, lowerIsBetter = false) => {
    if (lowerIsBetter) return v <= good ? 'good' : v <= warn ? 'warn' : 'bad'
    return v >= good ? 'good' : v >= warn ? 'warn' : 'bad'
  }

  const metrics = [
    { label: 'Savings rate', value: pct(saveRate), target: '≥ 20%', status: status(saveRate, 0.2, 0.1), hint: 'Income not spent on expenses or EMIs' },
    { label: 'EMI to income (FOIR)', value: pct(foir), target: '≤ 30%', status: status(foir, 0.3, 0.4, true), hint: 'Share of income going to loan EMIs' },
    { label: 'Emergency fund', value: efMonths >= 99 ? '∞' : `${efMonths.toFixed(1)} mo`, target: '≥ 6 months', status: status(efMonths, 6, 3), hint: 'Liquid savings ÷ monthly outflow' },
    { label: 'Needs (50/30/20)', value: pct(needsRatio), target: '≤ 50%', status: status(needsRatio, 0.5, 0.6, true), hint: 'Essential expenses + EMIs vs income' },
    { label: 'Wants (50/30/20)', value: pct(wantsRatio), target: '≤ 30%', status: status(wantsRatio, 0.3, 0.4, true), hint: 'Lifestyle spending vs income' },
    { label: 'Debt to annual income', value: pct(debtToIncome), target: '≤ 100%', status: status(debtToIncome, 1, 2.5, true), hint: 'Outstanding loans ÷ yearly income' },
  ]

  // Savings rate
  if (saveRate >= 0.3) positives.push(`Strong savings rate of ${pct(saveRate)} — you keep ${inr(I - consumed)} of every month's income.`)
  else if (saveRate >= 0.2) positives.push(`Healthy savings rate of ${pct(saveRate)}.`)
  else if (saveRate > 0) {
    negatives.push(`Savings rate is only ${pct(saveRate)} (target 20%+).`)
    tips.push(`Cut about ${inr(I * 0.2 - (I - consumed))}/month from expenses to reach a 20% savings rate.`)
  } else {
    negatives.push(`You spend more than you earn: monthly shortfall of ${inr(consumed - I)}.`)
    tips.push('Top priority: reduce "Want" expenses and avoid any new loans until income covers outflow.')
  }

  // EMI burden
  if (s.monthlyEMI === 0) positives.push('You have no running EMIs — zero debt burden.')
  else if (foir <= 0.3) positives.push(`EMI burden is manageable at ${pct(foir)} of income.`)
  else {
    negatives.push(`EMIs take ${pct(foir)} of income (banks prefer under 30–40%).`)
    tips.push('Avoid new loans; consider prepaying the highest-interest loan or refinancing at a lower rate.')
  }

  // Emergency fund
  if (consumed) {
    if (efMonths >= 6) positives.push(`Emergency fund covers ${efMonths.toFixed(1)} months of expenses.`)
    else {
      negatives.push(`Emergency fund covers only ${efMonths.toFixed(1)} months (target 6).`)
      const gap = consumed * 6 - s.liquidSavings
      const surplus = Math.max(s.surplus, 0)
      tips.push(
        `Build ${inr(gap)} more in liquid savings (savings account / liquid fund / FD)` +
          (surplus ? ` — at your current free cash of ${inr(surplus)}/month that takes about ${fmtMonths(Math.ceil(gap / surplus))}.` : '.')
      )
    }
  }

  // Wants
  if (wantsRatio > 0.3) {
    negatives.push(`"Want" spending is ${pct(wantsRatio)} of income (guideline 30%).`)
    const topWants = data.Expenses.filter((e) => e.needWant === 'Want')
      .map((e) => ({ n: e.name, v: monthlyEquivalent(e, s.idx) }))
      .sort((a, b) => b.v - a.v).slice(0, 3)
    if (topWants.length) tips.push(`Review your biggest wants: ${topWants.map((w) => `${w.n} (${inr(w.v)})`).join(', ')}.`)
  }

  // Top category
  const cats = Object.entries(s.categories).filter(([k]) => k !== 'EMIs').sort((a, b) => b[1] - a[1])
  if (cats.length && cats[0][1] / I > 0.25 && cats[0][0] !== 'Rent / Housing')
    negatives.push(`"${cats[0][0]}" alone takes ${pct(cats[0][1] / I)} of your income.`)

  // Subscriptions
  const subs = data.Expenses.filter((e) => e.category === 'Subscriptions')
  if (subs.length >= 3) tips.push(`You have ${subs.length} subscriptions (${inr(subs.reduce((a, e) => a + monthlyEquivalent(e, s.idx), 0))}/month) — cancel any you rarely use.`)

  // Insurance
  if (!data.Expenses.some((e) => e.category === 'Insurance'))
    tips.push('No insurance premium recorded — make sure you have health insurance and (if anyone depends on you) term life cover.')

  // Projection
  if (negMonths.length) {
    negatives.push(`${negMonths.length} of the next 12 months show negative cash flow (first: ${negMonths[0].label}, ${inr(negMonths[0].net)}).`)
    tips.push(`Set aside money now for ${negMonths[0].label} — check planned one-time expenses that month.`)
  } else positives.push('Cash flow stays positive in every one of the next 12 months.')

  // Loans ending soon
  s.loans.filter((l) => !l.closed && l.remaining > 0 && l.remaining <= 6).forEach((l) => {
    positives.push(`${l.name} closes in ${l.remaining} month(s) — frees ${inr(l.emi)}/month after ${fmtDate(l.endDate)}.`)
    tips.push(`When ${l.name} ends, redirect its ${inr(l.emi)} EMI into a SIP/RD instead of spending it.`)
  })

  // Highest-interest loan
  const active = s.loans.filter((l) => !l.closed && l.outstanding > 0 && l.rate && l.hasRate)
  if (active.length > 1) {
    const top = [...active].sort((a, b) => b.rate - a.rate)[0]
    tips.push(`Prepay ${top.name} first (${top.rate}% interest, ${inr(top.outstanding)} outstanding) — highest rate = biggest saving.`)
  }
  if (active.some((l) => l.rate >= 14)) negatives.push('You carry high-interest debt (14%+). Clearing it beats most investment returns.')

  // Income
  const endingIncomes = data.Incomes.filter((x) => {
    const e = parseDate(x.endDate)
    return e && monthIdx(e) >= s.idx && monthIdx(e) - s.idx <= 6
  })
  endingIncomes.forEach((x) => negatives.push(`Income "${x.name}" ends on ${fmtDate(x.endDate)} — plan a replacement.`))
  const sources = Object.values(s.incomeBySource)
  if (sources.length === 1) tips.push('All income comes from one source — consider a small side income for safety.')
  else if (sources.length > 1) positives.push(`Income is spread across ${sources.length} sources.`)
  if (data.Incomes.some((x) => x.changeType && x.changeType !== 'None' && num(x.changeValue) > 0))
    positives.push('Your income is set to grow over time.')

  // Savings / investments
  const types = new Set(data.Savings.map((x) => x.type))
  if (!data.Savings.length) tips.push('Start a monthly SIP or RD — even ₹1,000/month builds the habit.')
  else if (types.size === 1) tips.push(`All savings are in "${[...types][0]}". Diversify across FD, mutual funds, PF/PPF and gold.`)
  else positives.push(`Savings are diversified across ${types.size} instrument types.`)
  if (s.monthlyContrib / I >= 0.15) positives.push(`You invest ${pct(s.monthlyContrib / I)} of income automatically every month.`)

  if (s.surplus > 0) tips.push(`You have ${inr(s.surplus)}/month unallocated — assign it to a goal (emergency fund, SIP or loan prepayment) so it isn't spent by accident.`)

  return { score, grade, metrics, positives, negatives, tips, s, proj }
}
