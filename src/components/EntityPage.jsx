import { Fragment, useMemo, useState } from 'react'
import { useSocial } from '../context/SocialContext.jsx'
import { SHAREABLE } from '../lib/social.js'
import { useData } from '../context/DataContext.jsx'
import { schemas, defaults } from '../lib/schemas.js'
import { inr, fmtDate } from '../lib/format.js'
import { Card, Modal, Empty, SearchBox } from './UI.jsx'
import { Plus, Pencil, Trash2, TrendingUp as ChangeIcon, CircleStop, ChevronDown, Inbox } from 'lucide-react'
import { RevisionForm, History } from './Revisions.jsx'
import { REVISABLE, validateLoan } from '../lib/finance.js'
import { uid } from '../lib/api.js'

function Field({ f, value, onChange, data }) {
  const common = { id: f.key, value: value ?? '', onChange: (e) => onChange(f.key, e.target.value), placeholder: f.placeholder }
  let input
  if (f.type === 'select') {
    input = (
      <select {...common}>
        {!f.required && !f.default && <option value="">{f.emptyLabel || '—'}</option>}
        {(typeof f.options === 'function' ? f.options(data) : f.options).map((o) =>
          typeof o === 'string' ? <option key={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    )
  } else if (f.type === 'textarea') input = <textarea rows={2} {...common} />
  else input = <input type={f.type} step={f.type === 'number' ? 'any' : undefined} {...common} />
  return (
    <label className={`field ${f.type === 'textarea' ? 'full' : ''}`} htmlFor={f.key}>
      <span>{f.label}{f.required && <em> *</em>}</span>
      {input}
      {f.help && <small>{f.help}</small>}
    </label>
  )
}

// Mark an ongoing item as ended from a date; earlier months are untouched
function StopForm({ sheet, item, onDone }) {
  const { save } = useData()
  const d = new Date()
  const [date, setDate] = useState(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)
  const what = sheet === 'Incomes' ? 'income' : sheet === 'Savings' ? 'contribution' : 'expense'
  return (
    <Modal title={`Stop · ${item.name}`} onClose={onDone}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          save(sheet, { ...item, ongoing: 'Ends on a date', endDate: date })
          onDone()
        }}
      >
        <p className="muted small" style={{ marginTop: 0 }}>
          The last month this {what} counts is the month of this date. Earlier months stay as they were. To undo it, edit the item and set it back to Ongoing.
        </p>
        <label className="field">
          <span>Last date</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <div className="form-actions" style={{ marginTop: 16 }}>
          <button type="button" className="btn ghost" onClick={onDone}>Cancel</button>
          <button type="submit" className="btn">Stop it</button>
        </div>
      </form>
    </Modal>
  )
}

export function EntityForm({ sheet, initial, onDone, onRecord, preview }) {
  const { save, data } = useData()
  const { households } = useSocial()
  const schema = schemas[sheet]
  const canShare = households.length > 0 && SHAREABLE.includes(sheet)
  const [submitting, setSubmitting] = useState(false)
  const [row, setRow] = useState(() => {
    // new rows get their id now, so even a double submit saves the same record (never a duplicate)
    const r = initial?.id ? { ...initial } : { ...defaults(sheet), ...(initial || {}), id: uid() }
    if (schema.some((f) => f.key === 'ongoing') && !r.ongoing) r.ongoing = r.endDate ? 'Ends on a date' : 'Ongoing – no end date'
    return r
  })
  const [err, setErr] = useState('')
  const set = (k, v) => setRow((r) => ({ ...r, [k]: v }))

  // Hide growth fields when there's no change
  const visible = schema.filter(
    (f) => !((f.key === 'changeValue' || f.key === 'changeEvery') && (!row.changeType || row.changeType === 'None')) && (!f.showIf || f.showIf(row))
  )

  const submit = (e) => {
    e.preventDefault()
    if (submitting) return
    const missing = schema.filter((f) => f.required && (row[f.key] === undefined || row[f.key] === ''))
    if (missing.length) return setErr(`Please fill: ${missing.map((m) => m.label).join(', ')}`)
    if (sheet === 'Loans') {
      const le = validateLoan(row)
      if (le) return setErr(le)
    }
    const clean = {}
    schema.forEach((f) => {
      const v = row[f.key]
      clean[f.key] = f.type === 'number' && v !== '' && v !== undefined ? Number(v) : v ?? ''
    })
    if (clean.ongoing && clean.ongoing.startsWith('Ongoing')) clean.endDate = ''
    if (sheet === 'OneTime' && clean.fundSource !== 'Borrowed from someone') Object.assign(clean, { borrowedFrom: '', repayBy: '', repaid: '' })
    setSubmitting(true)
    // shown instantly (optimistic); the sheet save continues in the background
    save(sheet, { ...row, ...clean })
    onDone()
  }

  return (
    <form onSubmit={submit} className="form">
      {initial?.id && onRecord && (
        <div className="note-box">
          Editing here rewrites <b>all past months</b>. Did the amount change from a date (hike, price rise, SIP step-up)?{' '}
          <button type="button" className="link" onClick={onRecord}>Record a change instead →</button>
        </div>
      )}
      <div className="form-grid">
        {visible.map((f) => <Field key={f.key} f={f} value={row[f.key]} onChange={set} data={data} />)}
        {canShare && (
          <label className="field">
            <span>Share with household</span>
            <select value={households.some((h) => h.id === row.shareHousehold) ? row.shareHousehold : ''} onChange={(e) => set('shareHousehold', e.target.value)}>
              <option value="">🔒 Private — only me</option>
              {households.map((h) => <option key={h.id} value={h.id}>🏠 {h.name}</option>)}
            </select>
            <small>Members can see this entry, but can't change it</small>
          </label>
        )}
      </div>
      {preview && preview(row)}
      {err && <p className="form-error">{err}</p>}
      <div className="form-actions">
        <button type="button" className="btn ghost" onClick={onDone}>Cancel</button>
        <button type="submit" className="btn" disabled={submitting}>{submitting ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  )
}

/**
 * Generic list + CRUD page.
 * extraColumns: [{ label, render(row) }] computed columns
 * top: element rendered above the table (summary cards)
 * detail: (row) => element shown when a row is expanded
 */
export default function EntityPage({ sheet, title, subtitle, addLabel, extraColumns = [], top, detail, sortBy, preview, card, filterFn }) {
  const { data, remove } = useData()
  const [editing, setEditing] = useState(null)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(null)
  const [revising, setRevising] = useState(null)
  const [stopping, setStopping] = useState(null)
  const canStop = ['Incomes', 'Expenses', 'Savings'].includes(sheet)
  const revisable = REVISABLE.includes(sheet)
  const detailFn = detail || (revisable ? (r) => <History sheet={sheet} item={r} onRecord={() => setRevising(r)} /> : null)
  const cols = schemas[sheet].filter((f) => f.table)

  const rows = useMemo(() => {
    let r = data[sheet]
    if (filterFn) r = r.filter(filterFn)
    if (q) r = r.filter((x) => JSON.stringify(x).toLowerCase().includes(q.toLowerCase()))
    return sortBy ? [...r].sort(sortBy) : r
  }, [data, sheet, q, sortBy, filterFn])

  const show = (f, v) => {
    if (f.table === 'money') return v === '' || v == null ? '—' : inr(v)
    if (f.key === 'endDate' && !v) return <span className="badge green" style={{ marginLeft: 0 }}>Ongoing</span>
    if (f.table === 'date') return v ? fmtDate(v) : '—'
    return v || '—'
  }

  const actions = (r, compact) => (
    <>
      {revisable && (
        <button className="icon-btn change-btn" title="Record a change from a date (hike, price change…)" onClick={() => setRevising(r)}>
          <ChangeIcon size={14} />{compact ? 'Change' : 'Change'}{r._revs?.length ? <sup>{r._revs.length}</sup> : null}
        </button>
      )}
      {canStop && !r.endDate && (
        <button className="icon-btn stop-btn" title="Stop it from a date (it ended / you cancelled it)" onClick={() => setStopping(r)}>
          <CircleStop size={14} />Stop
        </button>
      )}
      <button className="icon-btn" title="Edit" onClick={() => setEditing(r)}><Pencil size={14} />{compact && 'Edit'}</button>
      <button className="icon-btn danger" title="Delete" onClick={() => confirm(`Delete "${r.name}"?`) && remove(sheet, r.id)}><Trash2 size={14} />{compact && 'Delete'}</button>
    </>
  )

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{title}</h1>
          {subtitle && <p className="muted">{subtitle}</p>}
        </div>
        <button className="btn" onClick={() => setEditing({})}><Plus size={16} />{addLabel || 'Add'}</button>
      </div>

      {top}

      <Card
        title={`${data[sheet].length} entr${data[sheet].length === 1 ? 'y' : 'ies'}`}
        action={data[sheet].length > 3 && <SearchBox value={q} onChange={setQ} />}
      >
        {rows.length === 0 ? (
          <Empty icon={Inbox} text={q ? 'No matches.' : 'Nothing added yet.'} action={!q && <button className="btn" onClick={() => setEditing({})}><Plus size={16} />{addLabel || 'Add'}</button>} />
        ) : (
          <>
            {/* Desktop: table */}
            <div className="table-wrap only-desktop">
              <table>
                <thead>
                  <tr>
                    {cols.map((c) => <th key={c.key} className={c.table === 'money' ? 'num' : ''}>{revisable && c.key === 'amount' ? 'Start amount' : c.label.replace(' (₹)', '')}</th>)}
                    {extraColumns.map((c) => <th key={c.label}>{c.label}</th>)}
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <Fragment key={r.id}>
                      <tr className={`${detailFn ? 'clickable' : ''} ${open === r.id ? 'open' : ''}`} title={detailFn ? 'Click to see details & history' : undefined} onClick={() => detailFn && setOpen(open === r.id ? null : r.id)}>
                        {cols.map((c, i) => <td key={c.key} className={c.table === 'money' ? 'num' : i === 0 ? 'name-cell' : ''}>{show(c, r[c.key])}</td>)}
                        {extraColumns.map((c) => <td key={c.label}>{c.render(r)}</td>)}
                        <td className="row-actions" onClick={(e) => e.stopPropagation()}>{actions(r, false)}</td>
                      </tr>
                      {detailFn && open === r.id && (
                        <tr className="detail-row">
                          <td colSpan={cols.length + extraColumns.length + 1}>{detailFn(r)}</td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile: tappable cards */}
            <div className="item-list only-mobile">
              {rows.map((r) => {
                const c = card ? card(r) : { title: r.name, subtitle: r.category }
                const isOpen = open === r.id
                return (
                  <div key={r.id} className="item">
                    <div className="item-main" onClick={() => setOpen(isOpen ? null : r.id)}>
                      <span className={`item-avatar ${c.tone || ''}`}>{c.icon ? <c.icon size={18} /> : (r.name || '?').slice(0, 1).toUpperCase()}</span>
                      <div className="grow">
                        <div className="item-title">{c.title}</div>
                        {c.subtitle && <div className="item-sub">{c.subtitle}</div>}
                      </div>
                      <div className="item-right">
                        {c.amount != null && <div className={`item-amount ${c.amountTone || ''}`}>{c.amount}</div>}
                        {c.note && <div className="item-note">{c.note}</div>}
                      </div>
                      <ChevronDown size={16} className="muted" style={{ transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
                    </div>
                    {c.chips?.length > 0 && <div className="item-chips">{c.chips.map((ch, i) => <span key={i}>{ch}</span>)}</div>}
                    {isOpen && (
                      <div className="item-expand">
                        {c.details && <div className="kv" style={{ marginBottom: 12 }}>{c.details.map(([k, v]) => <div key={k}><span>{k}</span>{v}</div>)}</div>}
                        {detailFn && detailFn(r)}
                        <div className="item-actions">{actions(r, true)}</div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </>
        )}
      </Card>

      {editing && (
        <Modal title={editing.id ? `Edit ${editing.name}` : addLabel || 'Add'} onClose={() => setEditing(null)} wide>
          <EntityForm
            sheet={sheet}
            initial={editing.id ? editing : null}
            preview={preview}
            onDone={() => setEditing(null)}
            onRecord={revisable ? () => { setRevising(editing); setEditing(null) } : null}
          />
        </Modal>
      )}

      {stopping && <StopForm sheet={sheet} item={stopping} onDone={() => setStopping(null)} />}

      {revising && (
        <Modal title={`Record change · ${revising.name}`} onClose={() => setRevising(null)} wide>
          <RevisionForm sheet={sheet} item={revising} onDone={() => { setOpen(revising.id); setRevising(null) }} />
        </Modal>
      )}
    </div>
  )
}
