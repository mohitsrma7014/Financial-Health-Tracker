import { useMemo, useRef, useState } from 'react'
import { Sheet, FileSpreadsheet, FileJson, HardDrive, ArrowLeft, Loader2, CheckCircle2, AlertTriangle, Upload } from 'lucide-react'
import { useData } from '../context/DataContext.jsx'
import * as api from '../lib/api.js'
import { readExcel, readJsonBackup, normalize, planImport } from '../lib/importer.js'
import { Modal, Badge, Progress } from './UI.jsx'

const LABEL = {
  Incomes: 'Incomes', Expenses: 'Expenses', Loans: 'Loans & EMIs', Savings: 'Savings', OneTime: 'Irregular / one-time', Goals: 'Goals', Events: 'Events',
  Receivables: 'Lent & splits', Revisions: 'Change history', Payments: 'Paid marks', Deleted: 'Deletion records',
}
const ORDER = ['Incomes', 'Expenses', 'Loans', 'Savings', 'OneTime', 'Goals', 'Events', 'Receivables', 'Revisions', 'Payments', 'Deleted']

export default function ImportWizard({ onClose, welcome }) {
  const { raw: current, reload } = useData()
  const [step, setStep] = useState('source') // source | sheet | preview | importing | done
  const [src, setSrc] = useState(null)
  const [loaded, setLoaded] = useState(null) // { data, report, sourceLabel }
  const [mode, setMode] = useState('merge')
  const [sel, setSel] = useState({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [progress, setProgress] = useState([0, 0])
  const [result, setResult] = useState(null)
  const old = api.getConfig()
  const [sheetCfg, setSheetCfg] = useState({ url: old.url || '', key: old.key || '' })
  const fileRef = useRef()
  const browser = api.browserData()
  const browserCount = api.countRows(browser)
  const currentCount = api.countRows(current)

  const plan = useMemo(() => (loaded ? planImport(current, loaded.data, mode) : null), [loaded, current, mode])

  const accept = (res, sourceLabel) => {
    if (!res.report.total) { setErr(`No FinPulse data found in ${sourceLabel}. Tabs should be named Incomes, Expenses, Loans, Savings…`); return }
    setLoaded({ ...res, sourceLabel })
    setSel(Object.fromEntries(ORDER.map((s) => [s, true])))
    setMode(currentCount ? 'merge' : 'replace')
    setStep('preview')
  }

  const load = async (kind, file) => {
    setErr(''); setBusy(true); setSrc(kind)
    try {
      if (kind === 'excel') accept(await readExcel(file), file.name)
      else if (kind === 'json') accept(await readJsonBackup(file), file.name)
      else if (kind === 'browser') accept(normalize(browser), 'this browser')
      else if (kind === 'sheet') {
        if (!/^https:\/\/script\.google\.com\//.test(sheetCfg.url.trim())) throw new Error('Paste the Apps Script web app URL (starts with https://script.google.com/…/exec).')
        accept(normalize(await api.fetchSheet(sheetCfg.url, sheetCfg.key)), 'your Google Sheet')
      }
    } catch (e) {
      setErr(e.message?.includes('Invalid API key') ? 'The API key does not match the one in your Apps Script.' : e.message || 'Could not read that file.')
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const pick = (kind) => {
    setErr('')
    if (kind === 'sheet') return setStep('sheet')
    if (kind === 'browser') return load('browser')
    fileRef.current.accept = kind === 'excel' ? '.xlsx' : 'application/json,.json'
    fileRef.current.dataset.kind = kind
    fileRef.current.click()
  }

  const run = async () => {
    setStep('importing'); setErr('')
    try {
      const sheets = ORDER.filter((s) => sel[s])
      if (mode === 'replace') {
        const payload = Object.fromEntries(ORDER.map((s) => [s, sel[s] ? loaded.data[s] : []]))
        setProgress([0, api.countRows(payload)])
        await api.replaceAll(payload)
        setProgress([api.countRows(payload), api.countRows(payload)])
        setResult({ added: api.countRows(payload), updated: 0 })
      } else {
        const items = sheets.flatMap((s) => [...plan[s].add, ...plan[s].update].map((row) => ({ sheet: s, row })))
        await api.takeSnapshot('Before import')
        if (api.mode() === 'cloud') await api.cloudUpsertMany(items, (a, b) => setProgress([a, b]))
        else {
          setProgress([0, items.length])
          for (let i = 0; i < items.length; i++) { await api.upsert(items[i].sheet, items[i].row); setProgress([i + 1, items.length]) }
        }
        setResult({ added: sheets.reduce((a, s) => a + plan[s].add.length, 0), updated: sheets.reduce((a, s) => a + plan[s].update.length, 0) })
      }
      if (src === 'browser' && api.mode() === 'cloud') api.archiveBrowserCopy() // so it can't be imported twice by accident
      await reload()
      setStep('done')
    } catch (e) {
      setErr(`Import stopped: ${e.message}. Nothing is lost — you can run it again (already imported items are skipped).`)
      setStep('preview')
    }
  }

  const sources = [
    { k: 'sheet', icon: Sheet, t: 'My Google Sheet', d: old.url ? 'Use the Apps Script link saved in this browser' : 'Paste your Apps Script web app link — no download needed' },
    { k: 'excel', icon: FileSpreadsheet, t: 'Excel file (.xlsx)', d: 'In Google Sheets: File → Download → Microsoft Excel' },
    { k: 'json', icon: FileJson, t: 'FinPulse backup (.json)', d: 'From Settings → Export backup' },
    ...(browserCount ? [{ k: 'browser', icon: HardDrive, t: 'Data saved in this browser', d: `${browserCount} entries found here` }] : []),
  ]
  const totalNew = plan ? ORDER.filter((s) => sel[s]).reduce((a, s) => a + plan[s].add.length + plan[s].update.length, 0) : 0

  return (
    <Modal title={welcome ? 'Welcome! Bring your existing data' : 'Import data'} onClose={step === 'importing' ? () => {} : onClose} wide>
      <input ref={fileRef} type="file" hidden onChange={(e) => e.target.files[0] && load(e.target.dataset.kind, e.target.files[0])} />

      {step === 'source' && (
        <>
          <p className="muted small" style={{ marginTop: 0 }}>
            {welcome ? 'Your account is empty. ' : ''}Choose where your data is now. You'll see a preview before anything is saved.
          </p>
          <div className="chooser">
            {sources.map((s) => (
              <button key={s.k} className="choice" onClick={() => pick(s.k)} disabled={busy}>
                <span className="item-avatar save">{busy && src === s.k ? <Loader2 size={18} className="spin" /> : <s.icon size={18} />}</span>
                <span><b>{s.t}</b><small>{s.d}</small></span>
              </button>
            ))}
          </div>
          {welcome && <p className="small muted" style={{ marginBottom: 0 }}>Starting fresh? Just close this — you can import any time from Settings.</p>}
        </>
      )}

      {step === 'sheet' && (
        <form className="form" onSubmit={(e) => { e.preventDefault(); load('sheet') }}>
          <button type="button" className="link" onClick={() => setStep('source')} style={{ marginBottom: 12 }}><ArrowLeft size={14} />Back</button>
          <div className="form-grid one">
            <label className="field"><span>Apps Script web app URL</span>
              <input value={sheetCfg.url} onChange={(e) => setSheetCfg({ ...sheetCfg, url: e.target.value })} placeholder="https://script.google.com/macros/s/…/exec" autoFocus />
              <small>The same link you used in FinPulse Settings before</small>
            </label>
            <label className="field"><span>API key</span>
              <input type="password" value={sheetCfg.key} onChange={(e) => setSheetCfg({ ...sheetCfg, key: e.target.value })} />
              <small>The API_KEY from your Code.gs</small>
            </label>
          </div>
          <div className="form-actions">
            <button className="btn" disabled={busy}>{busy ? <Loader2 size={15} className="spin" /> : <Sheet size={15} />}Read my sheet</button>
          </div>
        </form>
      )}

      {step === 'preview' && loaded && (
        <>
          <button className="link" onClick={() => { setStep('source'); setLoaded(null) }} style={{ marginBottom: 10 }}><ArrowLeft size={14} />Choose another source</button>
          <div className="preview-box" style={{ marginTop: 0 }}>
            Found <b>{loaded.report.total}</b> entries in {loaded.sourceLabel}.
            {loaded.report.generatedIds > 0 && <> {loaded.report.generatedIds} row(s) had no id — new ids were created.</>}
            {loaded.report.ignored.length > 0 && <> Ignored tab(s): {loaded.report.ignored.join(', ')}.</>}
          </div>
          {currentCount > 0 && (
            <div className="seg" style={{ marginBottom: 12 }}>
              <button className={mode === 'merge' ? 'on' : ''} onClick={() => setMode('merge')}>Merge with my {currentCount} entries</button>
              <button className={mode === 'replace' ? 'on' : ''} onClick={() => setMode('replace')}>Replace everything</button>
            </div>
          )}
          {mode === 'replace' && currentCount > 0 && (
            <p className="note-box"><AlertTriangle size={14} style={{ verticalAlign: -2 }} /> Replace deletes your current {currentCount} entries first. A restore point is saved, so you can undo it from Settings.</p>
          )}
          <div className="table-wrap">
            <table className="diff-table">
              <thead><tr><th /><th>Section</th><th className="num">{mode === 'merge' ? 'New' : 'Rows'}</th>{mode === 'merge' && <><th className="num">Updated</th><th className="num">Already there</th></>}<th>Examples</th></tr></thead>
              <tbody>
                {loaded.report.tabs.map((t) => (
                  <tr key={t.sheet}>
                    <td><input type="checkbox" checked={!!sel[t.sheet]} onChange={(e) => setSel({ ...sel, [t.sheet]: e.target.checked })} /></td>
                    <td><b>{LABEL[t.sheet]}</b></td>
                    <td className="num">{plan[t.sheet].add.length}</td>
                    {mode === 'merge' && <><td className="num">{plan[t.sheet].update.length}</td><td className="num muted">{plan[t.sheet].same}{plan[t.sheet].skippedDeleted ? ` (+${plan[t.sheet].skippedDeleted} deleted)` : ''}</td></>}
                    <td className="small muted">{t.examples.join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {err && <p className="form-error">{err}</p>}
          <div className="form-actions" style={{ marginTop: 14 }}>
            <button className="btn ghost" onClick={onClose}>Cancel</button>
            <button className="btn" onClick={run} disabled={mode === 'merge' ? !totalNew : !ORDER.some((s) => sel[s])}>
              <Upload size={15} />{mode === 'merge' ? (totalNew ? `Import ${totalNew} entries` : 'Nothing new to import') : 'Replace and import'}
            </button>
          </div>
        </>
      )}

      {step === 'importing' && (
        <div style={{ padding: '20px 4px', textAlign: 'center' }}>
          <Loader2 size={28} className="spin" style={{ color: 'var(--brand)' }} />
          <p><b>Importing…</b> please keep this page open.</p>
          <Progress value={progress[1] ? progress[0] / progress[1] : 0.1} />
          <p className="small muted">{progress[0]} / {progress[1] || '…'}</p>
        </div>
      )}

      {step === 'done' && result && (
        <div style={{ padding: '10px 4px', textAlign: 'center' }}>
          <CheckCircle2 size={36} style={{ color: 'var(--green)' }} />
          <h3 style={{ margin: '8px 0' }}>Import complete</h3>
          <p className="muted">
            <Badge tone="green">{result.added} added</Badge>{result.updated ? <Badge tone="blue">{result.updated} updated</Badge> : null}
          </p>
          <p className="small muted">A restore point was saved before importing (Settings → Safety) in case you want to undo it.</p>
          <button className="btn" onClick={onClose}>Done</button>
        </div>
      )}

      {err && step === 'source' && <p className="form-error" style={{ marginTop: 12 }}>{err}</p>}
      {err && step === 'sheet' && <p className="form-error" style={{ marginTop: 12 }}>{err}</p>}
    </Modal>
  )
}
