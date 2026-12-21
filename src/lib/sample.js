// Demo data so the app can be explored before connecting Google Sheets.
const today = new Date()
const iso = (y, m, d = 1) => {
  const dt = new Date(y, m, d)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
}
const Y = today.getFullYear()
const M = today.getMonth()

export const sampleData = {
  Incomes: [
    { id: 's-i1', name: 'Salary', source: 'Current employer', category: 'Salary', amount: 55000, frequency: 'Monthly', payDay: 31, startDate: iso(Y, M, 31), endDate: '', changeType: 'Percent', changeValue: 10, changeEvery: 12 },
    { id: 's-i4', name: 'Variable pay', source: 'Current employer', category: 'Variable pay / Incentive', amount: 60000, amountBasis: 'Per year', expectedPercent: 80, frequency: 'Quarterly', payDay: 31, startDate: iso(Y, M + 1, 31), firstPayoutAmount: 4000, endDate: '', changeType: 'None' },
    { id: 's-i2', name: 'Freelance dashboards', source: 'Upwork', category: 'Freelance', amount: 8000, frequency: 'Monthly', payDay: 15, startDate: iso(Y, M - 3), endDate: iso(Y, M + 5, 28), changeType: 'None' },
    { id: 's-i3', name: 'Annual bonus', source: 'Current employer', category: 'Bonus', amount: 40000, frequency: 'Yearly', payDay: 10, startDate: iso(Y, M + 3), endDate: '', changeType: 'None' },
  ],
  Expenses: [
    { id: 's-e1', name: 'Room rent', category: 'Rent / Housing', needWant: 'Need', amount: 9000, frequency: 'Monthly', dueDay: 5, paymentMode: 'UPI', startDate: iso(Y - 1, 0), changeType: 'Amount', changeValue: 500, changeEvery: 11 },
    { id: 's-e2', name: 'Groceries & food', category: 'Food & Groceries', needWant: 'Need', amount: 7000, frequency: 'Monthly', startDate: iso(Y - 1, 0), changeType: 'None' },
    { id: 's-e3', name: 'Electricity + Wi-Fi', category: 'Utilities & Bills', needWant: 'Need', amount: 2200, frequency: 'Monthly', dueDay: 10, startDate: iso(Y - 1, 0), changeType: 'None' },
    { id: 's-e4', name: 'Fuel', category: 'Transport & Fuel', needWant: 'Need', amount: 3000, frequency: 'Monthly', startDate: iso(Y - 1, 0), changeType: 'None' },
    { id: 's-e5', name: 'Gym', category: 'Health', needWant: 'Want', amount: 1500, frequency: 'Monthly', dueDay: 3, startDate: iso(Y, M - 1), changeType: 'None' },
    { id: 's-e6', name: 'OTT + music', category: 'Subscriptions', needWant: 'Want', amount: 650, frequency: 'Monthly', dueDay: 20, startDate: iso(Y - 1, 0), changeType: 'None' },
    { id: 's-e7', name: 'Eating out', category: 'Eating Out', needWant: 'Want', amount: 4000, frequency: 'Monthly', startDate: iso(Y - 1, 0), changeType: 'None' },
    { id: 's-e8', name: 'Health insurance', category: 'Insurance', needWant: 'Need', amount: 12000, frequency: 'Yearly', startDate: iso(Y, M + 2, 15), changeType: 'Percent', changeValue: 8, changeEvery: 12 },
    { id: 's-e9', name: 'Money to family', category: 'Family Support', needWant: 'Need', amount: 5000, frequency: 'Monthly', dueDay: 2, startDate: iso(Y - 1, 0), changeType: 'None' },
  ],
  Loans: [
    { id: 's-l1', name: 'Bike loan', loanStatus: 'Running (already paying)', lender: 'Bajaj Finance', loanType: 'Vehicle', emiAmount: 4195, emiDay: 7, debitAccount: 'SBI salary a/c', paidEmis: 17, endDate: iso(Y, M + 7, 7), principal: 90000 },
    { id: 's-l2', name: 'Phone EMI', loanStatus: 'Running (already paying)', lender: 'HDFC Credit Card', loanType: 'Credit card EMI', emiAmount: 2708, emiDay: 18, debitAccount: 'HDFC credit card', startDate: iso(Y, M - 8, 18), tenureMonths: 12, interestRate: 15 },
  ],
  Savings: [
    { id: 's-s1', name: 'Emergency fund', type: 'Savings account', location: 'SBI', currentBalance: 35000, monthlyContribution: 3000, expectedReturn: 3, liquid: 'Yes', goalAmount: 150000 },
    { id: 's-s2', name: 'Index fund SIP', type: 'Mutual fund / SIP', location: 'Groww', currentBalance: 22000, monthlyContribution: 5000, expectedReturn: 12, liquid: 'No', startDate: iso(Y, M - 4), goalAmount: 500000 },
    { id: 's-s3', name: 'EPF', type: 'EPF / PF', location: 'EPFO', currentBalance: 18000, monthlyContribution: 0, expectedReturn: 8.25, liquid: 'No' },
  ],
  Revisions: [
    { id: 's-r1', sheet: 'Expenses', itemId: 's-e1', effectiveDate: iso(Y, M - 2, 1), amount: 10000, changeType: 'Amount', changeValue: 500, changeEvery: 12, note: 'Landlord raised rent' },
    { id: 's-r2', sheet: 'Savings', itemId: 's-s2', effectiveDate: iso(Y, M + 2, 1), monthlyContribution: 7000, note: 'Step up SIP' },
  ],
  Receivables: [
    { id: 's-rc1-p0', groupId: 's-rc1', title: 'Dinner at Barbeque Nation', kind: 'Split', date: iso(Y, M, 14), total: 3600, myShare: 1200, includeMe: 'Yes', splitMode: 'Equal', person: 'Rahul', amount: 1200, dueBy: iso(Y, M, 20), received: 'No', paidVia: 'UPI' },
    { id: 's-rc1-p1', groupId: 's-rc1', title: 'Dinner at Barbeque Nation', kind: 'Split', date: iso(Y, M, 14), total: 3600, myShare: 1200, includeMe: 'Yes', splitMode: 'Equal', person: 'Aman', amount: 1200, dueBy: iso(Y, M, 20), received: 'Yes', receivedOn: iso(Y, M, 16), paidVia: 'UPI' },
    { id: 's-rc2-p0', groupId: 's-rc2', title: 'Emergency help', kind: 'Lent', date: iso(Y, M, 2), total: 5000, myShare: 0, includeMe: 'No', splitMode: 'Custom', person: 'Rahul', amount: 5000, dueBy: iso(Y, M + 1, 10), received: 'No', paidVia: 'Bank transfer' },
  ],
  Goals: [
    { id: 's-g1', name: 'New laptop', goalType: 'Purchase', targetAmount: 80000, targetDate: iso(Y, M + 4, 15), savedSoFar: 10000, priority: 'Medium', fundFrom: 'Free cash only', status: 'Active' },
    { id: 's-g2', name: "Sister's wedding gift", goalType: 'Occasion / event', targetAmount: 50000, targetDate: iso(Y, M + 2, 10), savedSoFar: 0, priority: 'High', fundFrom: 'Free cash + spare savings', status: 'Active' },
    { id: 's-g3', name: 'Goa trip', goalType: 'Travel', targetAmount: 120000, targetDate: iso(Y, M + 3, 1), savedSoFar: 0, priority: 'Low', fundFrom: 'Free cash only', status: 'Active' },
  ],
  Events: [
    { id: 's-ev1', name: 'Diwali', eventType: 'Festival', startDate: iso(Y, M - 1, 18), endDate: iso(Y, M - 1, 22), budget: 25000 },
  ],
  OneTime: [
    { id: 's-o3', name: 'Lights & rangoli', kind: 'Expense', category: 'Decoration', amount: 3200, date: iso(Y, M - 1, 16), status: 'Done', eventId: 's-ev1', paidVia: 'UPI', fundSource: 'Own money' },
    { id: 's-o4', name: 'Sweets for relatives', kind: 'Expense', category: 'Sweets & food', amount: 6500, date: iso(Y, M - 1, 19), status: 'Done', eventId: 's-ev1', paidVia: 'Cash', fundSource: 'Own money' },
    { id: 's-o5', name: 'New clothes', kind: 'Expense', category: 'Clothes', amount: 9000, date: iso(Y, M - 1, 17), status: 'Done', eventId: 's-ev1', paidVia: 'Card', fundSource: 'Borrowed from someone', borrowedFrom: 'Rahul', repayBy: iso(Y, M, 28), repaid: 'No' },
    { id: 's-o6', name: 'Gifts', kind: 'Expense', category: 'Gifts & Donations', amount: 8500, date: iso(Y, M - 1, 20), status: 'Done', eventId: 's-ev1', paidVia: 'UPI', fundSource: 'Borrowed from someone', borrowedFrom: 'Papa', repaid: 'Yes', repaidOn: iso(Y, M, 2) },
    { id: 's-o1', name: 'Trip with friends', kind: 'Expense', category: 'Travel', amount: 15000, date: iso(Y, M + 1, 20), status: 'Planned' },
    { id: 's-o2', name: 'Laptop repair', kind: 'Expense', category: 'Shopping', amount: 4500, date: iso(Y, M, 4), status: 'Done' },
  ],
}
