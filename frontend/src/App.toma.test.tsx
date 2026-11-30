import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { fakeStorage, stubCaches } from './features/doseNotice/fakeCaches.test-utils'
import { saveNotice } from './features/doseNotice/noticeStore'

// specs/085: /toma is public. Nobody is signed in here — not a parent, and a phone that carries a child's access — and the screen still
// opens, reads the reminder the service worker saved and marks with the reminder's own token.

vi.mock('@clerk/react', () => ({
  ClerkProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: () => ({ isLoaded: true, isSignedIn: false, userId: null, getToken: async () => null, signOut: vi.fn() }),
  useSignIn: () => ({ signIn: { status: 'missing_requirements', isTransferable: false, existingSession: undefined }, errors: null, fetchStatus: 'idle' }),
  useSignUp: () => ({ signUp: { status: 'missing_requirements', isTransferable: false, existingSession: undefined }, errors: null, fetchStatus: 'idle' }),
  useClerk: () => ({ setActive: vi.fn() }),
}))

import App from './App'

describe('App /toma', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ status: 'due', kind: 'medication', scheduledAt: '2026-12-01T14:00:00Z', takenBy: null, mine: false }) }))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(globalThis, 'caches')
    window.localStorage.clear()
  })

  it.each([false, true])('opens without a session (child credential on the phone: %s) and offers the mark', async (childPhone) => {
    const { storage } = fakeStorage()
    stubCaches(storage)
    const id = await saveNotice(storage, { kind: 'generic', doseId: 'd1', consultationId: 'c1', scheduledAt: '2026-12-01T14:00:00Z', actionToken: 'tok', scope: childPhone ? 'child' : undefined })
    if (childPhone) window.localStorage.setItem('hijo-credencial', 'cred-del-hijo')
    window.history.pushState({}, '', `/toma#${id}`)
    render(<App />)
    expect(await screen.findByRole('button', { name: 'Tomada' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/toma')
    expect(screen.getByRole('link', { name: 'Ver detalle' })).toHaveAttribute('href', childPhone ? '/hijo/hoy' : '/consultations/c1')
  })
})
