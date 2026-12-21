import { useEffect, useState } from 'react'
import { Home, UserPlus, Loader2, Check } from 'lucide-react'
import { Modal } from './UI.jsx'
import { useSocial } from '../context/SocialContext.jsx'
import * as social from '../lib/social.js'

/** Shown after sign-in when the person arrived through an invite link */
export default function InviteAccept({ go }) {
  const { enabled, refresh } = useSocial()
  const [token, setToken] = useState(() => social.pendingInvite())
  const [info, setInfo] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  useEffect(() => {
    if (!enabled || !token) return
    social.inviteInfo(token).then((i) => (i ? setInfo(i) : setErr('This invite link is not valid. Ask for a new one.'))).catch((e) => setErr(e.message))
  }, [enabled, token])

  if (!enabled || !token) return null
  const close = () => { social.clearPendingInvite(); setToken(null) }
  const house = info?.kind === 'household'

  const accept = async () => {
    setBusy(true); setErr('')
    try { await social.acceptInvite(token); social.clearPendingInvite(); await refresh(); setDone(true) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  const problem = err || (info?.expired && 'This invite link has expired. Ask them to send a new one.') || (info?.own && 'This is your own invite link — send it to someone else.')
  return (
    <Modal title={house ? 'Join household' : 'Friend invite'} onClose={close}>
      {!info && !problem ? <p className="muted"><Loader2 size={14} className="spin" /> Checking the invite…</p>
        : done ? (
          <>
            <div className="preview-box"><Check size={15} style={{ verticalAlign: -3 }} /> {house ? <>You joined <b>{info.household}</b>.</> : <>You and <b>{info.from}</b> are now connected.</>}</div>
            <p className="muted small">{house ? 'Members only see entries someone shares. To share one of yours: open it → Edit → Share with household.' : `When ${info.from} adds you to a split, it shows under Lent & splits → You owe, where you can tap “I've paid”.`}</p>
            <div className="form-actions"><button className="btn" onClick={() => { setToken(null); go(house ? 'People' : 'Lent') }}>{house ? 'Open Family & friends' : 'Open Lent & splits'}</button></div>
          </>
        ) : problem ? (
          <>
            <p className="form-error">{problem}</p>
            <div className="form-actions"><button className="btn ghost" onClick={close}>Close</button></div>
          </>
        ) : (
          <>
            <div className="sent-icon">{house ? <Home size={26} /> : <UserPlus size={26} />}</div>
            <p style={{ fontSize: 15 }}>
              <b>{info.from}</b>{info.from_email && info.from_email !== info.from ? <span className="muted"> ({info.from_email})</span> : null}{' '}
              {house ? <>invited you to join the household <b>“{info.household}”</b>.</> : <>wants to connect with you on FinPulse to share splits.</>}
            </p>
            <ul className="small muted" style={{ paddingLeft: 18, lineHeight: 1.7 }}>
              {house
                ? <><li>You'll see only the entries members choose to share</li><li>Your own entries stay private unless you share them</li><li>You can leave any time</li></>
                : <><li>You'll see splits they add you to, and can mark them paid</li><li>They can't see any of your own money data</li></>}
            </ul>
            {info.already && <p className="small muted">You're already {house ? 'a member' : 'connected'} — accepting again changes nothing.</p>}
            <div className="form-actions">
              <button className="btn ghost" onClick={close}>Not now</button>
              <button className="btn" onClick={accept} disabled={busy}>{busy ? <Loader2 size={15} className="spin" /> : <Check size={15} />}{house ? 'Join' : 'Accept'}</button>
            </div>
          </>
        )}
    </Modal>
  )
}
