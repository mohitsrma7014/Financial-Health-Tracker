import { useEffect, useState } from 'react'
import {
  LayoutDashboard, TrendingUp, HeartPulse, ArrowDownLeft, ArrowUpRight, Landmark, PiggyBank, Sparkles,
  Settings as SettingsIcon, Plus, Menu, Moon, Sun, Cloud, HardDrive, X, Bell, LogOut, Target, PartyPopper, HandCoins, Users,
} from 'lucide-react'
import { useData } from './context/DataContext.jsx'
import { useTheme } from './lib/theme.jsx'
import { usePrefs } from './lib/prefs.jsx'
import DuesPage, { useDues } from './components/Dues.jsx'
import { inr } from './lib/format.js'
import { useAuth } from './context/AuthGate.jsx'
import ImportWizard from './components/ImportWizard.jsx'
import { countRows } from './lib/api.js'
import { Modal } from './components/UI.jsx'
import { EntityForm } from './components/EntityPage.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Insights from './pages/Insights.jsx'
import Projection from './pages/Projection.jsx'
import Settings from './pages/Settings.jsx'
import GoalsPage from './pages/Goals.jsx'
import EventsPage from './pages/Events.jsx'
import LentPage, { SplitForm } from './pages/Lent.jsx'
import PeoplePage from './pages/People.jsx'
import InviteAccept from './components/InviteAccept.jsx'
import { useSocial } from './context/SocialContext.jsx'
import { cloudEnabled } from './lib/supabase.js'
import { pendingInvite } from './lib/social.js'
import { IncomesPage, ExpensesPage, LoansPage, SavingsPage, OneTimePage, LoanPreview } from './pages/DataPages.jsx'

