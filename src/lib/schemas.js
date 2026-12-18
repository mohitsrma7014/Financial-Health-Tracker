// Field definitions drive forms, tables and the Google Sheet columns.
const num = (v) => (isFinite(parseFloat(v)) ? parseFloat(v) : 0)
const FREQS = ['Monthly', 'Quarterly', 'Every 4 months', 'Half-yearly', 'Yearly', 'Custom', 'One-time']
// "Till I stop it" option: hides the end date unless the user says it ends on a date
const ONGOING = 'Ongoing – no end date'
const ENDS = 'Ends on a date'
export const isEnding = (r) => r.ongoing === ENDS || (!r.ongoing && !!r.endDate)
const ongoingField = (label, help) => ({ key: 'ongoing', label, type: 'select', options: [ONGOING, ENDS], default: ONGOING, help })
const endField = (label) => ({ key: 'endDate', label, type: 'date', table: 'date', showIf: isEnding, help: 'Or keep it Ongoing and press ⏹ Stop later when it actually ends' })

const everyMonths = {
  key: 'everyMonths', label: 'Every how many months?', type: 'number', placeholder: '2',
  help: 'e.g. 2 = every 2 months', showIf: (r) => r.frequency === 'Custom',
}
const CHANGE = ['None', 'Percent', 'Amount']

export const EXPENSE_CATEGORIES = [
  'Rent / Housing', 'Food & Groceries', 'Utilities & Bills', 'Transport & Fuel', 'Insurance', 'Health',
  'Education', 'Family Support', 'Subscriptions', 'Shopping', 'Entertainment', 'Eating Out', 'Travel',
  'Personal Care', 'Gifts & Donations', 'Other',
]

const growth = [
  { key: 'changeType', label: 'Change over time', type: 'select', options: CHANGE, default: 'None', help: 'Hike / increment type' },
  { key: 'changeValue', label: 'Change value', type: 'number', help: '% or ₹ per step (negative = decrease)' },
  { key: 'changeEvery', label: 'Change every (months)', type: 'number', default: 12 },
]

