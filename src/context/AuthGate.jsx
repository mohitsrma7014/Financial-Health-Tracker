import { createContext, useContext, useEffect, useState } from 'react'
import { supabase, cloudEnabled, setCurrentUser } from '../lib/supabase.js'
import Login from '../pages/Login.jsx'
import { disablePush } from '../lib/push.js'

const AuthCtx = createContext({ user: null, signOut: () => {} })
export const useAuth = () => useContext(AuthCtx)

/** In cloud mode: show the login screen until signed in, then render the app for that user. */
export default function AuthGate({ children }) {
  const [session, setSession] = useState(undefined) // undefined = still checking

  useEffect(() => {
    // clean auth tokens / codes out of the address bar after a magic-link or Google sign-in
    if (session && /[?&#](code|access_token)=/.test(location.href)) history.replaceState(null, '', location.pathname + (location.hash.includes('access_token') ? '' : location.hash))
  }, [session])

  useEffect(() => {
    if (!cloudEnabled) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  if (!cloudEnabled) return <AuthCtx.Provider value={{ user: null, signOut: null }}>{children(null)}</AuthCtx.Provider>
  if (session === undefined) return <div className="loading">Loading…</div>
  if (!session) {
    setCurrentUser(null)
    return <Login />
  }
  setCurrentUser(session.user)

  const signOut = async () => {
    // a shared / old device should stop receiving this account's reminders
    await disablePush().catch(() => {})
    await supabase.auth.signOut()
    setCurrentUser(null)
  }
  return <AuthCtx.Provider value={{ user: session.user, signOut }}>{children(session.user)}</AuthCtx.Provider>
}
