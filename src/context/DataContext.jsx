import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import * as api from '../lib/api.js'
import { attachRevisions } from '../lib/finance.js'
import * as social from '../lib/social.js'

// drop computed keys like _revs before saving
const clean = (row) => Object.fromEntries(Object.entries(row).filter(([k]) => !k.startsWith('_')))

const friendly = (e) =>
  /not allowed/i.test(e.message)
    ? 'Your Google Apps Script is out of date. Copy the latest apps-script/Code.gs into Apps Script and deploy a new version (Deploy → Manage deployments → Edit → New version).'
    : e.message

const DataCtx = createContext(null)

export function DataProvider({ children }) {
  const [data, setData] = useState(api.emptyData())
  const [loading, setLoading] = useState(true)
  const [ready, setReady] = useState(false) // true after the first load
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [mode, setMode] = useState(api.mode())

  const reload = useCallback(async () => {
    setLoading(true)
    setError('')
    setMode(api.mode())
    try {
      setData(await api.getAll())
    } catch (e) {
      setError(`Could not load data: ${e.message}`)
    } finally {
      setLoading(false)
      setReady(true)
    }
  }, [])

  useEffect(() => {
    reload()
  }, [reload])

  const save = async (sheet, row) => {
    const r = { ...clean(row), id: row.id || api.uid(), updatedAt: new Date().toISOString() }
    const prev = data[sheet]?.find((x) => x.id === r.id)
    setData((d) => {
      const list = d[sheet].some((x) => x.id === r.id) ? d[sheet].map((x) => (x.id === r.id ? r : x)) : [...d[sheet], r]
      return { ...d, [sheet]: list }
    })
    setSaving(true)
    try {
      await api.upsert(sheet, r)
    } catch (e) {
      setError(`Save failed: ${friendly(e)}`)
      reload()
      setSaving(false)
      return
    }
    // shared copies (household / friend splits)
    try {
      if (mode === 'cloud') await social.afterSave(sheet, r, prev)
    } catch (e) {
      setError(`Saved, but sharing didn't update: ${e.message}`)
    } finally {
      setSaving(false)
    }
  }

  const remove = async (sheet, id) => {
    // deleting an item also deletes its change history and paid marks
    const linkedRevs = sheet === 'Revisions' || sheet === 'Payments' ? [] : data.Revisions.filter((r) => r.sheet === sheet && r.itemId === id)
    const linkedPays = sheet === 'Loans' || sheet === 'Expenses' || sheet === 'OneTime' ? data.Payments.filter((r) => r.itemId === id) : []
    const row = data[sheet].find((x) => x.id === id) || { id }
    setData((d) => ({
      ...d,
      [sheet]: d[sheet].filter((x) => x.id !== id),
      Revisions: d.Revisions.filter((r) => !linkedRevs.includes(r) && !(sheet === 'Revisions' && r.id === id)),
      Payments: d.Payments.filter((r) => !linkedPays.includes(r) && !(sheet === 'Payments' && r.id === id)),
    }))
    setSaving(true)
    try {
      await api.remove(sheet, id)
      if (mode === 'cloud') await social.afterRemove(sheet, row).catch((e) => setError(`Deleted, but the shared copy wasn't removed: ${e.message}`))
      for (const r of linkedRevs) await api.remove('Revisions', r.id)
      for (const r of linkedPays) await api.remove('Payments', r.id)
      // remember the deletion so an old browser copy can't bring it back
      if (sheet !== 'Payments') {
        const tomb = await api.recordDeletion(sheet, row)
        setData((d) => ({ ...d, Deleted: [...d.Deleted.filter((t) => t.id !== tomb.id), tomb] }))
      }
    } catch (e) {
      setError(`Delete failed: ${friendly(e)}`)
      reload()
    } finally {
      setSaving(false)
    }
  }

  const replaceAll = async (newData) => {
    setSaving(true)
    try {
      await api.replaceAll(newData)
      setData({ ...api.emptyData(), ...newData })
    } catch (e) {
      setError(`Import failed: ${friendly(e)}`)
    } finally {
      setSaving(false)
    }
  }

  const view = useMemo(() => attachRevisions(data), [data])

  return (
    <DataCtx.Provider value={{ data: view, raw: data, loading, ready, error, setError, saving, mode, reload, save, remove, replaceAll }}>
      {children}
    </DataCtx.Provider>
  )
}

export const useData = () => useContext(DataCtx)
