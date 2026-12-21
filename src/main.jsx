import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import { DataProvider } from './context/DataContext.jsx'
import { ThemeProvider } from './lib/theme.jsx'
import { PrefsProvider } from './lib/prefs.jsx'
import AuthGate from './context/AuthGate.jsx'
import '@fontsource-variable/inter'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider>
      <PrefsProvider>
        <AuthGate>
          {(user) => (
            // a fresh data store per signed-in user
            <DataProvider key={user?.id || 'local'}>
              <App />
            </DataProvider>
          )}
        </AuthGate>
      </PrefsProvider>
    </ThemeProvider>
  </React.StrictMode>
)
