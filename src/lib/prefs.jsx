import { createContext, useContext, useEffect, useState } from 'react'

// Per-device preferences (reminder window, notifications…)
const KEY = 'finpulse_prefs'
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
    // dues before this date are never shown as overdue (avoids old EMIs flagging on first use)
    duesSince: todayIso(),
    ...p,
  }
}

export function PrefsProvider({ children }) {
  const [prefs, setPrefs] = useState(load)
  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(prefs)) }, [prefs])
  const update = (patch) => setPrefs((p) => ({ ...p, ...patch }))
  return <PrefsCtx.Provider value={{ prefs, update }}>{children}</PrefsCtx.Provider>
}

export const usePrefs = () => useContext(PrefsCtx)
