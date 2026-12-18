// Data access: Google Sheets (via Apps Script web app) or browser localStorage (demo/offline).
export const SHEETS = ['Incomes', 'Expenses', 'Loans', 'Savings', 'OneTime', 'Revisions']
const LOCAL_KEY = 'finpulse_data_v1'

export const emptyData = () => Object.fromEntries(SHEETS.map((s) => [s, []]))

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

export const mode = () => (getConfig().url ? 'sheets' : 'local')

/* ---------- Google Sheets ---------- */
async function remoteGet(params) {
  const { url, key } = getConfig()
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
  if (mode() === 'sheets') return { ...emptyData(), ...(await remoteGet({ action: 'getAll' })).data }
  return localRead()
}

export async function upsert(sheet, row) {
  if (mode() === 'sheets') return remotePost({ action: 'upsert', sheet, row })
  const d = localRead()
  const i = d[sheet].findIndex((r) => r.id === row.id)
  if (i >= 0) d[sheet][i] = row
  else d[sheet].push(row)
  localWrite(d)
}

export async function remove(sheet, id) {
  if (mode() === 'sheets') return remotePost({ action: 'delete', sheet, id })
  const d = localRead()
  d[sheet] = d[sheet].filter((r) => r.id !== id)
  localWrite(d)
}

export async function replaceAll(data) {
  if (mode() === 'sheets') return remotePost({ action: 'replaceAll', data })
  localWrite({ ...emptyData(), ...data })
}

/* ---------- Browser ⇄ Google Sheet sync ---------- */
export const countRows = (d) => SHEETS.reduce((a, s) => a + ((d && d[s]) || []).length, 0)
export const browserData = () => localRead()

// Merge two datasets by id. On the same id, the most recently updated row wins.
export function mergeData(a, b) {
  const out = emptyData()
  SHEETS.forEach((s) => {
    const map = new Map()
    ;[...((a && a[s]) || []), ...((b && b[s]) || [])].forEach((r) => {
      if (!r || !r.id) return
      const prev = map.get(r.id)
      if (!prev || String(r.updatedAt || '') >= String(prev.updatedAt || '')) map.set(r.id, r)
    })
    out[s] = [...map.values()]
  })
  return out
}

// Upload this browser's saved data into the connected Google Sheet (keeps what's already in the sheet)
export async function uploadBrowserToSheet() {
  if (mode() !== 'sheets') throw new Error('Connect a Google Sheet first')
  const remote = await getAll()
  const merged = mergeData(remote, localRead())
  await remotePost({ action: 'replaceAll', data: merged })
  return { uploaded: countRows(localRead()), total: countRows(merged) }
}

// Copy the Google Sheet's data into this browser (offline copy / switching back)
export async function downloadSheetToBrowser() {
  if (mode() !== 'sheets') throw new Error('Connect a Google Sheet first')
  const remote = await getAll()
  localWrite(mergeData(localRead(), remote))
  return countRows(remote)
}

export async function ping() {
  return remoteGet({ action: 'ping' })
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
