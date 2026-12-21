// Reminders that arrive even when FinPulse is closed (Web Push).
import { supabase, cloudEnabled, getCurrentUser } from './supabase.js'
import { b64u } from './webpush.js'

const VAPID = (import.meta.env || {}).VITE_VAPID_PUBLIC_KEY || ''
export const pushConfigured = cloudEnabled && !!VAPID
export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

function deviceName() {
  const ua = navigator.userAgent
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser'
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iPhone/iPad' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : ''
  return `${browser}${os ? ' on ' + os : ''}`
}

async function registration() {
  return (await navigator.serviceWorker.getRegistration()) || navigator.serviceWorker.register('/sw.js')
}

export async function currentSubscription() {
  if (!pushSupported()) return null
  const reg = await navigator.serviceWorker.getRegistration()
  return reg ? reg.pushManager.getSubscription() : null
}

/** Ask permission, subscribe this device and save it to the account */
export async function enablePush() {
  if (!pushConfigured) throw new Error('Reminders are not set up yet (VITE_VAPID_PUBLIC_KEY is missing).')
  if (!pushSupported()) throw new Error('This browser does not support push notifications.')
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') throw new Error('Notifications are blocked. Allow them in the browser’s site settings (🔒 in the address bar), then try again.')
  const reg = await registration()
  await navigator.serviceWorker.ready
  const key = b64u.decode(VAPID)
  let sub = await reg.pushManager.getSubscription()
  // an old subscription made with a different key can't be reused
  if (sub && sub.options?.applicationServerKey && b64u.encode(sub.options.applicationServerKey) !== VAPID) { await sub.unsubscribe(); sub = null }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  const j = sub.toJSON()
  const { error } = await supabase.from('push_subscriptions').upsert(
    { user_id: getCurrentUser()?.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, device: deviceName() },
    { onConflict: 'endpoint' }
  )
  if (error) {
    if (/push_subscriptions/.test(error.message) && /does not exist|not find/i.test(error.message)) throw new Error('Run supabase/phase3.sql in the Supabase SQL Editor first.')
    throw new Error(error.message)
  }
  return sub
}

/** Stop reminders on this device (also used on sign-out so a shared device stops getting your alerts) */
export async function disablePush() {
  const sub = await currentSubscription()
  if (!sub) return
  try { if (supabase && getCurrentUser()) await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint) } catch { /* ignore */ }
  await sub.unsubscribe().catch(() => {})
}

export async function sendTestPush() {
  const { data, error } = await supabase.functions.invoke('send-reminders', { body: { test: true } })
  if (error) {
    let msg = error.message
    try { const body = await error.context?.json?.(); if (body?.error) msg = body.error } catch { /* ignore */ }
    if (error.name === 'FunctionsFetchError') msg = 'Could not reach the send-reminders function. Check it is deployed with the code from this version, and try again.'
    else if (error.context?.status === 404) msg = 'The send-reminders function is not deployed yet (see the Phase 3 setup steps).'
    throw new Error(msg)
  }
  return data
}

export async function myDevices() {
  const { data, error } = await supabase.from('push_subscriptions').select('id, device, created_at, last_sent_at, endpoint').order('created_at')
  if (error) return []
  return data
}
