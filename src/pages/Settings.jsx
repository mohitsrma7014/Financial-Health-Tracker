import { useRef, useState } from 'react'
import {
  Cloud, BookOpen, BellRing, ShieldCheck, Database, Upload, Download, RotateCcw, FileJson, FlaskConical, RefreshCw, Archive, Trash2, Unplug, UserRound, LogOut, Import, Smartphone, KeyRound, Download as DownloadIcon, UserX, CheckCircle2, Share,
} from 'lucide-react'
import { useData } from '../context/DataContext.jsx'
import { usePrefs } from '../lib/prefs.jsx'
import * as api from '../lib/api.js'
import { sampleData } from '../lib/sample.js'
import { fmtDate } from '../lib/format.js'
import { Card, Badge, Modal } from '../components/UI.jsx'
import ImportWizard from '../components/ImportWizard.jsx'
import { useAuth } from '../context/AuthGate.jsx'
import PasswordForm, { hasPassword } from '../components/PasswordForm.jsx'
import { canPrompt, promptInstall, isInstalled, isIOS, onInstallChange } from '../lib/pwa.js'
import { pushConfigured, pushSupported, currentSubscription, enablePush, disablePush, sendTestPush, myDevices } from '../lib/push.js'
import { useEffect } from 'react'

const LABEL = { Incomes: 'Incomes', Expenses: 'Expenses', Loans: 'Loans', Savings: 'Savings', OneTime: 'One-time', Goals: 'Goals', Events: 'Events', Receivables: 'Lent & splits', Revisions: 'Change history', Payments: 'Paid marks' }
const when = (iso) => new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })

// Ask the user to type a word before a destructive action
const typed = (msg, word = 'REPLACE') => (prompt(`${msg}\n\nType ${word} to continue:`) || '').trim().toUpperCase() === word

function Switch({ on, onChange }) {
  return <button type="button" className={`switch ${on ? 'on' : ''}`} onClick={() => onChange(!on)} aria-pressed={on} />
}

