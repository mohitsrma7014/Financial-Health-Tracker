import { useEffect } from 'react'
import { X, Search } from 'lucide-react'

export function Card({ title, icon: Icon, action, children, className = '' }) {
  return (
    <section className={`card ${className}`}>
      {(title || action) && (
        <header className="card-head">
          {title && <h3>{Icon && <Icon size={16} className="muted" />}{title}</h3>}
          {action}
        </header>
      )}
      {children}
    </section>
  )
}

export function Stat({ label, value, sub, tone, icon: Icon }) {
  return (
    <div className={`stat ${tone ? 't-' + tone : ''}`}>
      <div className="stat-top">
        {Icon && <span className="stat-icon"><Icon size={15} /></span>}
        <span className="stat-label">{label}</span>
      </div>
      <strong className="stat-value" title={typeof value === 'string' ? value : undefined}>{value}</strong>
      {sub && <span className="stat-sub">{sub}</span>}
    </div>
  )
}

export function Progress({ value, tone = 'brand' }) {
  const v = Math.max(0, Math.min(1, value || 0))
  return (
    <div className="progress">
      <div className={`progress-bar ${tone}`} style={{ width: `${v * 100}%` }} />
    </div>
  )
}

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', k)
      document.body.style.overflow = prev
    }
  }, [onClose])
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true">
        <div className="sheet-grip" />
        <header className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}

export function Empty({ text, action, icon: Icon }) {
  return (
    <div className="empty">
      {Icon && <Icon size={28} />}
      <p>{text}</p>
      {action}
    </div>
  )
}

export function Badge({ children, tone = '' }) {
  return <span className={`badge ${tone}`}>{children}</span>
}

export function SearchBox({ value, onChange, placeholder = 'Search…' }) {
  return (
    <div className="search-wrap">
      <Search size={15} />
      <input className="search" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}

export function DateChip({ date }) {
  const today = new Date()
  const isToday = date.toDateString() === today.toDateString()
  return (
    <div className={`date-chip ${isToday ? 'today' : ''}`}>
      <b>{date.getDate()}</b>
      <small>{isToday ? 'today' : date.toLocaleDateString('en-IN', { month: 'short' })}</small>
    </div>
  )
}
