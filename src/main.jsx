import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import { DataProvider } from './context/DataContext.jsx'
import { ThemeProvider } from './lib/theme.jsx'
import { PrefsProvider } from './lib/prefs.jsx'
import '@fontsource-variable/inter'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider>
      <PrefsProvider>
        <DataProvider>
          <App />
        </DataProvider>
      </PrefsProvider>
    </ThemeProvider>
  </React.StrictMode>
)
