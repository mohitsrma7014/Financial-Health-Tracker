const inrFmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })

export const inr = (v) => inrFmt.format(Math.round(Number(v) || 0))

// Indian short format: ₹4.5K, ₹1.2L, ₹3.4Cr
export function inrShort(v) {
  const n = Number(v) || 0
  const a = Math.abs(n)
  const s = n < 0 ? '-' : ''
  if (a >= 1e7) return `${s}₹${(a / 1e7).toFixed(2).replace(/\.?0+$/, '')}Cr`
  if (a >= 1e5) return `${s}₹${(a / 1e5).toFixed(2).replace(/\.?0+$/, '')}L`
  if (a >= 1e3) return `${s}₹${(a / 1e3).toFixed(1).replace(/\.0$/, '')}K`
  return `${s}₹${Math.round(a)}`
}

export const pct = (v, d = 0) => `${((Number(v) || 0) * 100).toFixed(d)}%`

export function fmtDate(d) {
  if (!d) return '—'
  const date = d instanceof Date ? d : new Date(d)
  if (isNaN(date)) return '—'
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function fmtMonths(m) {
  if (m == null || !isFinite(m)) return '—'
  const y = Math.floor(m / 12)
  const r = Math.round(m % 12)
  if (!y) return `${r} mo`
  return r ? `${y} yr ${r} mo` : `${y} yr`
}
