import { createClient } from '@supabase/supabase-js'

// Cloud mode turns on when these two are set (Vercel → Project → Settings → Environment Variables, or .env)
const env = import.meta.env || {}
const URL = env.VITE_SUPABASE_URL
// accepts Supabase's new name (publishable key) or the older anon key name
const ANON = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY

export const cloudEnabled = !!(URL && ANON)
export const googleLoginEnabled = cloudEnabled && env.VITE_SUPABASE_GOOGLE === 'true'

// implicit flow: the emailed sign-in link works even if it's opened on another device or browser
export const supabase = cloudEnabled
  ? createClient(URL, ANON, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' } })
  : null

let currentUser = null
export const setCurrentUser = (u) => { currentUser = u }
export const getCurrentUser = () => currentUser
