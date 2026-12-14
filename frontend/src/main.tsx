import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ClerkProvider } from '@clerk/react'
import './index.css'
import App from './App.tsx'
import { startInstallPrompt } from './shared/install'
import { installClientErrors } from './shared/clientErrors'
import { watchControllerChange } from './shared/appVersion/controllerChange'
import { ThemeSync } from './shared/theme/useTheme'

// specs/072: errors nobody caught and rejected promises are reported (cleaned) to the API, whichever screen the person is on.
installClientErrors()

// specs/071: `beforeinstallprompt` fires early and once; keep the event from the start so the first-use guide can use it.
startInstallPrompt()

// specs/101: a new version of the app waits for «Actualizar»; when it takes over, this tab follows (reload, or a notice if a form
// holds work). Once, before mounting: it serves the parents' app and the child's phone alike.
watchControllerChange()

const CLERK_PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY
if (!CLERK_PUBLISHABLE_KEY) {
  throw new Error('Missing VITE_CLERK_PUBLISHABLE_KEY')
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Spec 107: the theme follows the device in every route, mounted once outside them. */}
    <ThemeSync />
    <ClerkProvider publishableKey={CLERK_PUBLISHABLE_KEY}>
      <App />
    </ClerkProvider>
  </StrictMode>,
)

// bugfix/090: the app mounted, so public/boot-guard.js may recover again if a later load fails in this session.
;(window as unknown as { __peditrackBooted?: () => void }).__peditrackBooted?.()
