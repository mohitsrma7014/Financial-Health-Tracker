// FinPulse · Supabase Edge Function "send-reminders"
// - Daily run (called by pg_cron with header x-cron-secret): one digest push per user who has dues soon / overdue
// - Test run (called from the app with the signed-in user's token): sends a test push to that user's devices
// Built into supabase/functions/send-reminders/index.ts by `npm run build:function` (single file, no dependencies).
import { attachRevisions, dues } from '../src/lib/finance.js'
import { inr } from '../src/lib/format.js'
import { sendWebPush } from '../src/lib/webpush.js'

const SHEETS = ['Incomes', 'Expenses', 'Loans', 'Savings', 'OneTime', 'Goals', 'Events', 'Receivables', 'Revisions', 'Payments', 'Deleted', 'Settings']
const env = (k) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : globalThis.process?.env?.[k]) || ''

function serviceKey() {
  const direct = env('SUPABASE_SERVICE_ROLE_KEY') || env('SERVICE_ROLE_KEY') || env('SUPABASE_SECRET_KEY')
  if (direct) return direct
  try { const all = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}'); return all.default || Object.values(all)[0] || '' } catch { return '' }
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

// --- Supabase REST helpers (service role: reads every user's rows; only used on the server) ---
function rest(path, init = {}) {
  const key = serviceKey()
  const headers = { apikey: key, 'Content-Type': 'application/json', ...(init.headers || {}) }
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`
  return fetch(`${env('SUPABASE_URL')}${path}`, { ...init, headers })
}
async function getAll(path) {
  const out = []
  for (let from = 0; ; from += 1000) {
    const sep = path.includes('?') ? '&' : '?'
    const res = await rest(`${path}${sep}offset=${from}&limit=1000`)
    if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`)
    const rows = await res.json()
    out.push(...rows)
    if (rows.length < 1000) break
  }
  return out
}

// "today" in the users' timezone (default India, UTC+5:30)
function todayLocal() {
  const off = Number(env('TZ_OFFSET_MINUTES') || 330)
  const d = new Date(Date.now() + off * 60000)
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
}

async function userData(userId) {
  const rows = await getAll(`/rest/v1/records?user_id=eq.${userId}&select=sheet,id,data`)
  const data = Object.fromEntries(SHEETS.map((s) => [s, []]))
  rows.forEach((r) => { if (data[r.sheet]) data[r.sheet].push({ ...r.data, id: r.id }) })
  return attachRevisions(data)
}

function when(d) {
  if (d.daysLeft < 0) return `${-d.daysLeft}d overdue`
  if (d.daysLeft === 0) return 'today'
  if (d.daysLeft === 1) return 'tomorrow'
  return `in ${d.daysLeft} days`
}
const label = (d) => (d.kind === 'collect' ? d.name.replace('Collect from', 'Collect from') : d.kind === 'payback' ? d.name : d.kind === 'emi' ? `${d.name} EMI` : d.name)

/** Build the digest for one user, or null if nothing needs attention */
export function buildDigest(data, today = todayLocal()) {
  const prefs = (data.Settings || []).find((r) => r.id === 'prefs') || {}
  const ahead = Math.max(0, Math.min(14, Number(prefs.pushDays ?? 3)))
  const r = dues(data, { days: ahead, includeBills: prefs.dueBills !== false, since: prefs.duesSince, today })
  const items = r.open.filter((d) => d.daysLeft <= ahead)
  if (!items.length) return null
  const pay = items.filter((d) => d.kind !== 'collect')
  const get = items.filter((d) => d.kind === 'collect')
  const overdue = items.filter((d) => d.daysLeft < 0)
  const payTotal = pay.reduce((a, d) => a + d.amount, 0)
  let title
  if (overdue.length) title = `⚠️ ${overdue.length} overdue${items.length > overdue.length ? ` · ${items.length - overdue.length} due soon` : ''}`
  else if (pay.length) title = `${pay.length} payment${pay.length > 1 ? 's' : ''} due soon · ${inr(payTotal)}`
  else title = `Money to collect · ${inr(get.reduce((a, d) => a + d.amount, 0))}`
  const lines = items.slice(0, 3).map((d) => `${label(d)} ${inr(d.amount)} ${when(d)}`)
  if (items.length > 3) lines.push(`+${items.length - 3} more`)
  const tag = `dues-${today.toISOString().slice(0, 10)}`
  return { title, body: lines.join(' · '), url: '/#Dues', tag, count: items.length }
}

