import { Fragment, useMemo, useState } from 'react'
import { useData } from '../context/DataContext.jsx'
import { schemas, defaults } from '../lib/schemas.js'
import { inr, fmtDate } from '../lib/format.js'
import { Card, Modal, Empty } from './UI.jsx'
import { RevisionForm, History } from './Revisions.jsx'
import { REVISABLE, validateLoan } from '../lib/finance.js'

function Field({ f, value, onChange }) {
  const common = { id: f.key, value: value ?? '', onChange: (e) => onChange(f.key, e.target.value), placeholder: f.placeholder }
  let input
  if (f.type === 'select') {
    input = (
      <select {...common}>
        {!f.required && !f.default && <option value="">—</option>}
        {f.options.map((o) => <option key={o}>{o}</option>)}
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
        onSubmit={async (e) => {
          e.preventDefault()
          await save(sheet, { ...item, ongoing: 'Ends on a date', endDate: date })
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
  const { save } = useData()
  const schema = schemas[sheet]
  const [row, setRow] = useState(() => {
    const r = initial ? { ...initial } : defaults(sheet)
    if (schema.some((f) => f.key === 'ongoing') && !r.ongoing) r.ongoing = r.endDate ? 'Ends on a date' : 'Ongoing – no end date'
    return r
  })
  const [err, setErr] = useState('')
  const set = (k, v) => setRow((r) => ({ ...r, [k]: v }))

  // Hide growth fields when there's no change
  const visible = schema.filter(
    (f) => !((f.key === 'changeValue' || f.key === 'changeEvery') && (!row.changeType || row.changeType === 'None')) && (!f.showIf || f.showIf(row))
  )

  const submit = async (e) => {
    e.preventDefault()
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
    await save(sheet, { ...row, ...clean })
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
        {visible.map((f) => <Field key={f.key} f={f} value={row[f.key]} onChange={set} />)}
      </div>
      {preview && preview(row)}
      {err && <p className="form-error">{err}</p>}
      <div className="form-actions">
        <button type="button" className="btn ghost" onClick={onDone}>Cancel</button>
        <button type="submit" className="btn">Save</button>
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
export default function EntityPage({ sheet, title, subtitle, addLabel, extraColumns = [], top, detail, sortBy, preview }) {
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
    if (q) r = r.filter((x) => JSON.stringify(x).toLowerCase().includes(q.toLowerCase()))
    return sortBy ? [...r].sort(sortBy) : r
  }, [data, sheet, q, sortBy])

  const show = (f, v) => {
    if (f.table === 'money') return v === '' || v == null ? '—' : inr(v)
    if (f.key === 'endDate' && !v) return <span className="badge green" style={{ marginLeft: 0 }}>Ongoing</span>
    if (f.table === 'date') return v ? fmtDate(v) : '—'
    return v || '—'
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{title}</h1>
          {subtitle && <p className="muted">{subtitle}</p>}
        </div>
        <button className="btn" onClick={() => setEditing({})}>+ {addLabel || 'Add'}</button>
      </div>

      {top}

      <Card
        title={`${data[sheet].length} entr${data[sheet].length === 1 ? 'y' : 'ies'}`}
        action={<input className="search" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />}
      >
        {rows.length === 0 ? (
          <Empty text={q ? 'No matches.' : 'Nothing added yet.'} action={!q && <button className="btn" onClick={() => setEditing({})}>+ {addLabel || 'Add'}</button>} />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {cols.map((c) => <th key={c.key}>{revisable && c.key === 'amount' ? 'Start amount' : c.label.replace(' (₹)', '')}</th>)}
                  {extraColumns.map((c) => <th key={c.label}>{c.label}</th>)}
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <Fragment key={r.id}>
                    <tr className={detailFn ? 'clickable' : ''} title={detailFn ? 'Click to see details & history' : undefined} onClick={() => detailFn && setOpen(open === r.id ? null : r.id)}>
                      {cols.map((c) => <td key={c.key} className={c.table === 'money' ? 'num' : ''}>{show(c, r[c.key])}</td>)}
                      {extraColumns.map((c) => <td key={c.label}>{c.render(r)}</td>)}
                      <td className="row-actions" onClick={(e) => e.stopPropagation()}>
                        {revisable && (
                          <button className="icon-btn change-btn" title="Record a change from a date (hike, price change…)" onClick={() => setRevising(r)}>
                            ⇡ Change{r._revs?.length ? <sup>{r._revs.length}</sup> : null}
                          </button>
                        )}
                        {canStop && !r.endDate && (
                          <button className="icon-btn stop-btn" title="Stop it from a date (it ended / you cancelled it)" onClick={() => setStopping(r)}>⏹ Stop</button>
                        )}
                        <button className="icon-btn" title="Edit" onClick={() => setEditing(r)}>✎</button>
                        <button className="icon-btn danger" title="Delete" onClick={() => confirm(`Delete "${r.name}"?`) && remove(sheet, r.id)}>🗑</button>
                      </td>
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
