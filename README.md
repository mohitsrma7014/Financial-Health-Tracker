# FinPulse — Personal Finance Tracker

React + Vite front end with Google Sheets as the database (through a free Google Apps Script web app).
It works right away with browser storage, and you can switch to Google Sheets whenever you're ready.

## Multi-user cloud mode (Supabase)

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` and the app becomes multi-user:
- email-code / magic-link sign-in (plus optional Google)
- one private account per person, protected by Row Level Security
- an **import wizard** that brings data in from a Google Sheet, an Excel file, a backup or the browser

Also in cloud mode: reminder settings saved to the account (they follow you across devices), **Delete my account**, and a private crash log (`app_errors`). On every version, the app is **installable** (PWA): Settings → Install FinPulse, or the browser's install icon. It opens in its own window, loads instantly and opens offline.

Follow **[SUPABASE_SETUP.md](SUPABASE_SETUP.md)** for setup. The database schema is in [`supabase/schema.sql`](supabase/schema.sql). Without those variables, the app works as before (Google Sheets or browser storage).

## What it tracks

| Section | What you record | What it calculates |
|---|---|---|
| **Incomes** | Name, company/source, amount, frequency (monthly / quarterly / half-yearly / yearly / one-time), pay day, start & end date, hike rule (+x% or +₹x every N months, or a decrease) | Current monthly value, next hike date & amount, status (active / upcoming / ending soon / ended) |
| **Expenses** | Name, category, need/want, amount, frequency, due day, paid via, start/end, change rule | Monthly equivalent, needs vs wants split, next price change |
| **Loans & EMIs** | Running or new loan; EMI, debit day, **debited-from account**, plus any two of: first EMI date, last EMI/closing date, total EMIs, EMIs already paid. Loan amount, interest rate and outstanding are optional | EMIs paid/remaining, next EMI date, closing date, still to pay, estimated interest rate (from loan amount + EMI), outstanding principal, full schedule, EMI total per account |
| **Savings** | Type, **where it is saved** (bank/app/platform), current value, monthly contribution, expected return, liquid yes/no, goal | Totals by location, liquid emergency money, goal progress & months to goal |
| **Irregular** | One-time expenses or income with date, planned/done | Included in the month it falls in |

## Changes over time (history kept)

When a salary hike, rent increase or SIP step-up happens, click **⇡ Change** on that row. Then:
- pick the date it applies **from**
- enter the new amount, or a % change from the previous month's amount
- optionally set a new future hike rule

Months before that date keep their old values, and every change is listed in the row's **Change history**, which you open by clicking the row. Example: the plan was +10% a year but you got 8%. Record the 8% on the hike date, and future hikes build on the real amount. Changes are saved in the `Revisions` tab of the Google Sheet. Use **✎ Edit** only to fix a typo, because editing rewrites all past months.

## Dues & reminders

The **Dues** page and the dashboard list every EMI, and optionally every bill that has a due day, due within your reminder window (20 days by default; you can change it). Tick the **green box** when you pay. Anything not ticked stays as an alert, past-due items turn **overdue** in red, and the bell shows how many are open. Turn on **browser notifications** in Settings to get a pop-up for anything due within 3 days while the app is open. Paid marks are saved in the `Payments` tab.

## Goals & planning

Add a purchase, an occasion, a trip or an emergency with an amount, a date and a priority. The app shares your forecast free cash between goals (high priority and emergencies go first), can also use spare savings (liquid savings above a 3-month emergency reserve), and tells you for each goal whether it is **on track** or **short**. It also gives you the monthly set-aside amount, the earliest possible date, and concrete ways to close the gap: wants to cut, a temporary SIP reduction, moving the date, a smaller target, or extra income. **Can I afford it?** checks a purchase instantly before you commit.

Expenses and Loans also show a **this month** tick, so you can mark a bill or EMI as paid right where you see it.

## Events

Create an event (festival, wedding or function, birthday, puja, party, trip) with an optional budget, then add its expenses. For each expense, record **how it was paid** (UPI, cash, card or bank transfer) and **whose money** it was (your own, or borrowed and from whom, with an optional give-back date). Each event shows spent vs budget (or just the total if there's no budget), breakdowns by category, payment mode and own vs borrowed money, filter chips, and a **To give back** list per person with a tick to mark it returned. Give-back dates also show up in Dues. The Irregular page can be filtered by event.

## Lent & splits

Track money other people owe you:
- **I lent money**: who, how much, and a **take-back date**.
- **I paid for a group**: enter the total and the people. Split **equally** or with **custom amounts**, with you included in the split or not. Each person's share is worked out and tracked separately, and your own share can be added to your expenses automatically.

Each person gets a **received ✓** tick for full payment. For **part payments**, use **+ Part** on a share (e.g. ₹500 of ₹1,500), or **Got money** on a person to record an amount that fills their oldest shares first. Each share shows a progress bar and a payment history, with **Undo last** for mistakes. **Who owes you** totals everything per person (with overdue amounts) and has a one-tap **WhatsApp reminder** listing what they owe, plus **All received**. Take-back dates appear in **Dues** as "Collect from …". Money going out and coming back is included in the forecast, and money owed to you counts towards your net worth. Splits can be linked to an Event, where they show as "To collect for this event". Data lives in the `Receivables` tab, one row per person.

## Safety

- **No duplicate saves**: each new entry gets its ID when the form opens, and the Save button locks while saving, so double-clicking never creates a copy.

- **Upload review**: before browser data goes into the Google Sheet you see exactly what will be added or updated, and you can untick types. Nothing in the sheet is ever deleted by an upload.
- **Browser copy put aside**: after an upload, this browser's old copy is archived, so it can't merge in again.
- **Deleted items are remembered** in the `Deleted` tab, so an old copy from any browser can't bring them back.
- **Restore points**: a snapshot is saved automatically before every upload, restore or bulk replace (the last 5 are kept).
- **Typed confirmation** is required for replacing actions such as restoring a backup or loading sample data into a real sheet.

## Insights

- **Dashboard**: monthly income, expenses, EMIs, savings, free cash, net worth; what's still to pay **this month** and how many days are left; 12-month cash-flow chart; where your money goes; loan progress.
- **Forecast**: a month-by-month table and chart for 6 months up to 5 years. It shows income, expenses, EMIs, one-time items, savings contributions, free cash, the cumulative total, savings growth and debt reduction. It also notes when loans end or an income stops.
- **Health**: a score out of 100, savings rate, EMI-to-income (FOIR), emergency-fund months, a 50/30/20 check and debt-to-income. It then lists **positives**, **negatives** and **specific steps to improve**. Examples: how much to cut to reach a 20% savings rate, which loan to prepay first, redirecting a finished EMI into a SIP, months still needed to build the emergency fund, upcoming negative months.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
```

