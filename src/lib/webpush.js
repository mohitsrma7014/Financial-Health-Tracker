// Web Push (RFC 8291 message encryption + RFC 8292 VAPID) using only WebCrypto.
// Runs in browsers, Node 20+ and Deno (Supabase Edge Functions) — no dependencies.

const te = new TextEncoder()

export const b64u = {
  encode(buf) {
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
    let s = ''
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  },
  decode(str) {
    const s = String(str).replace(/-/g, '+').replace(/_/g, '/')
    const bin = atob(s + '==='.slice((s.length + 3) % 4))
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  },
}

const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0))
  let o = 0
  parts.forEach((p) => { out.set(p, o); o += p.length })
  return out
}

async function hmac(key, data) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data))
}

/** New VAPID key pair: public = 65-byte uncompressed point, private = 32-byte scalar (both base64url) */
export async function generateVapidKeys() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))
  const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey)
  return { publicKey: b64u.encode(pub), privateKey: jwk.d }
}

function vapidJwk(publicKey, privateKey) {
  const pub = b64u.decode(publicKey)
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('VAPID public key must be a 65-byte uncompressed P-256 key')
  return { kty: 'EC', crv: 'P-256', x: b64u.encode(pub.slice(1, 33)), y: b64u.encode(pub.slice(33, 65)), d: privateKey, ext: true }
}

/** VAPID "Authorization" header value for a push endpoint */
export async function vapidAuthorization(endpoint, { publicKey, privateKey, subject }, ttlSeconds = 12 * 3600) {
  const aud = new URL(endpoint).origin
  const header = b64u.encode(te.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const payload = b64u.encode(te.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + ttlSeconds, sub: subject })))
  const key = await crypto.subtle.importKey('jwk', vapidJwk(publicKey, privateKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te.encode(`${header}.${payload}`)))
  return `vapid t=${header}.${payload}.${b64u.encode(sig)}, k=${publicKey}`
}

/** Encrypt a payload for one subscription (aes128gcm content coding) */
export async function encryptPayload(subscription, plaintext) {
  const uaPublic = b64u.decode(subscription.keys.p256dh)
  const authSecret = b64u.decode(subscription.keys.auth)
  const asKeys = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', asKeys.publicKey))
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asKeys.privateKey, 256))

  const prkKey = await hmac(authSecret, ecdh)
  const ikm = await hmac(prkKey, concat(te.encode('WebPush: info\0'), uaPublic, asPublic, new Uint8Array([1])))
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const prk = await hmac(salt, ikm)
  const cek = (await hmac(prk, concat(te.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16)
  const nonce = (await hmac(prk, concat(te.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12)

  const data = typeof plaintext === 'string' ? te.encode(plaintext) : plaintext
  const aes = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt'])
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(data, new Uint8Array([2]))))
  const rs = new Uint8Array([0, 0, 0x10, 0]) // record size 4096
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, ct)
}

/**
 * Send one push message. Returns { ok, status, gone } — gone=true means the subscription
 * no longer exists (uninstalled / permission removed) and should be deleted.
 */
export async function sendWebPush(subscription, payload, vapid, { ttl = 86400, urgency = 'normal', fetchFn = fetch } = {}) {
  const body = await encryptPayload(subscription, typeof payload === 'string' ? payload : JSON.stringify(payload))
  const res = await fetchFn(subscription.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidAuthorization(subscription.endpoint, vapid),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(ttl),
      Urgency: urgency,
    },
    body,
  })
  return { ok: res.ok, status: res.status, gone: res.status === 404 || res.status === 410 }
}
