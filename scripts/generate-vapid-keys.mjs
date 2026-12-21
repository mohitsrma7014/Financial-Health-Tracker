// Run: node scripts/generate-vapid-keys.mjs
// Prints a fresh VAPID key pair (for push notifications) and a random CRON_SECRET. Keep the private values secret.
import { generateVapidKeys } from '../src/lib/webpush.js'
const { publicKey, privateKey } = await generateVapidKeys()
const cron = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('')
console.log(`
Vercel → Environment Variables:
  VITE_VAPID_PUBLIC_KEY=${publicKey}

Supabase → Edge Functions → Secrets:
  VAPID_PUBLIC_KEY=${publicKey}
  VAPID_PRIVATE_KEY=${privateKey}
  VAPID_SUBJECT=mailto:you@example.com   (use your own email)
  CRON_SECRET=${cron}

The CRON_SECRET also goes into supabase/phase3.sql (replace PASTE_CRON_SECRET_HERE).
`)