export const schemas = {
  Incomes: [
    { key: 'name', label: 'Income name', type: 'text', required: true, table: true, placeholder: 'Salary / Variable pay' },
    { key: 'source', label: 'Company / source', type: 'text', table: true, placeholder: 'ABC Pvt Ltd' },
    { key: 'category', label: 'Type', type: 'select', options: ['Salary', 'Variable pay / Incentive', 'Freelance', 'Business', 'Rental', 'Interest / Dividend', 'Bonus', 'Other'], default: 'Salary' },
    { key: 'frequency', label: 'How often credited', type: 'select', options: FREQS, default: 'Monthly', table: true, help: 'Quarterly = every 3 months (Jan→Apr). Every 4 months = Jan→May' },
    everyMonths,
    { key: 'amount', label: 'Amount (₹)', type: 'number', required: true, table: 'money' },
    {
      key: 'amountBasis', label: 'Amount entered is', type: 'select', options: ['Per payout', 'Per year'], default: 'Per payout',
      help: '"Per year" + Quarterly = ¼ of it credited each quarter', showIf: (r) => r.frequency && r.frequency !== 'One-time',
    },
    {
      key: 'expectedPercent', label: 'Expected payout %', type: 'number', placeholder: '100',
      help: 'Depends on sales/performance? e.g. 80 = expect 80% of target', showIf: (r) => r.category === 'Variable pay / Incentive' || r.category === 'Bonus' || num(r.expectedPercent),
    },
    {
      key: 'creditDayType', label: 'Credited on', type: 'select', options: ['Fixed day', 'Last day of month', 'Last working day'], default: 'Fixed day',
      help: 'Last working day = skips Sat/Sun', showIf: (r) => r.frequency !== 'One-time',
    },
    { key: 'payDay', label: 'Credit day (1-31)', type: 'number', help: '31 = last day of every month', showIf: (r) => !r.creditDayType || r.creditDayType === 'Fixed day' },
    { key: 'startDate', label: 'First credit date', type: 'date', required: true, table: 'date', help: 'Month of the first payout — later ones repeat from here' },
    {
      key: 'firstPayoutAmount', label: 'First payout amount (₹, if different)', type: 'number',
      help: 'e.g. prorated first variable for a partial quarter', showIf: (r) => (r.frequency && r.frequency !== 'Monthly' && r.frequency !== 'One-time') || num(r.firstPayoutAmount),
    },
    ongoingField('How long?', "Don't know when it ends? Keep Ongoing"),
    endField('End date'),
    ...growth,
    { key: 'notes', label: 'Notes', type: 'textarea' },
  ],
  Expenses: [
    { key: 'name', label: 'Expense name', type: 'text', required: true, table: true, placeholder: 'House rent' },
    { key: 'category', label: 'Category', type: 'select', options: EXPENSE_CATEGORIES, default: 'Other', table: true },
    { key: 'needWant', label: 'Need or want', type: 'select', options: ['Need', 'Want'], default: 'Need', table: true },
    { key: 'amount', label: 'Amount (₹)', type: 'number', required: true, table: 'money' },
    { key: 'frequency', label: 'Frequency', type: 'select', options: FREQS, default: 'Monthly', table: true },
    everyMonths,
    { key: 'dueDay', label: 'Due day (1-31)', type: 'number', help: '31 = last day of month' },
    { key: 'paymentMode', label: 'Paid via', type: 'select', options: ['UPI', 'Bank transfer', 'Credit card', 'Debit card', 'Cash', 'Auto-debit'], default: 'UPI' },
    { key: 'startDate', label: 'Start date', type: 'date', required: true },
    ongoingField('How long?', "Don't know when it ends? Keep Ongoing"),
    endField('End date'),
    ...growth,
    { key: 'notes', label: 'Notes', type: 'textarea' },
  ],
  Loans: [
    { key: 'name', label: 'Loan name', type: 'text', required: true, table: true, placeholder: 'Bike loan' },
    { key: 'loanStatus', label: 'This loan is', type: 'select', options: ['Running (already paying)', 'New loan'], default: 'Running (already paying)' },
    { key: 'lender', label: 'Lender (bank / NBFC / app)', type: 'text', table: true, placeholder: 'HDFC Bank' },
    { key: 'loanType', label: 'Loan type', type: 'select', options: ['Home', 'Vehicle', 'Personal', 'Education', 'Consumer durable', 'Credit card EMI', 'Gold', 'Other'], default: 'Personal' },
    { key: 'emiAmount', label: 'Monthly EMI (₹)', type: 'number', help: 'Exact EMI from your bank SMS/statement' },
    { key: 'emiDay', label: 'EMI debit day (1-31)', type: 'number', placeholder: '5', help: 'Day of month EMI is auto-debited' },
    { key: 'debitAccount', label: 'Debited from account', type: 'text', placeholder: 'SBI salary a/c', help: 'Bank / account name (no account numbers)' },
    { key: 'startDate', label: 'First EMI date', type: 'date', help: 'Running loan: optional if you know the last EMI date + EMIs paid' },
    { key: 'endDate', label: 'Last EMI / loan closing date', type: 'date' },
    { key: 'tenureMonths', label: 'Total EMIs (tenure in months)', type: 'number', help: 'Optional if first & last EMI dates are given' },
    {
      key: 'paidEmis', label: 'EMIs already paid', type: 'number',
      help: 'Optional — otherwise counted from the first EMI date', showIf: (r) => r.loanStatus !== 'New loan',
    },
    {
      key: 'outstandingNow', label: 'Outstanding now (₹, optional)', type: 'number',
      help: 'Principal left as per bank statement / app', showIf: (r) => r.loanStatus !== 'New loan',
    },
    { key: 'principal', label: 'Loan amount (₹, optional)', type: 'number', help: 'Used to show interest and estimate the rate' },
    { key: 'interestRate', label: 'Interest rate (% p.a., optional)', type: 'number', help: 'Leave empty — estimated from loan amount + EMI' },
    { key: 'notes', label: 'Notes', type: 'textarea' },
  ],
  Savings: [
    { key: 'name', label: 'Saving / investment name', type: 'text', required: true, table: true, placeholder: 'Emergency fund' },
    { key: 'type', label: 'Type', type: 'select', options: ['Savings account', 'Fixed deposit', 'Recurring deposit', 'Mutual fund / SIP', 'Stocks', 'PPF', 'EPF / PF', 'NPS', 'Gold', 'Crypto', 'Cash', 'Other'], default: 'Savings account', table: true },
    { key: 'location', label: 'Where saved (bank / app / platform)', type: 'text', table: true, placeholder: 'SBI, Groww, Zerodha…' },
    { key: 'currentBalance', label: 'Current value (₹)', type: 'number', required: true, table: 'money' },
    { key: 'monthlyContribution', label: 'Monthly contribution (₹)', type: 'number', table: 'money' },
    { key: 'expectedReturn', label: 'Expected return (% p.a.)', type: 'number' },
    { key: 'liquid', label: 'Usable in emergency?', type: 'select', options: ['Yes', 'No'], default: 'Yes', help: 'Can you withdraw within a few days?' },
    { key: 'startDate', label: 'Contribution start', type: 'date' },
    ongoingField('Contributions continue?', 'Ongoing = keeps going until you stop it'),
    { ...endField('Contribution end / maturity'), table: false },
    { key: 'goalAmount', label: 'Goal amount (₹)', type: 'number' },
    { key: 'notes', label: 'Notes', type: 'textarea' },
  ],
  Goals: [
    { key: 'name', label: 'Goal', type: 'text', required: true, table: true, placeholder: 'New phone / Sister\'s wedding / Medical emergency' },
    { key: 'goalType', label: 'Type', type: 'select', options: ['Purchase', 'Occasion / event', 'Travel', 'Emergency / urgent', 'Education', 'Home / vehicle', 'Other'], default: 'Purchase', table: true },
    { key: 'targetAmount', label: 'Amount needed (₹)', type: 'number', required: true, table: 'money' },
    { key: 'targetDate', label: 'Needed by', type: 'date', required: true, table: 'date', help: 'Emergency right now? Use today' },
    { key: 'savedSoFar', label: 'Already set aside (₹)', type: 'number', table: 'money' },
    { key: 'priority', label: 'Priority', type: 'select', options: ['High', 'Medium', 'Low'], default: 'Medium', help: 'Higher priority goals get your free cash first' },
    {
      key: 'fundFrom', label: 'Pay for it from', type: 'select', options: ['Free cash + spare savings', 'Free cash only', 'Savings only'], default: 'Free cash + spare savings',
      help: 'Spare savings = liquid savings above a 3-month emergency reserve',
    },
    { key: 'status', label: 'Status', type: 'select', options: ['Active', 'Achieved', 'Cancelled'], default: 'Active' },
    { key: 'notes', label: 'Notes', type: 'textarea' },
  ],
  Events: [
    { key: 'name', label: 'Event name', type: 'text', required: true, table: true, placeholder: 'Diwali 2026 / Cousin\'s wedding / Birthday party' },
    { key: 'eventType', label: 'Type', type: 'select', options: ['Festival', 'Wedding / function', 'Birthday', 'Puja / ceremony', 'Party', 'Trip', 'Other'], default: 'Festival', table: true },
    { key: 'startDate', label: 'Start date', type: 'date', required: true, table: 'date' },
    { key: 'endDate', label: 'End date', type: 'date', help: 'Leave empty for a one-day event' },
    { key: 'budget', label: 'Budget (₹, optional)', type: 'number', table: 'money', help: 'No budget? Your total spend is used instead' },
    { key: 'notes', label: 'Notes', type: 'textarea' },
  ],
  OneTime: [
    { key: 'name', label: 'Description', type: 'text', required: true, table: true, placeholder: 'New phone / Diwali gifts / Bonus' },
    { key: 'kind', label: 'Expense or income', type: 'select', options: ['Expense', 'Income'], default: 'Expense', table: true },
    { key: 'category', label: 'Category', type: 'select', options: [...EXPENSE_CATEGORIES, 'Decoration', 'Clothes', 'Sweets & food', 'Bonus', 'Gift received', 'Refund'], default: 'Other', table: true },
    { key: 'amount', label: 'Amount (₹)', type: 'number', required: true, table: 'money' },
    { key: 'date', label: 'Date', type: 'date', required: true, table: 'date' },
    {
      key: 'eventId', label: 'Event (optional)', type: 'select', emptyLabel: '— Not part of an event —',
      options: (data) => (data?.Events || []).map((e) => ({ value: e.id, label: e.name })),
      showIf: (r) => r.kind !== 'Income',
    },
    { key: 'paidVia', label: 'Paid via', type: 'select', options: ['UPI', 'Cash', 'Card', 'Bank transfer', 'Other'], default: 'UPI', showIf: (r) => r.kind !== 'Income' },
    {
      key: 'fundSource', label: 'Whose money?', type: 'select', options: ['Own money', 'Borrowed from someone'], default: 'Own money',
      showIf: (r) => r.kind !== 'Income', help: 'Borrowed? You will see whom to give back',
    },
    { key: 'borrowedFrom', label: 'Borrowed from', type: 'text', placeholder: 'Rahul / Papa / Credit card', showIf: (r) => r.fundSource === 'Borrowed from someone' },
    { key: 'repayBy', label: 'Give back by (optional)', type: 'date', help: 'Shows in Dues as a reminder', showIf: (r) => r.fundSource === 'Borrowed from someone' },
    { key: 'repaid', label: 'Given back?', type: 'select', options: ['No', 'Yes'], default: 'No', showIf: (r) => r.fundSource === 'Borrowed from someone' },
    { key: 'status', label: 'Status', type: 'select', options: ['Done', 'Planned'], default: 'Done', table: true },
    { key: 'notes', label: 'Notes', type: 'textarea' },
  ],

}

export function defaults(sheet) {
  const d = new Date()
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const in6 = new Date(d.getFullYear(), d.getMonth() + 6, d.getDate())
  const o = sheet === 'OneTime' ? { date: today }
    : sheet === 'Goals' ? { targetDate: `${in6.getFullYear()}-${String(in6.getMonth() + 1).padStart(2, '0')}-${String(in6.getDate()).padStart(2, '0')}` }
    : sheet === 'Savings' || sheet === 'Loans' ? {} : { startDate: today }
  schemas[sheet].forEach((f) => {
    if (f.default !== undefined) o[f.key] = f.default
  })
  return o
}
