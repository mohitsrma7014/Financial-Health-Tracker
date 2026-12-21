// Data access: Supabase cloud (multi-user, when configured), Google Sheets (via Apps Script web app)
// or browser localStorage (demo/offline).
import { supabase, cloudEnabled, getCurrentUser } from './supabase.js'
export const SHEETS = ['Incomes', 'Expenses', 'Loans', 'Savings', 'OneTime', 'Goals', 'Events', 'Receivables', 'Revisions', 'Payments', 'Deleted', 'Settings']
// Tabs whose rows the user enters (shown in upload review)
export const USER_SHEETS = ['Incomes', 'Expenses', 'Loans', 'Savings', 'OneTime', 'Goals', 'Events', 'Receivables', 'Revisions', 'Payments']
const SNAP_BASE = 'finpulse_snapshots'
// restore points are kept per signed-in user, so people sharing a browser never see each other's
const snapKey = () => (cloudEnabled && getCurrentUser() ? `${SNAP_BASE}_${getCurrentUser().id}` : SNAP_BASE)
const ARCHIVE_KEY = 'finpulse_browser_archive'
const LOCAL_KEY = 'finpulse_data_v1'

export const emptyData = () => Object.fromEntries(SHEETS.map((s) => [s, []]))
// keep only the app's own tabs (never touch other tabs in the user's sheet)
const pick = (d) => Object.fromEntries(SHEETS.map((s) => [s, (d && Array.isArray(d[s]) && d[s]) || []]))

export function getConfig() {
  return {
    url: localStorage.getItem('finpulse_api_url') ?? import.meta.env.VITE_SHEETS_API_URL ?? '',
    key: localStorage.getItem('finpulse_api_key') ?? import.meta.env.VITE_SHEETS_API_KEY ?? '',
  }
}

export function setConfig({ url, key }) {
  localStorage.setItem('finpulse_api_url', (url || '').trim())
  localStorage.setItem('finpulse_api_key', (key || '').trim())
}

export const mode = () => (cloudEnabled ? 'cloud' : getConfig().url ? 'sheets' : 'local')

/* ---------- Google Sheets ---------- */
async function remoteGet(params, cfg = getConfig()) {
  const { url, key } = cfg
  const qs = new URLSearchParams({ ...params, key })
  const res = await fetch(`${url}?${qs.toString()}`)
  const json = await res.json()
  if (!json.ok) throw new Error(json.error || 'Request failed')
  return json
}

async function remotePost(body) {
  const { url, key } = getConfig()
  // text/plain avoids a CORS preflight, which Apps Script does not support
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...body, key }),
  })
  const json = await res.json()
  if (!json.ok) throw new Error(json.error || 'Request failed')
  return json
}

// Read everything from any FinPulse Google Sheet (used by the importer; doesn't change settings)
export async function fetchSheet(url, key) {
  const r = await remoteGet({ action: 'getAll', sheets: SHEETS.join(',') }, { url: url.trim(), key: key.trim() })
  return r.data || {}
}

/* ---------- Supabase cloud ---------- */
const uidOrThrow = () => {
  const u = getCurrentUser()
  if (!u) throw new Error('Please sign in again')
  return u.id
}
const sbErr = (error) => { if (error) throw new Error(error.message || 'Cloud request failed') }

async function cloudGetAll() {
  const out = emptyData()
  const page = 1000
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase.from('records').select('sheet,id,data').order('sheet').order('id').range(from, from + page - 1)
    sbErr(error)
    data.forEach((r) => { if (out[r.sheet]) out[r.sheet].push({ ...r.data, id: r.id }) })
    if (data.length < page) break
  }
  return out
}

// Insert or update many rows (chunked) — used by save and by the importer's merge
export async function cloudUpsertMany(items, onProgress) {
  const user_id = uidOrThrow()
  const rows = items.map(({ sheet, row }) => ({ user_id, sheet, id: String(row.id), data: row }))
  for (let i = 0; i < rows.length; i += 400) {
    const { error } = await supabase.from('records').upsert(rows.slice(i, i + 400), { onConflict: 'user_id,sheet,id' })
    sbErr(error)
    onProgress?.(Math.min(rows.length, i + 400), rows.length)
  }
}

// Remove the login itself and (via cascade) every row it owns
export async function deleteMyAccount() {
  const { error } = await supabase.rpc('delete_my_account')
  if (error && /function .*delete_my_account|could not find/i.test(error.message))
    throw new Error('Account deletion is not set up yet — run supabase/phase2.sql in the Supabase SQL Editor.')
  sbErr(error)
}

// Private crash log (Supabase table app_errors; only you can read it in the dashboard)
let logged = 0
const seen = new Set()
export async function logError(err, extra = '') {
  try {
    if (mode() !== 'cloud' || !getCurrentUser() || logged >= 10) return
    const message = String(err?.message || err || 'Unknown error').slice(0, 1000)
    if (seen.has(message)) return
    seen.add(message); logged++
    await supabase.from('app_errors').insert({
      message, stack: String(err?.stack || extra || '').slice(0, 4000), url: location.href.slice(0, 500), user_agent: navigator.userAgent.slice(0, 300),
    })
  } catch { /* never let logging break the app */ }
}

export async function deleteMyData() {
  const { data, error } = await supabase.rpc('delete_my_data')
  sbErr(error)
  return data
}