Want to explore first? Go to **Settings → Load sample data**.

## Connect Google Sheets (about 5 minutes)

1. Create a new Google Sheet.
2. **Extensions → Apps Script**. Replace the code with `apps-script/Code.gs`.
3. Change `API_KEY` at the top to your own secret and click save.
4. **Deploy → New deployment → Web app**. Set *Execute as*: **Me** and *Who has access*: **Anyone**, then authorise it.
5. Copy the web app URL (it ends in `/exec`). In the app, open **Settings**, paste the URL and the key, then click **Save & connect**.

The tabs `Incomes`, `Expenses`, `Loans`, `Savings`, `OneTime` and `Revisions` and their columns are created automatically. You can also view or edit the data directly in the sheet; the app reads it on every load.

> **If you edit Code.gs later**: go to Deploy → Manage deployments → Edit (pencil) → Version: *New version* → Deploy. If you skip this, the old code keeps running.

**Moving data from the browser to Sheets**: export a backup in Settings, connect Sheets, then restore the backup.

Optional: put the URL and key in a `.env` file (see `.env.example`) instead of typing them in Settings.

## Security note

Anyone who has both the web-app URL **and** the API key can read and write the sheet. Keep both private. Don't commit `.env` to a public repo. Don't store card or account numbers in the notes.

## Deploy

`npm run build` outputs a static site in `dist/`. You can host it on Vercel, Netlify, GitHub Pages or Firebase Hosting.

## Project structure

```
apps-script/Code.gs          Google Sheets backend
src/lib/finance.js           All calculations (EMI, projections, health score, insights)
src/lib/schemas.js           Field definitions → forms, tables, sheet columns
src/lib/api.js               Sheets / localStorage data layer
src/context/DataContext.jsx  App state + save/delete
src/components/              Generic CRUD page, modal, cards
src/pages/                   Dashboard, data pages, Forecast, Health, Settings
```

To add a new field, add it to `schemas.js`. The form, the table and the Google Sheet column all pick it up automatically.
