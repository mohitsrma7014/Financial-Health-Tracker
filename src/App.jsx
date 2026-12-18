import { useEffect, useState } from 'react'
import { useData } from './context/DataContext.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Insights from './pages/Insights.jsx'
import Projection from './pages/Projection.jsx'
import Settings from './pages/Settings.jsx'
import { IncomesPage, ExpensesPage, LoansPage, SavingsPage, OneTimePage } from './pages/DataPages.jsx'

const NAV = [
  { id: 'Dashboard', icon: '◧', label: 'Dashboard' },
  { id: 'Incomes', icon: '↓', label: 'Incomes' },
  { id: 'Expenses', icon: '↑', label: 'Expenses' },
  { id: 'Loans', icon: '⟳', label: 'Loans & EMIs' },
  { id: 'Savings', icon: '◎', label: 'Savings' },
  { id: 'OneTime', icon: '✦', label: 'Irregular' },
  { id: 'Projection', icon: '↗', label: 'Forecast' },
  { id: 'Insights', icon: '♥', label: 'Health' },
  { id: 'Settings', icon: '⚙', label: 'Settings' },
]

export default function App() {
  const { loading, ready, error, setError, saving, mode } = useData()
  const [page, setPage] = useState(() => location.hash.slice(1) || 'Dashboard')

  useEffect(() => {
    const onHash = () => setPage(location.hash.slice(1) || 'Dashboard')
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    if (location.hash.slice(1) !== page) location.hash = page
    window.scrollTo(0, 0)
  }, [page])

  const pages = {
    Dashboard: <Dashboard go={setPage} />,
    Incomes: <IncomesPage />,
    Expenses: <ExpensesPage />,
    Loans: <LoansPage />,
    Savings: <SavingsPage />,
    OneTime: <OneTimePage />,
    Projection: <Projection />,
    Insights: <Insights />,
    Settings: <Settings />,
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <span className="logo">₹</span>
          <span>FinPulse</span>
        </div>
        <nav>
          {NAV.map((n) => (
            <button key={n.id} className={page === n.id ? 'active' : ''} onClick={() => setPage(n.id)}>
              <span className="nav-icon">{n.icon}</span>
              <span>{n.label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <span className={`dot ${mode === 'sheets' ? 'in' : 'save'}`} />
          {mode === 'sheets' ? 'Google Sheets' : 'Browser storage'}
          {(saving || (loading && ready)) && <span className="muted"> · {saving ? 'saving' : 'syncing'}…</span>}
        </div>
      </aside>

      <main className="main">
        {error && (
          <div className="alert">
            {error}
            <button className="icon-btn" onClick={() => setError('')}>✕</button>
          </div>
        )}
        {!ready ? <div className="loading">Loading your data…</div> : pages[page] || pages.Dashboard}
      </main>
    </div>
  )
}
