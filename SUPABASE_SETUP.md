# Moving FinPulse to Supabase (multi-user cloud)

Once this is set up, anyone can sign up with their email and gets their own private account.
Row Level Security in the database makes sure nobody can see or change anyone else's data.
Your current Google Sheet keeps working until you switch, and its data comes across with one click.

> Until the two environment variables in step 4 are set, the app keeps running in the old single-user mode.

## 1. Create the project (about 3 minutes)
1. Go to **supabase.com** → sign in → **New project**.
2. Choose a name (e.g. `finpulse`) and a strong database password (store it safely), and pick the region closest to your users (for India: **Mumbai**).

## 2. Create the database (1 minute)
1. In the project, open **SQL Editor → New query**.
2. Paste the whole of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**. It's safe to run again later.
3. You should see "Success. No rows returned". **Table Editor** now shows a `records` table with RLS enabled.

## 3. Set up sign-in
1. **Authentication → URL Configuration**
   - **Site URL**: `https://myftracker.vercel.app` (your live address)
   - **Redirect URLs**: add `https://myftracker.vercel.app` and `http://localhost:5173`
2. **Authentication → Sign In / Providers → Email** should be enabled (it is by default).
3. **Email template: nothing to do.** The default email contains a **Sign in** link, which works on any device. Supabase only lets you edit templates (for example to add a 6-digit code with `{{ .Token }}`) after you connect custom SMTP (next point).
4. **Before inviting other people**: Supabase's built-in email sender is only meant for testing and has a low hourly limit. Under **Authentication → Emails → SMTP Settings**, connect a mail provider (e.g. Resend, Brevo or Amazon SES), most of which have a free tier.

**Optional: "Continue with Google"**
1. In Google Cloud Console → APIs & Services → Credentials → **Create OAuth client ID** (Web application).
   Authorised redirect URI: `https://YOUR-PROJECT.supabase.co/auth/v1/callback`
2. In Supabase → **Authentication → Sign In / Providers → Google**, paste the Client ID and Secret, then enable it.
3. Set `VITE_SUPABASE_GOOGLE=true` (step 4).

## 4. Connect the app
1. In Supabase, click **Connect** → Framework **React**, Variant **Vite** → the **.env** tab shows two lines. Copy both exactly:
   - `VITE_SUPABASE_URL=https://….supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_…` (the older `VITE_SUPABASE_ANON_KEY=eyJ…` also works)
   (The anon key is meant to be public; RLS protects the data. **Never** put the `service_role` key in the app.)
2. **Vercel** → your project → **Settings → Environment Variables** → add both (and `VITE_SUPABASE_GOOGLE` if you use Google) → **Deployments → ⋯ → Redeploy**.
3. For local development, put the same lines in a `.env` file (see `.env.example`) and restart `npm run dev`.

## 5. Bring your data across
1. Open the app → sign in with your email.
2. Your account is empty the first time, so **"Welcome! Bring your existing data"** opens automatically (later: **Settings → Account → Import**). Choose one:
   - **My Google Sheet**: paste your Apps Script URL and API key (pre-filled if you used them in this browser). Nothing to download.
   - **Excel file**: in Google Sheets, **File → Download → Microsoft Excel (.xlsx)** and pick that file. Any spreadsheet works if its tabs are named like the app's sections (Incomes, Expenses, Loans, Savings, OneTime/Irregular, Goals, Events, Receivables…) and the first row has the column names.
   - **FinPulse backup (.json)** or **data saved in this browser**.
3. Check the preview (entries per section, examples), then click **Import**. Dates, amounts, change history, paid marks, splits and part payments all come across.

Re-running an import is safe: matching entries are skipped, so nothing is duplicated, and anything you deleted is never brought back.

## Phase 2 update (already set up before? run this once)
If you created the database **before** Phase 2, open **SQL Editor → New query**, paste [`supabase/phase2.sql`](supabase/phase2.sql) and click **Run**. It adds:
- **Delete my account** (Settings → Account), which removes the login and all its data
- **app_errors**, a private crash log. You can read it in **Table Editor → app_errors**; users can only add reports, never read them.

New projects get both automatically from `schema.sql`.

## Good to know
- **Each person's data is private.** Policies only allow `user_id = auth.uid()`, which was tested with two accounts.
- **Restore points** are stored per user in the browser; **Export backup** downloads a full copy any time.
- **Delete all my data** (Settings → Account) removes every entry in the account.
- Free Supabase projects can be paused after a period of inactivity. Check Supabase's current plan details before relying on it for other people.

---

## Phase 3: reminders even when FinPulse is closed

Every morning at **9:00 AM (India time)** each device that turned reminders on gets one notification listing overdue and upcoming EMIs, bills and money to collect. Nothing is sent on days with nothing due.

1. **Make the notification keys** (once, on your PC, inside the project folder):
   ```
   npm run vapid
   ```
   It prints five values. Keep this window open. The private key and CRON_SECRET are secret: don't commit them and don't share them.
2. **Vercel** → Project → Settings → Environment Variables → add `VITE_VAPID_PUBLIC_KEY` = the public key → **Redeploy**.
3. **Supabase → Edge Functions → Deploy a new function → Via Editor**
   - Name: `send-reminders`
   - Delete the sample code and paste the whole of `supabase/functions/send-reminders/index.ts`
   - Deploy. Then open the function → **Details** and turn **OFF** "Verify JWT" (it checks the sign-in itself), then Save.
4. **Edge Functions → Secrets** → add: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET` (values from step 1). The service key is provided automatically.
5. **SQL Editor**: open `supabase/phase3.sql`, replace `PASTE_CRON_SECRET_HERE` with your CRON_SECRET, then Run. (This adds the devices table and the 9 AM daily schedule.)
6. In the app: **Settings → Reminders → "Reminders when FinPulse is closed"** → allow notifications → **Send test**.

iPhone / iPad: install FinPulse first (Share → Add to Home Screen, iOS 16.4+), open it from the home screen, then switch reminders on.
To check the daily run: SQL Editor → `select * from cron.job_run_details order by start_time desc limit 5;`

---

## Phase 4: family & friends

One step: **SQL Editor** → paste all of `supabase/phase4.sql` → **Run**. Then open **Family & friends** in the app.

- **Friends:** Family & friends → *Create friend invite link* → send it on WhatsApp. When they open it and sign in, you're connected.
- **Shared splits:** Lent & splits → Add → next to a person pick *🔗 their name*. They see it under **You owe** and tap *I've paid*. It only counts once you tap **Received** under *Waiting for your approval* (or **Not received**).
- **Household:** Family & friends → *Create a household* → *Create invite link*. To share an entry: open it → Edit → **Share with household**. Members see only shared entries and can't edit them.
- Invite links work for 7 days. Removing someone from a household removes their shared entries from it.
