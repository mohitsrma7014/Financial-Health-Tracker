import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import { DataProvider } from './context/DataContext.jsx'
import { ThemeProvider } from './lib/theme.jsx'
import { PrefsProvider } from './lib/prefs.jsx'
import AuthGate from './context/AuthGate.jsx'
import ErrorBoundary, { installErrorLogging } from './components/ErrorBoundary.jsx'
import { registerServiceWorker } from './lib/pwa.js'
import { SocialProvider } from './context/SocialContext.jsx'
import { captureInviteFromUrl } from './lib/social.js'
import '@fontsource-variable/inter'
import './index.css'

installErrorLogging()
captureInviteFromUrl() // keep an invite link through the sign-in step
registerServiceWorker()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider>
      <ErrorBoundary>
        <AuthGate>
          {(user) => (
            // a fresh data store per signed-in user; settings load from that user's account
            <DataProvider key={user?.id || 'local'}>
              <PrefsProvider>
                <SocialProvider>
                  <App />
                </SocialProvider>
              </PrefsProvider>
            </DataProvider>
          )}
        </AuthGate>
      </ErrorBoundary>
    </ThemeProvider>
  </React.StrictMode>
)
