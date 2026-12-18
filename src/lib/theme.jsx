import { createContext, useContext, useEffect, useState } from 'react'

const ThemeCtx = createContext(null)

const PALETTES = {
  light: { grid: '#eceef4', axis: '#8a93a6', text: '#101828', surface: '#ffffff', track: '#eceef4' },
  dark: { grid: '#243049', axis: '#8c95a8', text: '#e6e9f2', surface: '#151c2c', track: '#243049' },
}

// Series colours shared by all charts (work on light and dark)
export const SERIES = {
  income: '#12b76a',
  expense: '#f79009',
  emi: '#f04438',
  onetime: '#9b8afb',
  save: '#6172f3',
  net: '#0ba5ec',
}
export const PALETTE = ['#6172f3', '#0ba5ec', '#12b76a', '#f79009', '#f04438', '#9b8afb', '#ee46bc', '#15b79e', '#fb6514', '#98a2b3', '#84cc16', '#06aed4']

function initial() {
  const saved = localStorage.getItem('finpulse_theme')
  if (saved === 'dark' || saved === 'light') return saved
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(initial)
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('finpulse_theme', theme)
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0b0f19' : '#f6f7fb')
  }, [theme])
  const toggle = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))
  return <ThemeCtx.Provider value={{ theme, toggle, c: PALETTES[theme] }}>{children}</ThemeCtx.Provider>
}

export const useTheme = () => useContext(ThemeCtx)
