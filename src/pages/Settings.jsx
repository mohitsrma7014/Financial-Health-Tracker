import { useRef, useState } from 'react'
import { useData } from '../context/DataContext.jsx'
import { getConfig, setConfig, ping, getAll, countRows, browserData, uploadBrowserToSheet, downloadSheetToBrowser } from '../lib/api.js'
import { sampleData } from '../lib/sample.js'
import { Card, Badge } from '../components/UI.jsx'

export default function Settings() {
  const { raw: data, mode, reload, replaceAll } = useData()
  const [cfg, setCfg] = useState(getConfig())
  const [msg, setMsg] = useState('')
  const fileRef = useRef()

  const connect = async () => {
    setConfig(cfg)
    if (!cfg.url) {
      setMsg('Switched to local (browser) storage.')
      return reload()
    }
    setMsg('Testing connection…')
    try {
      const r = await ping()
      setMsg(`✅ Connected to "${r.sheet}".`)
      // Sheet empty but this browser has data from before? Offer to upload it.
      const local = countRows(browserData())
      const remote = countRows(await getAll())
      if (local && !remote && confirm(`Your Google Sheet is empty, but this browser has ${local} saved entries (incomes, expenses, loans…).\n\nUpload them to the Google Sheet now?`)) {
        setMsg('Uploading your data to Google Sheets…')
        const u = await uploadBrowserToSheet()
        setMsg(`✅ Connected to "${r.sheet}" and uploaded ${u.uploaded} entries.`)
      }
      reload()
    } catch (e) {
      setMsg(`❌ ${e.message}. Check the URL, the key, and that the script is deployed with access "Anyone".`)
    }
  }

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `finpulse-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
  }

  const importJson = async (e) => {
    const f = e.target.files[0]
    if (!f) return
    try {
      const d = JSON.parse(await f.text())
      if (confirm('This replaces ALL current data with the backup. Continue?')) {
        await replaceAll(d)
        setMsg('Backup restored.')
      }
    } catch {
      setMsg('Invalid backup file.')
    }
    e.target.value = ''
  }

  const loadSample = async () => {
    if (confirm('Replace all current data with sample data?')) {
      await replaceAll(sampleData)
      setMsg('Sample data loaded.')
    }
  }

  const [busy, setBusy] = useState(false)
  const localCount = countRows(browserData())

  const upload = async () => {
    if (!confirm(`Upload ${localCount} entries saved in this browser into the Google Sheet?\n\nEntries already in the sheet are kept; matching entries are updated with the newer version.`)) return
    setBusy(true)
    setMsg('Uploading…')
    try {
      const u = await uploadBrowserToSheet()
      setMsg(`✅ Uploaded. The sheet now has ${u.total} entries.`)
      reload()
    } catch (e) {
      setMsg(`❌ Upload failed: ${e.message}`)
    } finally {
      setBusy(false)
    }
  }

  const download = async () => {
    setBusy(true)
    try {
      const n = await downloadSheetToBrowser()
      setMsg(`✅ Saved a copy of ${n} sheet entries in this browser.`)
    } catch (e) {
      setMsg(`❌ ${e.message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p className="muted">
            Storage: {mode === 'sheets' ? <Badge tone="green">Google Sheets</Badge> : <Badge tone="amber">This browser only</Badge>}
          </p>
        </div>
      </div>

      <div className="grid-2">
        <Card title="Google Sheets connection">
          <div className="form-grid one">
            <label className="field">
              <span>Apps Script web app URL</span>
              <input value={cfg.url} onChange={(e) => setCfg({ ...cfg, url: e.target.value })} placeholder="https://script.google.com/macros/s/…/exec" />
            </label>
            <label className="field">
              <span>API key (same as API_KEY in Code.gs)</span>
              <input type="password" value={cfg.key} onChange={(e) => setCfg({ ...cfg, key: e.target.value })} />
            </label>
          </div>
          <div className="row gap">
            <button className="btn" onClick={connect}>Save & connect</button>
            <button className="btn ghost" onClick={() => { setCfg({ url: '', key: '' }); setConfig({ url: '', key: '' }); reload(); setMsg('Disconnected — using browser storage.') }}>Disconnect</button>
          </div>
          {msg && <p className="small" style={{ marginTop: 12 }}>{msg}</p>}
        </Card>

        <Card title="How to set up Google Sheets (5 min)">
          <ol className="steps">
            <li>Create a new Google Sheet (e.g. "My Finance").</li>
            <li>Open <b>Extensions → Apps Script</b>, delete the sample code and paste the contents of <code>apps-script/Code.gs</code>.</li>
            <li>Change <code>API_KEY</code> at the top to your own secret text and save.</li>
            <li><b>Deploy → New deployment → Web app</b>. Execute as: <b>Me</b>. Who has access: <b>Anyone</b>. Authorise when asked.</li>
            <li>Copy the <b>Web app URL</b> (ends in <code>/exec</code>), paste it here with your key, and click Save & connect.</li>
            <li>Tabs and columns are created automatically. After editing Code.gs later, use <b>Deploy → Manage deployments → Edit → New version</b>.</li>
            <li>Already set up before "change history" was added? Add <code>'Revisions'</code> to the <code>ALLOWED</code> list in Code.gs and deploy a new version.</li>
          </ol>
        </Card>
      </div>

      {mode === 'sheets' && (
        <Card title="Sync browser ⇄ Google Sheet">
          <p className="small muted" style={{ marginTop: 0 }}>
            Data entered <b>before connecting</b> stays saved in this browser ({localCount} entries found here).
            Upload it once to move it into your Google Sheet. Nothing is deleted from the sheet.
          </p>
          <div className="row gap wrap">
            <button className="btn" disabled={busy || !localCount} onClick={upload}>⬆ Upload browser data to Google Sheet</button>
            <button className="btn ghost" disabled={busy} onClick={download}>⬇ Save a copy of sheet data in this browser</button>
          </div>
        </Card>
      )}

      <Card title="Data tools">
        <div className="row gap wrap">
          <button className="btn ghost" onClick={exportJson}>⬇ Export backup (JSON)</button>
          <button className="btn ghost" onClick={() => fileRef.current.click()}>⬆ Restore backup</button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={importJson} />
          <button className="btn ghost" onClick={loadSample}>Load sample data</button>
          <button className="btn ghost" onClick={reload}>↻ Reload</button>
        </div>
        <p className="small muted" style={{ marginTop: 12 }}>
          Moving to another computer or browser? Export a backup here and restore it there, or just connect the same Google Sheet.
        </p>
      </Card>
    </div>
  )
}
