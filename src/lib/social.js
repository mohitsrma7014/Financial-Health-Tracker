// Phase 4: friends, households, invite links, shared splits (cloud mode only)
import { supabase, cloudEnabled, getCurrentUser } from './supabase.js'
import { recvState } from './finance.js'

export const SHAREABLE = ['Incomes', 'Expenses', 'Loans', 'Savings', 'OneTime', 'Goals', 'Events']
const me = () => getCurrentUser()?.id
const PENDING = 'finpulse_pending_invite'

function check({ data, error }) {
  if (error) {
    if (/relation .* does not exist|Could not find the (table|function)/i.test(error.message)) throw new Error('Family & friends is not set up yet: run supabase/phase4.sql in the Supabase SQL Editor.')
    throw new Error(error.message)
  }
  return data
}

/* ---------- invite links ---------- */
// called before login: keep the invite so it survives the sign-in email round trip
export function captureInviteFromUrl() {
  const m = location.hash.match(/^#invite=([a-f0-9]{20,100})$/i)
  if (!m) return
  try { localStorage.setItem(PENDING, m[1]) } catch { /* ignore */ }
  history.replaceState(null, '', location.pathname + '#Dashboard')
}
export const pendingInvite = () => { try { return localStorage.getItem(PENDING) } catch { return null } }
export const clearPendingInvite = () => { try { localStorage.removeItem(PENDING) } catch { /* ignore */ } }
export const inviteUrl = (token) => `${location.origin}/#invite=${token}`

export async function createInvite(kind, householdId) {
  const token = check(await supabase.rpc('create_invite', { p_kind: kind, p_household: householdId || null }))
  return inviteUrl(token)
}
export const inviteInfo = async (token) => check(await supabase.rpc('invite_info', { p_token: token }))
export const acceptInvite = async (token) => check(await supabase.rpc('accept_invite', { p_token: token }))

/* ---------- profile ---------- */
export async function ensureProfile(user) {
  const rows = check(await supabase.from('profiles').select('user_id, name, email').eq('user_id', user.id))
  if (!rows.length) {
    const name = user.user_metadata?.display_name || (user.email || '').split('@')[0]
    check(await supabase.from('profiles').insert({ user_id: user.id, name, email: user.email }))
    return { user_id: user.id, name, email: user.email }
  }
  if (rows[0].email !== user.email) check(await supabase.from('profiles').update({ email: user.email }).eq('user_id', user.id))
  return rows[0]
}
export async function setMyName(name) {
  check(await supabase.from('profiles').update({ name: name.trim().slice(0, 60), updated_at: new Date().toISOString() }).eq('user_id', me()))
}

/* ---------- everything the People page and splits need, in one go ---------- */
export async function loadSocial() {
  const uid = me()
  const [conns, members, shares] = await Promise.all([
    supabase.from('connections').select('a, b, created_at'),
    supabase.from('household_members').select('household_id, user_id, role, joined_at, households(id, name, created_by)'),
    supabase.from('split_shares').select('*').order('date', { ascending: false }),
  ])
  const c = check(conns), m = check(members), s = check(shares)
  const ids = new Set([uid])
  c.forEach((x) => ids.add(x.a === uid ? x.b : x.a))
  m.forEach((x) => ids.add(x.user_id))
  s.forEach((x) => { ids.add(x.owner); ids.add(x.debtor) })
  const profs = check(await supabase.from('profiles').select('user_id, name, email').in('user_id', [...ids]))
  const people = Object.fromEntries(profs.map((p) => [p.user_id, p]))
  const nameOf = (id) => people[id]?.name || people[id]?.email || 'Someone'

  const households = {}
  m.forEach((x) => {
    const h = (households[x.household_id] = households[x.household_id] || { id: x.household_id, name: x.households?.name, owner: x.households?.created_by, members: [] })
    h.members.push({ id: x.user_id, role: x.role, name: nameOf(x.user_id), email: people[x.user_id]?.email, joined: x.joined_at })
  })
  const friends = c.map((x) => { const id = x.a === uid ? x.b : x.a; return { id, name: nameOf(id), email: people[id]?.email, since: x.created_at } })
  // anyone you can link to a split: friends + household members
  const linkable = {}
  friends.forEach((f) => { linkable[f.id] = f })
  Object.values(households).forEach((h) => h.members.forEach((p) => { if (p.id !== uid && !linkable[p.id]) linkable[p.id] = { id: p.id, name: p.name, email: p.email } }))

  return {
    me: people[uid] || { user_id: uid },
    friends: friends.sort((a, b) => a.name.localeCompare(b.name)),
    households: Object.values(households).sort((a, b) => String(a.name).localeCompare(String(b.name))),
    linkable: Object.values(linkable).sort((a, b) => a.name.localeCompare(b.name)),
    iOwe: s.filter((x) => x.debtor === uid).map((x) => ({ ...x, ownerName: nameOf(x.owner) })),
    toApprove: s.filter((x) => x.owner === uid && x.status === 'claimed').map((x) => ({ ...x, debtorName: nameOf(x.debtor) })),
    owedLinked: Object.fromEntries(s.filter((x) => x.owner === uid).map((x) => [x.record_id, x])),
  }
}

export const removeFriend = async (id) => {
  const [a, b] = [me(), id].sort()
  check(await supabase.from('connections').delete().eq('a', a).eq('b', b))
}
export const createHousehold = async (name) => check(await supabase.rpc('create_household', { p_name: name }))
export const renameHousehold = async (id, name) => check(await supabase.from('households').update({ name: name.trim() }).eq('id', id))
export const deleteHousehold = async (id) => check(await supabase.from('households').delete().eq('id', id))
export const leaveHousehold = async (id) => check(await supabase.from('household_members').delete().eq('household_id', id).eq('user_id', me()))
export const removeMember = async (id, userId) => check(await supabase.from('household_members').delete().eq('household_id', id).eq('user_id', userId))
export const householdItems = async (id) => check(await supabase.from('shared_items').select('owner, id, sheet, data, updated_at').eq('household_id', id))

/* ---------- splits with FinPulse friends ---------- */
export const claimPaid = async (id, amount, note) => check(await supabase.rpc('claim_split_paid', { p_id: id, p_amount: amount, p_note: note || null }))
export const cancelClaim = async (id) => check(await supabase.rpc('cancel_split_claim', { p_id: id }))
export const decideClaim = async (id, approve) => check(await supabase.rpc('decide_split_claim', { p_id: id, p_approve: approve }))

/* ---------- keep shared copies in step with your own entries (called by DataContext) ---------- */
const sharedId = (sheet, id) => `${sheet}-${id}`.slice(0, 100)
const plain = (row) => Object.fromEntries(Object.entries(row).filter(([k]) => !k.startsWith('_')))

// a share target you no longer belong to (left the household / removed the friend) shouldn't block saving
const stale = (e) => /row-level security|only link friends/i.test(e?.message || '')

export async function afterSave(sheet, row, prev) {
  try { await doAfterSave(sheet, row, prev) } catch (e) { if (!stale(e)) throw e }
}

async function doAfterSave(sheet, row, prev) {
  if (!cloudEnabled || !me()) return
  if (sheet === 'Receivables') {
    if (row.linkedUser) {
      check(await supabase.rpc('upsert_split_share', {
        p_record_id: row.id, p_debtor: row.linkedUser, p_title: row.title || '', p_kind: row.kind || 'Split',
        p_amount: Number(row.amount) || 0, p_got: recvState(row).got, p_date: row.date || null, p_due: row.dueBy || null,
      }))
    } else if (prev?.linkedUser) {
      check(await supabase.from('split_shares').delete().eq('owner', me()).eq('record_id', row.id))
    }
    return
  }
  if (!SHAREABLE.includes(sheet)) return
  if (row.shareHousehold) {
    check(await supabase.from('shared_items').upsert(
      { owner: me(), id: sharedId(sheet, row.id), household_id: row.shareHousehold, sheet, data: plain(row), updated_at: new Date().toISOString() },
      { onConflict: 'owner,id' }
    ))
  } else if (prev?.shareHousehold) {
    check(await supabase.from('shared_items').delete().eq('owner', me()).eq('id', sharedId(sheet, row.id)))
  }
}

export async function afterRemove(sheet, row) {
  if (!cloudEnabled || !me() || !row) return
  if (sheet === 'Receivables' && row.linkedUser) check(await supabase.from('split_shares').delete().eq('owner', me()).eq('record_id', row.id))
  if (SHAREABLE.includes(sheet) && row.shareHousehold) check(await supabase.from('shared_items').delete().eq('owner', me()).eq('id', sharedId(sheet, row.id)))
}
