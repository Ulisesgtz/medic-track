import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useSidebarSession } from './useSidebarSession'

const auth = vi.hoisted(() => ({ isLoaded: true, isSignedIn: true }))
vi.mock('@clerk/react', () => ({ useAuth: () => ({ ...auth, getToken: async () => 'token' }) }))

function session(isLoaded: boolean, isSignedIn: boolean) {
  Object.assign(auth, { isLoaded, isSignedIn })
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => {})))
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  return renderHook(useSidebarSession, { wrapper }).result.current
}

afterEach(() => vi.unstubAllGlobals())

describe('useSidebarSession, the place of the sidebar (specs/110)', () => {
  it('is kept while the session or the account are still loading', () => {
    expect(session(false, false).sidebarPending).toBe(true)
    expect(session(true, true).sidebarPending).toBe(true)
  })

  it('is not kept without a session: no account is coming', () => {
    expect(session(true, false).sidebarPending).toBe(false)
  })
})
