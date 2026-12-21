import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { cloudEnabled } from '../lib/supabase.js'
import { useAuth } from './AuthGate.jsx'
import * as social from '../lib/social.js'

const EMPTY = { me: null, friends: [], households: [], linkable: [], iOwe: [], toApprove: [], owedLinked: {} }
const Ctx = createContext({ ...EMPTY, enabled: false, ready: false, error: '', refresh: async () => {} })

export function SocialProvider({ children }) {
  const { user } = useAuth()
  const enabled = cloudEnabled && !!user
  const [state, setState] = useState(EMPTY)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    if (!enabled) return
    try {
      setState(await social.loadSocial())
      setError('')
    } catch (e) {
      setError(e.message)
    } finally {
      setReady(true)
    }
  }, [enabled])

  useEffect(() => {
    if (!enabled) return
    social.ensureProfile(user).catch(() => {}).finally(refresh)
    // pick up friends' payments and approvals without a reload
    const t = setInterval(() => document.visibilityState === 'visible' && refresh(), 60000)
    const onFocus = () => refresh()
    window.addEventListener('focus', onFocus)
    return () => { clearInterval(t); window.removeEventListener('focus', onFocus) }
  }, [enabled, user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  return <Ctx.Provider value={{ ...state, enabled, ready, error, refresh }}>{children}</Ctx.Provider>
}

export const useSocial = () => useContext(Ctx)
