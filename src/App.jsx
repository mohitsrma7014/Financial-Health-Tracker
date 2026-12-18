import { useEffect, useState } from 'react'
import {
  LayoutDashboard, TrendingUp, HeartPulse, ArrowDownLeft, ArrowUpRight, Landmark, PiggyBank, Sparkles,
  Settings as SettingsIcon, Plus, Menu, Moon, Sun, Cloud, HardDrive, X,
} from 'lucide-react'
import { useData } from './context/DataContext.jsx'
import { useTheme } from './lib/theme.jsx'
import { Modal } from './components/UI.jsx'
import { EntityForm } from './components/EntityPage.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Insights from './pages/Insights.jsx'
import Projection from './pages/Projection.jsx'
import Settings from './pages/Settings.jsx'
import { IncomesPage, ExpensesPage, LoansPage, SavingsPage, OneTimePage, LoanPreview } from './pages/DataPages.jsx'

export const NAV = [
  { group: 'Overview', items: [
    { id: 'Dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'Projection', label: 'Forecast', icon: TrendingUp },
    { id: 'Insights', label: 'Health', icon: HeartPulse },
  ] },
  { group: 'Money', items: [
    { id: 'Incomes', label: 'Incomes', icon: ArrowDownLeft, sheet: 'Incomes' },
    { id: 'Expenses', label: 'Expenses', icon: ArrowUpRight, sheet: 'Expenses' },
    { id: 'Loans', label: 'Loans & EMIs', icon: Landmark, sheet: 'Loans' },
    { id: 'Savings', label: 'Savings', icon: PiggyBank, sheet: 'Savings' },
    { id: 'OneTime', label: 'Irregular', icon: Sparkles, sheet: 'OneTime' },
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
        <EntityForm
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

export default function App() {
  const { ready, loading, error, setError, saving, mode, data } = useData()
  const { theme, toggle } = useTheme()
  const [page, setPage] = useState(() => location.hash.slice(1) || 'Dashboard')
  const [adding, setAdding] = useState(null) // null | {sheet?}
  const [menu, setMenu] = useState(false)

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
    <span className="sync" title={mode === 'sheets' ? 'Data stored in Google Sheets' : 'Data stored in this browser only'}>
      {mode === 'sheets' ? <Cloud size={14} /> : <HardDrive size={14} />}
      {saving ? 'Saving…' : loading && ready ? 'Syncing…' : mode === 'sheets' ? 'Google Sheets' : 'This browser'}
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
        {NAV.map((g) => (
          <div key={g.group} className="nav-group">
            <div className="nav-label">{g.group}</div>
            {g.items.map((n) => (
              <button key={n.id} className={`nav-item ${page === n.id ? 'active' : ''}`} onClick={() => go(n.id)}>
                <n.icon size={17} />
                {n.label}
                {n.sheet && data[n.sheet]?.length > 0 && <span className="count">{data[n.sheet].length}</span>}
              </button>
            ))}
          </div>
        ))}
        <div className="sidebar-foot">{status}{themeBtn}</div>
      </aside>

      {/* Mobile top bar */}
      <header className="topbar">
        <div className="brand"><span className="logo">₹</span>FinPulse</div>
        <div className="row gap small muted">{status}{themeBtn}</div>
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
            <n.icon size={21} />{n.id === 'Dashboard' ? 'Home' : n.label}
          </button>
        ))}
        <button className="bn-add" aria-label="Add new" onClick={() => setAdding({ sheet: current?.sheet })}><Plus size={24} /></button>
        <button className={`bn-item ${page === 'Insights' ? 'active' : ''}`} onClick={() => go('Insights')}><HeartPulse size={21} />Health</button>
        <button className={`bn-item ${menu || !['Dashboard', 'Projection', 'Insights'].includes(page) ? 'active' : ''}`} onClick={() => setMenu(true)}>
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

      {adding && <QuickAdd initialSheet={adding.sheet} onClose={() => setAdding(null)} go={go} />}
    </div>
  )
}
