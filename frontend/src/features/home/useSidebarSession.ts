import { useAuth } from '@clerk/react'
import { needsConnection } from '../../shared/offline/queryView'
import { useIsDesktop, useIsWide } from '../../shared/ui/useIsDesktop'
import { useCurrentAccount } from '../auth/useCurrentAccount'

/**
 * Whether the desktop children sidebar is on screen, and for which account.
 * The one place that decides it: `AppShell` renders the sidebar from it. `isDesktop`
 * is the rule that picks the *web* design over the *phone* one on every screen
 * (the delivered mockups are separate designs, never mixed); the sidebar is
 * added on top of the web design only from 1024px (the mockups hide it below
 * `lg`, and stack the page in one column) and when there is an account to list.
 * `sidebarPending` (specs/110): there will likely be one, so its place is kept — the
 * account is on its way (not signed out, not waiting for a connection, not failed).
 */
export function useSidebarSession(): { accountId: string | null; hasSidebar: boolean; isDesktop: boolean; sidebarPending: boolean } {
  const isDesktop = useIsDesktop()
  const isWide = useIsWide()
  const { isLoaded, isSignedIn } = useAuth()
  const account = useCurrentAccount()
  const accountId = account.data?.id ?? null
  const wide = isDesktop && isWide
  const signedOut = isLoaded && !isSignedIn
  const sidebarPending = wide && account.isPending && !signedOut && !needsConnection(account)
  return { accountId, hasSidebar: wide && accountId !== null, isDesktop, sidebarPending }
}
