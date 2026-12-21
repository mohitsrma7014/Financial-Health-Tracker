import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { useData } from '../context/DataContext.jsx'

// Preferences. In cloud mode the reminder settings are saved to the account (a "Settings" record),
// so they follow you to every device. Notifications stay per device (each browser grants its own permission).
const KEY = 'finpulse_prefs'
const SYNCED = ['dueDays', 'dueBills', 'duesSince', 'pushDays']
const PrefsCtx = createContext(null)
const todayIso = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function load() {
  let p = {}
  try { p = JSON.parse(localStorage.getItem(KEY)) || {} } catch { /* ignore */ }
  return {
    dueDays: 20,
    dueBills: true,
    notify: false,
    pushDays: 3, // closed-app reminders: alert when a due is this many days away (or overdue)
    // dues before this date are never shown as overdue (avoids old EMIs flagging on first use)
    duesSince: todayIso(),
    ...p,
  }
}

const pickSynced = (p) => Object.fromEntries(SYNCED.filter((k) => p[k] !== undefined && p[k] !== '').map((k) => [k, p[k]]))

export function PrefsProvider({ children }) {
  const { data, save, mode, ready } = useData()
  const [prefs, setPrefs] = useState(load)
  const adopted = useRef(false)
  const remote = (data.Settings || []).find((r) => r.id === 'prefs')

  // first load in cloud mode: use the account's saved settings (or save this device's as the starting point)
  useEffect(() => {
    if (mode !== 'cloud' || !ready || adopted.current) return
    adopted.current = true
    if (remote) setPrefs((p) => ({ ...p, ...pickSynced(remote) }))
    else save('Settings', { id: 'prefs', ...pickSynced(prefs) })
  }, [mode, ready, remote]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(prefs)) }, [prefs])

  const update = (patch) => {
    const next = { ...prefs, ...patch }
    setPrefs(next)
    if (mode === 'cloud' && Object.keys(patch).some((k) => SYNCED.includes(k))) save('Settings', { id: 'prefs', ...pickSynced(next) })
  }
  return <PrefsCtx.Provider value={{ prefs, update, synced: mode === 'cloud' }}>{children}</PrefsCtx.Provider>
}

export const usePrefs = () => useContext(PrefsCtx)
