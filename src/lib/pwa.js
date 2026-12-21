// Installable app support: service worker + "Install FinPulse" prompt
let deferred = null
const listeners = new Set()
const emit = () => listeners.forEach((f) => f())

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !import.meta.env?.PROD) return
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
  // Chrome / Edge / Android: the browser offers installation — keep the event for our own button
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e
    emit()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    emit()
  })
}

export const isInstalled = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export const canPrompt = () => !!deferred

export async function promptInstall() {
  if (!deferred) return false
  deferred.prompt()
  const { outcome } = await deferred.userChoice
  deferred = null
  emit()
  return outcome === 'accepted'
}

export function onInstallChange(f) {
  listeners.add(f)
  return () => listeners.delete(f)
}