async function pushToUser(userId, subs, message, vapid) {
  let sent = 0, removed = 0
  for (const s of subs) {
    try {
      const r = await sendWebPush({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, message, vapid)
      if (r.ok) { sent++; await rest(`/rest/v1/push_subscriptions?id=eq.${s.id}`, { method: 'PATCH', body: JSON.stringify({ last_sent_at: new Date().toISOString() }) }) }
      else if (r.gone) { removed++; await rest(`/rest/v1/push_subscriptions?id=eq.${s.id}`, { method: 'DELETE' }) }
    } catch (e) { console.error('push failed', userId, e?.message) }
  }
  return { sent, removed }
}

export async function handler(req) {
  try { return await handle(req) } catch (e) {
    console.error('send-reminders failed:', e)
    return new Response(JSON.stringify({ error: `Function error: ${e?.message || e}` }), { status: 500, headers: { ...CORS, 'Content-Type': 'application/json' } })
  }
}

async function handle(req) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const vapid = { publicKey: env('VAPID_PUBLIC_KEY'), privateKey: env('VAPID_PRIVATE_KEY'), subject: env('VAPID_SUBJECT') || 'mailto:admin@example.com' }
  if (!vapid.publicKey || !vapid.privateKey) return json({ error: 'VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY secrets are not set' }, 500)
  if (!serviceKey()) return json({ error: 'Service key not available — add a secret SERVICE_ROLE_KEY (Project Settings → API Keys → secret key)' }, 500)

  // 1) Daily run from the scheduler
  const cron = req.headers.get('x-cron-secret')
  if (cron) {
    if (!env('CRON_SECRET') || cron !== env('CRON_SECRET')) return json({ error: 'Bad cron secret' }, 401)
    const subs = await getAll('/rest/v1/push_subscriptions?select=id,user_id,endpoint,p256dh,auth')
    const byUser = {}
    subs.forEach((s) => (byUser[s.user_id] = byUser[s.user_id] || []).push(s))
    const summary = { users: 0, notified: 0, sent: 0, removed: 0 }
    for (const [userId, list] of Object.entries(byUser)) {
      summary.users++
      try {
        const digest = buildDigest(await userData(userId))
        if (!digest) continue
        const r = await pushToUser(userId, list, digest, vapid)
        summary.notified++; summary.sent += r.sent; summary.removed += r.removed
      } catch (e) { console.error('user failed', userId, e?.message) }
    }
    return json(summary)
  }

  // 2) Test from the app (signed-in user)
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
  const who = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: { apikey: serviceKey(), Authorization: `Bearer ${token}` } })
  if (!who.ok) return json({ error: 'Please sign in again' }, 401)
  const user = await who.json()
  const subs = await getAll(`/rest/v1/push_subscriptions?user_id=eq.${user.id}&select=id,user_id,endpoint,p256dh,auth`)
  if (!subs.length) return json({ error: 'No device has reminders switched on yet' }, 400)
  const digest = buildDigest(await userData(user.id))
  const message = {
    title: '✅ FinPulse reminders are working',
    body: digest ? `${digest.title} — ${digest.body}` : 'Nothing due in your reminder window right now. You will get a morning alert when something is.',
    url: '/#Dues', tag: 'finpulse-test',
  }
  const r = await pushToUser(user.id, subs, message, vapid)
  return json({ devices: subs.length, ...r })
}

if (typeof Deno !== 'undefined' && Deno.serve) Deno.serve(handler)