/** Review exactly what an upload would add/update before writing anything */
function UploadReview({ plan, onClose, onDone }) {
  const sheets = api.USER_SHEETS.filter((s) => plan[s].add.length || plan[s].update.length)
  const [sel, setSel] = useState(() => Object.fromEntries(sheets.map((s) => [s, true])))
  const [busy, setBusy] = useState(false)
  const skipped = api.USER_SHEETS.reduce((a, s) => a + plan[s].skippedDeleted, 0)
  const go = async () => {
    setBusy(true)
    try {
      const total = await api.applyUpload(plan, sheets.filter((s) => sel[s]))
      onDone(`✅ Uploaded. The sheet now has ${total} entries. The browser copy was put aside so it can't merge again.`)
    } catch (e) {
      onDone(`❌ Upload failed: ${e.message}`)
    }
  }
  return (
    <Modal title="Review upload to Google Sheet" onClose={onClose} wide>
      {sheets.length === 0 ? (
        <p>Nothing new to upload. Everything in this browser is already in the sheet{skipped ? ` (${skipped} item(s) you deleted earlier were skipped)` : ''}.</p>
      ) : (
        <>
          <p className="small muted" style={{ marginTop: 0 }}>
            Only <b>new</b> items and items <b>edited more recently</b> in this browser are uploaded. Nothing in the sheet is deleted, and a restore point is saved first.
          </p>
          <div className="table-wrap">
            <table className="diff-table">
              <thead><tr><th /><th>Type</th><th className="num">New</th><th className="num">Newer</th><th>Examples</th></tr></thead>
              <tbody>
                {sheets.map((s) => (
                  <tr key={s}>
                    <td><input type="checkbox" checked={sel[s]} onChange={(e) => setSel({ ...sel, [s]: e.target.checked })} /></td>
                    <td><b>{LABEL[s]}</b></td>
                    <td className="num">{plan[s].add.length}</td>
                    <td className="num">{plan[s].update.length}</td>
                    <td className="small muted">{[...plan[s].add, ...plan[s].update].map((r) => r.name || r.effectiveDate || r.dueDate).filter(Boolean).slice(0, 4).join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {skipped > 0 && <p className="note-box" style={{ marginTop: 12 }}>{skipped} item(s) were deleted earlier and will <b>not</b> come back.</p>}
          <div className="form-actions" style={{ marginTop: 14 }}>
            <button className="btn ghost" onClick={onClose}>Cancel</button>
            <button className="btn" disabled={busy || !sheets.some((s) => sel[s])} onClick={go}><Upload size={15} />Upload selected</button>
          </div>
        </>
      )}
    </Modal>
  )
}

export default function Settings() {
  const { raw: data, mode, reload, replaceAll } = useData()
  const { prefs, update, synced } = usePrefs()
  const [, rerender] = useState(0)
  const [pwOpen, setPwOpen] = useState(false)
  const [pushOn, setPushOn] = useState(false)
  const [pushBusy, setPushBusy] = useState(false)
  const [devices, setDevices] = useState([])
  const loadPush = async () => {
    if (!pushConfigured) return
    setPushOn(!!(await currentSubscription().catch(() => null)))
    setDevices(await myDevices())
  }
  useEffect(() => { loadPush() }, [])
  const togglePush = async (on) => {
    setPushBusy(true)
    try {
      if (on) { await enablePush(); setMsg('✅ Reminders are on for this device. Tap "Send test" to check.') }
      else { await disablePush(); setMsg('Reminders turned off on this device.') }
    } catch (e) { setMsg(`❌ ${e.message}`) } finally { setPushBusy(false); loadPush() }
  }
  const testPush = async () => {
    setPushBusy(true)
    try { const r = await sendTestPush(); setMsg(`✅ Test sent to ${r.sent} device(s) — it should pop up in a few seconds.`) } catch (e) { setMsg(`❌ ${e.message}`) } finally { setPushBusy(false); loadPush() }
  }
  useEffect(() => onInstallChange(() => rerender((x) => x + 1)), [])
  const [cfg, setCfg] = useState(api.getConfig())
  const [msg, setMsg] = useState('')
  const [plan, setPlan] = useState(null)
  const [busy, setBusy] = useState(false)
  const [, force] = useState(0)
  const [importing, setImporting] = useState(false)
  const { user, signOut } = useAuth()
  const cloud = mode === 'cloud'
  const fileRef = useRef()
  const localCount = api.countRows(api.browserData())
  const archive = api.browserArchive()
  const snaps = api.listSnapshots()
  const notifSupported = typeof Notification !== 'undefined'

  const review = async () => {
    setBusy(true)
    try { setPlan(await api.planUpload()) } catch (e) { setMsg(`❌ ${e.message}`) } finally { setBusy(false) }
  }

  const connect = async () => {
    api.setConfig(cfg)
    if (!cfg.url) { setMsg('Switched to browser storage.'); return reload() }
    setMsg('Testing connection…')
    try {
      const r = await api.ping()
      setMsg(`✅ Connected to "${r.sheet}".${r.version >= 2 ? '' : ' ⚠️ Your Apps Script is an older version — update Code.gs and deploy a new version to use dues & safety features.'}`)
      await reload()
      if (api.countRows(api.browserData())) await review() // show what would be uploaded; nothing is written without your OK
    } catch (e) {
      setMsg(`❌ ${e.message}. Check the URL, the key, and that the script is deployed with access "Anyone".`)
    }
  }

  const disconnect = async () => {
    const keep = mode === 'sheets' && confirm('Disconnect from Google Sheets?\n\nOK = also keep an offline copy of the sheet data in this browser.\nCancel = disconnect without a copy.')
    if (keep) { try { await api.copySheetToBrowser() } catch { /* ignore */ } }
    setCfg({ url: '', key: '' })
    api.setConfig({ url: '', key: '' })
    await reload()
    setMsg(keep ? 'Disconnected. An offline copy is in this browser — changes you make now stay here until you reconnect and review the upload.' : 'Disconnected — using browser storage.')
  }

  const exportJson = (d, name) => {
    const blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${name}-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
  }

  const importJson = async (e) => {
    const f = e.target.files[0]
    e.target.value = ''
    if (!f) return
    try {
      const d = JSON.parse(await f.text())
      if (typed(`Restore "${f.name}"? This REPLACES all current data${mode === 'sheets' ? ' in your Google Sheet' : ''}. A restore point is saved first.`)) {
        await replaceAll(d)
        setMsg('✅ Backup restored. (Undo it from Restore points below.)')
      }
    } catch {
      setMsg('❌ Invalid backup file.')
    }
  }

  const loadSample = async () => {
    if (mode !== 'local' && !typed(`Load SAMPLE data into your real ${cloud ? 'account' : 'Google Sheet'}? This replaces everything there.`)) return
    if (mode === 'local' && !confirm('Replace all current data in this browser with sample data? A restore point is saved first.')) return
    await replaceAll(sampleData)
    setMsg('Sample data loaded. Undo it from Restore points below.')
  }

  const restore = async (i) => {
    if (!typed(`Go back to the restore point from ${when(snaps[i].at)} (${snaps[i].count} entries)? Current data is saved as a new restore point first.`, 'RESTORE')) return
    setBusy(true)
    try { await api.restoreSnapshot(i); await reload(); setMsg('✅ Restored.') } catch (e) { setMsg(`❌ ${e.message}`) } finally { setBusy(false); force((x) => x + 1) }
  }

  const enableNotify = async (on) => {
    if (!on) return update({ notify: false })
    if (!notifSupported) return setMsg('This browser does not support notifications.')
    const p = await Notification.requestPermission()
    if (p === 'granted') {
      update({ notify: true })
      try { new Notification('FinPulse reminders are on', { body: `You'll be alerted about EMIs and bills due within 3 days while FinPulse is open.` }) } catch { /* ignore */ }
    } else setMsg('Notifications were blocked. Allow them in the browser\'s site settings (🔒 icon in the address bar).')
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p className="muted">Storage: {cloud ? <Badge tone="green">Cloud account · {user?.email}</Badge> : mode === 'sheets' ? <Badge tone="green">Google Sheets</Badge> : <Badge tone="amber">This browser only</Badge>}</p>
        </div>
      </div>
      {msg && <div className="preview-box" style={{ margin: 0 }}>{msg}</div>}

      <div className="grid-2">
        {cloud ? (
        <Card title="Account" icon={UserRound}>
          <div className="toggle-row">
            <div><b>{user?.email}</b><span className="small muted">Signed in · your data is private to this account and syncs on every device</span></div>
            <button className="btn ghost small-btn" onClick={() => confirm('Sign out on this device?') && signOut()}><LogOut size={14} />Sign out</button>
          </div>
          <div className="toggle-row" style={pwOpen ? { flexWrap: 'wrap' } : undefined}>
            <div>
              <b>Password</b>
              <span className="small muted">{hasPassword(user) ? 'Set · sign in with email + password, no email link needed' : 'Not set · set one to sign in without waiting for an email'}</span>
            </div>
            {!pwOpen && <button className="btn ghost small-btn" onClick={() => setPwOpen(true)}><KeyRound size={14} />{hasPassword(user) ? 'Change' : 'Set password'}</button>}
            {pwOpen && <div style={{ flexBasis: '100%' }}><PasswordForm user={user} onCancel={() => setPwOpen(false)} onDone={() => { setPwOpen(false); setMsg('✅ Password saved. Next time, sign in with your email and this password.') }} /></div>}
          </div>
          <div className="toggle-row">
            <div><b>Import existing data</b><span className="small muted">From your Google Sheet, an Excel file, a backup or this browser — with a preview first</span></div>
            <button className="btn small-btn" onClick={() => setImporting(true)}><Import size={14} />Import</button>
          </div>
          <div className="toggle-row">
            <div><b>Delete my account</b><span className="small muted">Removes your login and everything in it, permanently</span></div>
            <button className="btn ghost small-btn danger-btn" onClick={async () => {
              if (!typed(`Permanently delete the account ${user?.email} and ALL its data? Export a backup first if you might need it.`, 'DELETE')) return
              try { await api.deleteMyAccount(); localStorage.removeItem(`finpulse_import_offered_${user?.id}`); await signOut() } catch (e) { setMsg(`❌ ${e.message}`) }
            }}><UserX size={14} />Delete account</button>
          </div>
          <div className="toggle-row">
            <div><b>Delete all my data</b><span className="small muted">Permanently removes every entry in this account. Export a backup first.</span></div>
            <button className="btn ghost small-btn danger-btn" onClick={async () => {
              if (!typed('This permanently deletes ALL your FinPulse data from the cloud. It cannot be undone.', 'DELETE')) return
              try { const n = await api.deleteMyData(); await reload(); setMsg(`Deleted ${n} entries from your account.`) } catch (e) { setMsg(`❌ ${e.message}`) }
            }}><Trash2 size={14} />Delete</button>
          </div>
        </Card>
        ) : (
        <Card title="Google Sheets connection" icon={Cloud}>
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
          <div className="row gap wrap">
            <button className="btn" onClick={connect}><Cloud size={15} />Save & connect</button>
            {mode === 'sheets' && <button className="btn ghost" onClick={disconnect}><Unplug size={15} />Disconnect</button>}
          </div>
        </Card>
        )}

        <Card title="Reminders" icon={BellRing} action={synced && <Badge tone="green">Saved to your account</Badge>}>
          <div className="toggle-row">
            <div><b>Remind me this many days ahead</b><span className="small muted">Dues show as alerts until ticked as paid</span></div>
            <input type="number" min="1" max="90" value={prefs.dueDays} onChange={(e) => update({ dueDays: Math.max(1, Math.min(90, Number(e.target.value) || 20)) })} style={{ width: 80, paddingLeft: 12 }} className="search" />
          </div>
          <div className="toggle-row">
            <div><b>Include bills</b><span className="small muted">Expenses with a due day + planned one-time spends (EMIs are always included)</span></div>
            <Switch on={prefs.dueBills} onChange={(v) => update({ dueBills: v })} />
          </div>
          {cloud && (
            <div className="toggle-row">
              <div>
                <b>Reminders when FinPulse is closed</b>
                <span className="small muted">
                  {!pushConfigured ? 'Not set up yet — finish the Phase 3 steps (notification keys + function).'
                    : !pushSupported() ? (isIOS() && !isInstalled() ? 'On iPhone/iPad: first install FinPulse (Share → Add to Home Screen), then open it from the home screen.' : 'This browser can’t receive push notifications.')
                    : `A morning alert (9 AM) on this device when EMIs, bills or money to collect are due${devices.length ? ` · ${devices.length} device${devices.length > 1 ? 's' : ''} on: ${devices.map((d) => d.device).join(', ')}` : ''}`}
                </span>
              </div>
              {pushConfigured && pushSupported() && <Switch on={pushOn} onChange={(v) => !pushBusy && togglePush(v)} />}
            </div>
          )}
          {cloud && pushOn && (
            <div className="toggle-row">
              <div><b>Alert me when a due is</b><span className="small muted">this many days away (overdue ones are always included)</span></div>
              <div className="row gap">
                <select className="search" style={{ width: 120, paddingLeft: 10 }} value={prefs.pushDays ?? 3} onChange={(e) => update({ pushDays: Number(e.target.value) })}>
                  {[0, 1, 2, 3, 5, 7].map((n) => <option key={n} value={n}>{n === 0 ? 'same day' : `${n} day${n > 1 ? 's' : ''}`}</option>)}
                </select>
                <button className="btn ghost small-btn" disabled={pushBusy} onClick={testPush}>Send test</button>
              </div>
            </div>
          )}
          <div className="toggle-row">
            <div>
              <b>Pop-ups while FinPulse is open</b>
              <span className="small muted">Pop-up for dues within 3 days or overdue, while FinPulse is open in a tab{notifSupported && Notification.permission === 'denied' ? ' — currently blocked by the browser' : ''}</span>
            </div>
            <Switch on={prefs.notify && notifSupported && Notification.permission === 'granted'} onChange={enableNotify} />
          </div>
          <div className="toggle-row">
            <div><b>Track dues from</b><span className="small muted">Dues before this date are never shown as overdue</span></div>
            <input type="date" className="search" style={{ width: 160, paddingLeft: 10 }} value={prefs.duesSince} onChange={(e) => e.target.value && update({ duesSince: e.target.value })} />
          </div>
        </Card>
      </div>

      <Card title="Install FinPulse" icon={Smartphone}>
        {isInstalled() ? (
          <p className="row" style={{ gap: 8, margin: 0 }}><CheckCircle2 size={16} className="pos" />You're using the installed app.</p>
        ) : canPrompt() ? (
          <div className="toggle-row">
            <div><b>Add FinPulse to this device</b><span className="small muted">Opens in its own window with its own icon, loads instantly, and is ready for reminder notifications</span></div>
            <button className="btn small-btn" onClick={async () => { if (await promptInstall()) setMsg('✅ FinPulse installed — find it on your home screen / Start menu.') }}><DownloadIcon size={14} />Install</button>
          </div>
        ) : isIOS() ? (
          <p className="small" style={{ margin: 0 }}>On iPhone / iPad: open this page in <b>Safari</b>, tap <Share size={13} style={{ verticalAlign: -2 }} /> <b>Share</b>, then <b>Add to Home Screen</b>.</p>
        ) : (
          <p className="small muted" style={{ margin: 0 }}>
            In Chrome or Edge, use the <b>install icon</b> in the address bar, or the browser menu → <b>Install FinPulse</b> / <b>Add to Home screen</b>. (If you don't see it, reload once — the browser needs a moment to recognise the app.)
          </p>
        )}
      </Card>

      <Card title="Safety" icon={ShieldCheck}>
        <div className="grid-2">
          <div>
            <div className="toggle-row">
              <div>
                <b>Browser copy</b>
                <span className="small muted">
                  {localCount
                    ? `${localCount} entries are saved only in this browser.`
                    : archive ? `Imported/put aside on ${fmtDate(archive.at)} (${archive.count} entries) — it can't merge again.` : 'No separate browser copy.'}
                </span>
              </div>
              {mode === 'sheets' && localCount > 0 && <button className="btn small-btn" disabled={busy} onClick={review}><Upload size={14} />Review upload</button>}
              {cloud && localCount > 0 && <button className="btn small-btn" onClick={() => setImporting(true)}><Import size={14} />Import it</button>}
            </div>
            {mode === 'sheets' && localCount > 0 && (
              <div className="toggle-row">
                <div><b>Don't upload it</b><span className="small muted">Put the browser copy aside without merging (e.g. old or test data)</span></div>
                <button className="btn ghost small-btn" onClick={() => { if (confirm('Put this browser\'s copy aside without uploading? You can still download it below.')) { api.archiveBrowserCopy(); force((x) => x + 1); setMsg('Browser copy put aside.') } }}><Archive size={14} />Put aside</button>
              </div>
            )}
            {archive && (
              <div className="toggle-row">
                <div><b>Old browser copy</b><span className="small muted">Kept for safety; download it as a file if you need it</span></div>
                <button className="btn ghost small-btn" onClick={() => exportJson(archive.data, 'finpulse-old-browser-copy')}><Download size={14} />Download</button>
              </div>
            )}
            <div className="toggle-row">
              <div><b>Deleted items are remembered</b><span className="small muted">{(data.Deleted || []).length} deletion(s) recorded — an old copy from any browser can't bring them back</span></div>
              <Trash2 size={18} className="muted" />
            </div>
          </div>
          <div>
            <b style={{ display: 'block', marginBottom: 4 }}>Restore points</b>
            <span className="small muted">Saved automatically on this device before every upload, restore or bulk change (last 5).</span>
            {snaps.length ? snaps.map((sn, i) => (
              <div key={sn.at} className="snap-row">
                <RotateCcw size={15} className="muted" />
                <div className="grow"><b>{when(sn.at)}</b> <span className="muted small">· {sn.count} entries · {sn.mode === 'cloud' ? 'cloud' : sn.mode === 'sheets' ? 'Google Sheet' : 'browser'}</span><div className="small muted">{sn.reason}</div></div>
                <button className="btn ghost small-btn" disabled={busy} onClick={() => restore(i)}>Restore</button>
              </div>
            )) : <p className="small muted">No restore points yet.</p>}
          </div>
        </div>
      </Card>

      <Card title="Data tools" icon={Database}>
        <div className="row gap wrap">
          <button className="btn ghost" onClick={() => exportJson(data, 'finpulse-backup')}><FileJson size={15} />Export backup</button>
          <button className="btn ghost" onClick={() => fileRef.current.click()}><Upload size={15} />Restore backup</button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={importJson} />
          <button className="btn ghost" onClick={loadSample}><FlaskConical size={15} />Load sample data</button>
          <button className="btn ghost" onClick={reload}><RefreshCw size={15} />Reload</button>
        </div>
        <p className="small muted" style={{ marginBottom: 0 }}>Replacing actions ask you to type a confirmation word, and every one can be undone from Restore points.</p>
      </Card>

      {!cloud && <Card title="How to set up Google Sheets (5 min)" icon={BookOpen}>
        <ol className="steps">
          <li>Create a new Google Sheet (e.g. "My Finance").</li>
          <li>Open <b>Extensions → Apps Script</b>, delete the sample code and paste the contents of <code>apps-script/Code.gs</code>.</li>
          <li>Change <code>API_KEY</code> at the top to your own secret text and save.</li>
          <li><b>Deploy → New deployment → Web app</b>. Execute as: <b>Me</b>. Who has access: <b>Anyone</b>. Authorise when asked.</li>
          <li>Copy the <b>Web app URL</b> (ends in <code>/exec</code>), paste it above with your key, and click Save & connect.</li>
          <li>When <code>Code.gs</code> is updated: paste the new version, then <b>Deploy → Manage deployments → ✎ Edit → Version: New version → Deploy</b>. The URL stays the same.</li>
        </ol>
      </Card>}

      {importing && <ImportWizard onClose={() => setImporting(false)} />}
      {plan && <UploadReview plan={plan} onClose={() => setPlan(null)} onDone={(m) => { setPlan(null); setMsg(m); reload() }} />}
    </div>
  )
}