/* ---------- Local storage ---------- */
function localRead() {
  try {
    return { ...emptyData(), ...(JSON.parse(localStorage.getItem(LOCAL_KEY)) || {}) }
  } catch {
    return emptyData()
  }
}
const localWrite = (d) => localStorage.setItem(LOCAL_KEY, JSON.stringify(d))

/* ---------- Public API ---------- */
export async function getAll() {
  if (mode() === 'cloud') return cloudGetAll()
  if (mode() === 'sheets') return pick((await remoteGet({ action: 'getAll', sheets: SHEETS.join(',') })).data)
  return pick(localRead())
}

export async function upsert(sheet, row) {
  if (mode() === 'cloud') return cloudUpsertMany([{ sheet, row }])
  if (mode() === 'sheets') return remotePost({ action: 'upsert', sheet, row })
  const d = localRead()
  const i = d[sheet].findIndex((r) => r.id === row.id)
  if (i >= 0) d[sheet][i] = row
  else d[sheet].push(row)
  localWrite(d)
}

export async function remove(sheet, id) {
  if (mode() === 'cloud') {
    const { error } = await supabase.from('records').delete().eq('sheet', sheet).eq('id', String(id))
    return sbErr(error)
  }
  if (mode() === 'sheets') return remotePost({ action: 'delete', sheet, id })
  const d = localRead()
  d[sheet] = d[sheet].filter((r) => r.id !== id)
  localWrite(d)
}

export async function replaceAll(data, { snapshot = true } = {}) {
  if (snapshot) await takeSnapshot('Before replacing data')
  if (mode() === 'cloud') {
    const { error } = await supabase.rpc('replace_all', { payload: pick(data) })
    return sbErr(error)
  }
  if (mode() === 'sheets') return remotePost({ action: 'replaceAll', data: pick(data) })
  localWrite(pick(data))
}

/* ---------- Safety: automatic restore points ---------- */
export function listSnapshots() {
  try { return JSON.parse(localStorage.getItem(snapKey())) || [] } catch { return [] }
}
export async function takeSnapshot(reason) {
  try {
    const cur = await getAll()
    if (!countRows(cur)) return
    const arr = listSnapshots()
    arr.unshift({ at: new Date().toISOString(), reason, mode: mode(), count: countRows(cur), data: cur })
    localStorage.setItem(snapKey(), JSON.stringify(arr.slice(0, 5)))
  } catch { /* best effort */ }
}
export async function restoreSnapshot(i) {
  const snap = listSnapshots()[i]
  if (!snap) throw new Error('Restore point not found')
  await replaceAll(snap.data) // itself takes a restore point of the current state first
}

/* ---------- Browser ⇄ Google Sheet sync (safe) ---------- */
export const countRows = (d) => USER_SHEETS.reduce((a, s) => a + ((d && d[s]) || []).length, 0)
export const browserData = () => pick(localRead())
export function browserArchive() {
  try { return JSON.parse(localStorage.getItem(ARCHIVE_KEY)) } catch { return null }
}

// Work out what uploading this browser's data would change — nothing is written here.
export async function planUpload() {
  const remote = await getAll()
  const local = browserData()
  const deleted = new Set((remote.Deleted || []).map((d) => String(d.itemId)))
  const plan = {}
  USER_SHEETS.forEach((s) => {
    const byId = new Map((remote[s] || []).map((r) => [String(r.id), r]))
    const p = { add: [], update: [], skippedDeleted: 0, same: 0 }
    ;(local[s] || []).forEach((r) => {
      if (!r || !r.id) return
      const id = String(r.id)
      if (deleted.has(id)) { p.skippedDeleted++; return }
      const ex = byId.get(id)
      if (!ex) p.add.push(r)
      else if (String(r.updatedAt || '') > String(ex.updatedAt || '')) p.update.push(r)
      else p.same++
    })
    plan[s] = p
  })
  return plan
}

// Apply a reviewed plan for the chosen tabs, then put the browser copy aside so it can't merge again.
export async function applyUpload(plan, sheets) {
  const remote = await getAll()
  const merged = { ...remote }
  sheets.forEach((s) => {
    const map = new Map((remote[s] || []).map((r) => [String(r.id), r]))
    ;[...plan[s].add, ...plan[s].update].forEach((r) => map.set(String(r.id), r))
    merged[s] = [...map.values()]
  })
  await replaceAll(merged)
  archiveBrowserCopy()
  return countRows(merged)
}

export function archiveBrowserCopy() {
  const local = browserData()
  if (!countRows(local)) return
  localStorage.setItem(ARCHIVE_KEY, JSON.stringify({ at: new Date().toISOString(), count: countRows(local), data: local }))
  localStorage.removeItem(LOCAL_KEY)
}

// Explicit choice when disconnecting: keep an offline copy of the sheet in this browser
export async function copySheetToBrowser() {
  const remote = await getAll()
  localWrite(remote)
  return countRows(remote)
}

// Record deletions so an old copy can never bring a deleted item back
export async function recordDeletion(sheet, row) {
  const tomb = { id: `del-${row.id}`, itemId: row.id, sheet, name: row.name || '', deletedAt: new Date().toISOString() }
  await upsert('Deleted', tomb)
  return tomb
}

export async function ping() {
  return remoteGet({ action: 'ping' })
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
