import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import * as api from '../lib/api.js'
import { attachRevisions } from '../lib/finance.js'

// drop computed keys like _revs before saving
const clean = (row) => Object.fromEntries(Object.entries(row).filter(([k]) => !k.startsWith('_')))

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
    setData((d) => {
      const list = d[sheet].some((x) => x.id === r.id) ? d[sheet].map((x) => (x.id === r.id ? r : x)) : [...d[sheet], r]
      return { ...d, [sheet]: list }
    })
    setSaving(true)
    try {
      await api.upsert(sheet, r)
    } catch (e) {
      setError(`Save failed: ${e.message}`)
      reload()
    } finally {
      setSaving(false)
    }
  }

  const remove = async (sheet, id) => {
    // deleting an item also deletes its change history
    const linked = sheet === 'Revisions' ? [] : data.Revisions.filter((r) => r.sheet === sheet && r.itemId === id)
    setData((d) => ({
      ...d,
      [sheet]: d[sheet].filter((x) => x.id !== id),
      Revisions: d.Revisions.filter((r) => !(sheet === 'Revisions' ? r.id === id : r.sheet === sheet && r.itemId === id)),
    }))
    setSaving(true)
    try {
      await api.remove(sheet, id)
      for (const r of linked) await api.remove('Revisions', r.id)
    } catch (e) {
      setError(`Delete failed: ${e.message}`)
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
      setError(`Import failed: ${e.message}`)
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
