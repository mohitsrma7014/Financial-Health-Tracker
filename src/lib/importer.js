// Bring existing data into FinPulse: Google Sheet (Apps Script link), Excel (.xlsx), JSON backup, or this browser.
// Everything is converted to { Incomes: [rows], Expenses: [rows], … } and previewed before anything is written.
import { SHEETS, USER_SHEETS, uid } from './api.js'

// Tab names people might use → app sheet names
const ALIASES = {
  Incomes: ['income', 'incomes', 'salary', 'earnings'],
  Expenses: ['expense', 'expenses', 'bills', 'regularexpenses', 'recurringexpenses'],
  Loans: ['loan', 'loans', 'emi', 'emis', 'loansemis'],
  Savings: ['saving', 'savings', 'investments', 'investment'],
  OneTime: ['onetime', 'irregular', 'onetimeexpenses', 'irregularexpenses', 'misc'],
  Goals: ['goal', 'goals', 'plans', 'goalsplanning'],
  Events: ['event', 'events', 'occasions'],
  Receivables: ['receivables', 'lent', 'lentsplits', 'splits', 'owedtome'],
  Revisions: ['revisions', 'history', 'changehistory', 'changes'],
  Payments: ['payments', 'paidmarks', 'paid'],
  Deleted: ['deleted', 'deletions'],
}
const squash = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '')
export function matchSheet(name) {
  const k = squash(name)
  return Object.keys(ALIASES).find((s) => squash(s) === k || ALIASES[s].includes(k)) || null
}

const pad = (n) => String(n).padStart(2, '0')
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

// Clean one cell value
function cell(v) {
  if (v instanceof Date) {
    if (isNaN(v)) return ''
    // Excel dates arrive as UTC midnight; use the UTC calendar day so 5 Jan never becomes 4 Jan
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`
  }
  if (typeof v === 'string') {
    const t = v.trim()
    // ISO timestamps from Sheets → date only for date-like columns is handled by caller
    return t
  }
  if (v === null || v === undefined) return ''
  return v
}

const DATE_KEYS = /date$|^date$|dueBy$|repayBy$|receivedOn$|paidOn$|repaidOn$|effectiveDate$|targetDate$|deletedAt$/i

function cleanRow(obj) {
  const out = {}
  Object.entries(obj).forEach(([k, v]) => {
    const key = String(k || '').trim()
    if (!key) return
    let val = cell(v)
    if (typeof val === 'string' && DATE_KEYS.test(key) && /^\d{4}-\d{2}-\d{2}T/.test(val) && !/^(updatedAt|deletedAt)$/.test(key)) val = val.slice(0, 10)
    out[key] = val
  })
  return out
}
const isEmpty = (o) => Object.values(o).every((v) => v === '' || v === null || v === undefined)

/** Turn tabs (array of objects per tab) into normalized app data + a report */
export function normalize(tabs) {
  const data = Object.fromEntries(SHEETS.map((s) => [s, []]))
  const report = { tabs: [], ignored: [], generatedIds: 0, noName: 0 }
  Object.entries(tabs).forEach(([name, rows]) => {
    const sheet = matchSheet(name)
    if (!sheet) { if (rows?.length) report.ignored.push(name); return }
    const seen = new Set(data[sheet].map((r) => String(r.id)))
    ;(rows || []).forEach((raw) => {
      const r = cleanRow(raw)
      if (isEmpty(r)) return
      if (r.id === '' || r.id === undefined || r.id === null) { r.id = uid(); report.generatedIds++ }
      r.id = String(r.id)
      if (seen.has(r.id)) r.id = `${r.id}-${uid()}` // duplicate ids inside the file
      seen.add(r.id)
      if (['Incomes', 'Expenses', 'Loans', 'Savings', 'OneTime', 'Goals', 'Events'].includes(sheet) && !r.name) report.noName++
      data[sheet].push(r)
    })
  })
  report.tabs = SHEETS.filter((s) => data[s].length).map((s) => ({
    sheet: s, count: data[s].length,
    examples: [...new Set(data[s].map((r) => r.name || r.title || r.person || r.effectiveDate || r.dueDate || '').filter(Boolean))].slice(0, 4),
  }))
  report.total = USER_SHEETS.reduce((a, s) => a + data[s].length, 0)
  return { data, report }
}

/** Excel: every tab's first row is the header row */
export function tabsFromSheets(sheets) {
  const tabs = {}
  sheets.forEach(({ sheet, data }) => {
    const rows = (data || []).filter((r) => r && r.some((c) => c !== null && c !== '' && c !== undefined))
    if (!rows.length) return
    const header = rows[0].map((h) => String(h ?? '').trim())
    tabs[sheet] = rows.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])))
  })
  return tabs
}

export async function readExcel(file) {
  const { default: readXlsxFile } = await import('read-excel-file/browser')
  const sheets = await readXlsxFile(file)
  return normalize(tabsFromSheets(sheets))
}

export async function readJsonBackup(file) {
  const d = JSON.parse(await file.text())
  if (!d || typeof d !== 'object') throw new Error('Not a FinPulse backup file')
  return normalize(d)
}

// Same record? Ignore empty-vs-missing fields and 5 vs "5"
const norm = (v) => (v === null || v === undefined ? '' : typeof v === 'number' ? String(v) : String(v).trim())
export function sameRecord(a, b) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  keys.delete('updatedAt')
  for (const k of keys) if (norm(a[k]) !== norm(b[k])) return false
  return true
}

/** What importing would do compared with what's already stored */
export function planImport(current, incoming, mode = 'merge') {
  const deleted = new Set((current.Deleted || []).map((d) => String(d.itemId)))
  const plan = {}
  USER_SHEETS.concat('Deleted').forEach((s) => {
    const byId = new Map((current[s] || []).map((r) => [String(r.id), r]))
    const p = { add: [], update: [], same: 0, skippedDeleted: 0, existing: byId.size }
    ;(incoming[s] || []).forEach((r) => {
      const id = String(r.id)
      if (mode === 'merge' && deleted.has(id)) { p.skippedDeleted++; return }
      const ex = byId.get(id)
      if (!ex || mode === 'replace') p.add.push(r)
      else if (sameRecord(ex, r)) p.same++
      else if (!r.updatedAt || !ex.updatedAt || String(r.updatedAt) > String(ex.updatedAt)) p.update.push(r)
      else p.same++ // what you have is newer
    })
    plan[s] = p
  })
  return plan
}