export const NAV = [
  { group: 'Overview', items: [
    { id: 'Dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'Dues', label: 'Dues & reminders', icon: Bell },
    { id: 'Goals', label: 'Goals & planning', icon: Target, sheet: 'Goals' },
    { id: 'Projection', label: 'Forecast', icon: TrendingUp },
    { id: 'Insights', label: 'Health', icon: HeartPulse },
  ] },
  { group: 'Money', items: [
    { id: 'Incomes', label: 'Incomes', icon: ArrowDownLeft, sheet: 'Incomes' },
    { id: 'Expenses', label: 'Expenses', icon: ArrowUpRight, sheet: 'Expenses' },
    { id: 'Loans', label: 'Loans & EMIs', icon: Landmark, sheet: 'Loans' },
    { id: 'Savings', label: 'Savings', icon: PiggyBank, sheet: 'Savings' },
    { id: 'OneTime', label: 'Irregular', icon: Sparkles, sheet: 'OneTime' },
    { id: 'Events', label: 'Events', icon: PartyPopper, sheet: 'Events' },
    { id: 'Lent', label: 'Lent & splits', icon: HandCoins, sheet: 'Receivables' },
    ...(cloudEnabled ? [{ id: 'People', label: 'Family & friends', icon: Users }] : []),
  ] },
  { group: 'App', items: [{ id: 'Settings', label: 'Settings', icon: SettingsIcon }] },
]
const ALL = NAV.flatMap((g) => g.items)

export const ADD_TYPES = [
  { sheet: 'Incomes', label: 'Income', desc: 'Salary, variable pay, freelance', icon: ArrowDownLeft, tone: 'in' },
  { sheet: 'Expenses', label: 'Regular expense', desc: 'Rent, bills, subscriptions', icon: ArrowUpRight, tone: 'out' },
  { sheet: 'Loans', label: 'Loan / EMI', desc: 'Running or new loan', icon: Landmark, tone: 'emi' },
  { sheet: 'Savings', label: 'Saving / investment', desc: 'FD, SIP, PF, gold…', icon: PiggyBank, tone: 'save' },
  { sheet: 'OneTime', label: 'One-time entry', desc: 'Unplanned spend, bonus, gift', icon: Sparkles, tone: '' },
  { sheet: 'Receivables', label: 'Lent / split a bill', desc: 'Money others owe you back', icon: HandCoins, tone: 'in' },
  { sheet: 'Events', label: 'Event', desc: 'Festival, function, occasion', icon: PartyPopper, tone: 'out' },
  { sheet: 'Goals', label: 'Goal / plan', desc: 'Purchase, occasion, trip, emergency', icon: Target, tone: 'save' },
]

function QuickAdd({ initialSheet, onClose, go }) {
  const [sheet, setSheet] = useState(initialSheet || null)
  const type = ADD_TYPES.find((t) => t.sheet === sheet)
  return (
    <Modal title={type ? `Add ${type.label.toLowerCase()}` : 'Add new'} onClose={onClose} wide={!!type}>
      {!type ? (
        <div className="chooser">
          {ADD_TYPES.map((t) => (
            <button key={t.sheet} className="choice" onClick={() => setSheet(t.sheet)}>
              <span className={`item-avatar ${t.tone}`}><t.icon size={18} /></span>
              <span><b>{t.label}</b><small>{t.desc}</small></span>
            </button>
          ))}
        </div>
      ) : (
        sheet === 'Receivables' ? (
          <SplitForm onDone={() => { onClose(); go('Lent') }} />
        ) : <EntityForm
          sheet={sheet}
          preview={sheet === 'Loans' ? LoanPreview : undefined}
          onDone={() => {
            onClose()
            go(ALL.find((n) => n.sheet === sheet).id)
          }}
        />
      )}
    </Modal>
  )
}

// Browser notifications for dues within 3 days or overdue — at most once per due per day.
function useDueNotifications(r, prefs) {
  useEffect(() => {
    if (!prefs.notify || typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    const fire = () => {
      const today = new Date().toDateString()
      let sent = {}
      try { sent = JSON.parse(localStorage.getItem('finpulse_notified')) || {} } catch { /* ignore */ }
      r.open.filter((d) => d.daysLeft <= 3).forEach((d) => {
        if (sent[d.payId] === today) return
        const when = d.daysLeft < 0 ? `${-d.daysLeft} day(s) overdue` : d.daysLeft === 0 ? 'due today' : d.daysLeft === 1 ? 'due tomorrow' : `due in ${d.daysLeft} days`
        try {
          new Notification(`${d.name} — ${inr(d.amount)}`, { body: `${d.kind === 'emi' ? 'EMI' : d.kind === 'collect' ? 'Money to collect' : d.kind === 'payback' ? 'Give back' : 'Bill'} ${when}. Open FinPulse and tick it when paid.`, tag: d.payId })
          sent[d.payId] = today
        } catch { /* some mobile browsers only allow notifications via service worker */ }
      })
      localStorage.setItem('finpulse_notified', JSON.stringify(sent))
    }
    fire()
    const t = setInterval(fire, 30 * 60 * 1000)
    return () => clearInterval(t)
  }, [r, prefs.notify])
}

function useFirstRunImport(mode, ready, data) {
  // offer the import wizard once, the first time a signed-in account is empty
  const [show, setShow] = useState(false)
  const { user } = useAuth()
  useEffect(() => {
    if (mode !== 'cloud' || !ready || !user || pendingInvite()) return // an invite is shown first
    const key = `finpulse_import_offered_${user.id}`
    if (countRows(data) === 0 && !localStorage.getItem(key)) { localStorage.setItem(key, '1'); setShow(true) }
  }, [mode, ready, user, data])
  return [show, setShow]
}

export default function App() {
  const { ready, loading, error, setError, saving, mode, data } = useData()
  const { theme, toggle } = useTheme()
  const [page, setPage] = useState(() => location.hash.slice(1) || 'Dashboard')
  const [adding, setAdding] = useState(null) // null | {sheet?}
  const [menu, setMenu] = useState(false)
  const { prefs } = usePrefs()
  const { user, signOut } = useAuth()
  const [welcomeImport, setWelcomeImport] = useFirstRunImport(mode, ready, data)
  const duesR = useDues()
  useDueNotifications(duesR, prefs)
  const dueCount = duesR.open.length
  const soc = useSocial()
  // friends' "I've paid" waiting for you + what you still owe friends
  const splitCount = soc.toApprove.length + soc.iOwe.filter((x) => x.status === 'open').length

  useEffect(() => {
    const onHash = () => setPage(location.hash.slice(1) || 'Dashboard')
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  useEffect(() => {
    if (location.hash.slice(1) !== page) location.hash = page
    window.scrollTo(0, 0)
  }, [page])

  const go = (id) => { setPage(id); setMenu(false) }
  const current = ALL.find((n) => n.id === page)

  const pages = {
    Dashboard: <Dashboard go={go} onAdd={(sheet) => setAdding({ sheet })} />,
    Dues: <DuesPage go={go} />,
    Goals: <GoalsPage />,
    Events: <EventsPage />,
    Lent: <LentPage />,
    People: <PeoplePage />,
    Incomes: <IncomesPage />,
    Expenses: <ExpensesPage />,
    Loans: <LoansPage />,
    Savings: <SavingsPage />,
    OneTime: <OneTimePage />,
    Projection: <Projection />,
    Insights: <Insights />,
    Settings: <Settings />,
  }

  const status = (
    <span className="sync" title={mode === 'cloud' ? `Signed in as ${user?.email}` : mode === 'sheets' ? 'Data stored in Google Sheets' : 'Data stored in this browser only'}>
      {mode === 'local' ? <HardDrive size={14} /> : <Cloud size={14} />}
      <span className="sync-label">{saving ? 'Saving…' : loading && ready ? 'Syncing…' : mode === 'cloud' ? (user?.email || 'Cloud') : mode === 'sheets' ? 'Google Sheets' : 'This browser'}</span>
    </span>
  )
  const themeBtn = (
    <button className="icon-btn" onClick={toggle} title="Toggle dark mode" aria-label="Toggle dark mode">
      {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
    </button>
  )

  return (
    <div className="app">
      {/* Desktop sidebar */}
      <aside className="sidebar">
        <div className="brand"><span className="logo">₹</span>FinPulse</div>
        <button className="btn new-btn" onClick={() => setAdding({ sheet: current?.sheet })}><Plus size={16} /> New entry</button>
        <nav className="sidebar-nav">
        {NAV.map((g) => (
          <div key={g.group} className="nav-group">
            <div className="nav-label">{g.group}</div>
            {g.items.map((n) => (
              <button key={n.id} className={`nav-item ${page === n.id ? 'active' : ''}`} onClick={() => go(n.id)}>
                <n.icon size={17} />
                {n.label}
                {n.sheet && data[n.sheet]?.length > 0 && <span className="count">{data[n.sheet].length}</span>}
                {n.id === 'Dues' && dueCount > 0 && <span className={`nav-badge ${duesR.overdue.length ? 'red' : ''}`}>{dueCount}</span>}
                {n.id === 'Lent' && splitCount > 0 && <span className="nav-badge" title="Approvals waiting / you owe friends">{splitCount}</span>}
              </button>
            ))}
          </div>
        ))}
        </nav>
        <div className="sidebar-foot">{status}<span className="row">{themeBtn}{signOut && <button className="icon-btn" title="Sign out" aria-label="Sign out" onClick={() => confirm('Sign out on this device?') && signOut()}><LogOut size={16} /></button>}</span></div>
      </aside>

      {/* Mobile top bar */}
      <header className="topbar">
        <div className="brand"><span className="logo">₹</span>FinPulse</div>
        <div className="row gap small muted">
          {status}
          <button className="icon-btn bell" onClick={() => go('Dues')} aria-label="Dues">
            <Bell size={18} />{dueCount > 0 && <span className={`bell-badge ${duesR.overdue.length ? 'red' : ''}`}>{dueCount}</span>}
          </button>
          {themeBtn}
        </div>
      </header>

      <main className="main">
        {error && (
          <div className="alert">
            {error}
            <button className="icon-btn" onClick={() => setError('')}><X size={16} /></button>
          </div>
        )}
        {!ready ? <div className="loading">Loading your data…</div> : pages[page] || pages.Dashboard}
      </main>

      {/* Mobile bottom nav */}
      <nav className="bottom-nav">
        {[ALL[0], ALL[1]].map((n) => (
          <button key={n.id} className={`bn-item ${page === n.id ? 'active' : ''}`} onClick={() => go(n.id)}>
            <span className="bell"><n.icon size={21} />{n.id === 'Dues' && dueCount > 0 && <span className={`bell-badge ${duesR.overdue.length ? 'red' : ''}`} style={{ top: -6, right: -10 }}>{dueCount}</span>}</span>{n.id === 'Dashboard' ? 'Home' : n.id === 'Dues' ? 'Dues' : n.label}
          </button>
        ))}
        <button className="bn-add" aria-label="Add new" onClick={() => setAdding({ sheet: current?.sheet })}><Plus size={24} /></button>
        <button className={`bn-item ${page === 'Insights' ? 'active' : ''}`} onClick={() => go('Insights')}><HeartPulse size={21} />Health</button>
        <button className={`bn-item ${menu || !['Dashboard', 'Dues', 'Insights'].includes(page) ? 'active' : ''}`} onClick={() => setMenu(true)}>
          <Menu size={21} />More
        </button>
      </nav>

      {menu && (
        <Modal title="Go to" onClose={() => setMenu(false)}>
          <div className="menu-grid">
            {ALL.map((n) => (
              <button key={n.id} className={`menu-tile ${page === n.id ? 'active' : ''}`} onClick={() => go(n.id)}>
                <n.icon size={22} />{n.label}
              </button>
            ))}
          </div>
        </Modal>
      )}

      {ready && <InviteAccept go={go} />}
      {welcomeImport && <ImportWizard welcome onClose={() => setWelcomeImport(false)} />}
      {adding && <QuickAdd initialSheet={adding.sheet} onClose={() => setAdding(null)} go={go} />}
    </div>
  )
}
