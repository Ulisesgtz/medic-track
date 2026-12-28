import type { ReactNode } from 'react'
import { UpdateNotice } from '../../shared/appVersion/UpdateNotice'
import { MarkNotice } from '../../shared/marks/MarkNotice'
import { OfflineBanner } from '../../shared/offline/OfflineBanner'
import { RenderErrorBoundary } from '../../shared/errorScreen/RenderErrorBoundary'
import { PullIndicator } from '../../shared/pullToRefresh/PullIndicator'
import { usePullToRefresh } from '../../shared/pullToRefresh/usePullToRefresh'
import { useIsDesktop } from '../../shared/ui/useIsDesktop'
import { ChildrenSidebar } from './ChildrenSidebar'
import { SidebarPlaceholder } from './SidebarPlaceholder'
import { useSidebarSession } from './useSidebarSession'

interface AppShellProps {
  activeChildId?: string
  children: ReactNode
}

/**
 * Wraps a signed-in screen: below 900px it's just the screen (mobile
 * column); from 900px up it adds the persistent children sidebar next to
 * it (FR-012). Without a saved account there's no children list to show,
 * so it never renders the sidebar; while the account is on its way an empty
 * one holds its place, so the screen does not move sideways (specs/110).
 *
 * The screen keeps the same place in the tree whether or not the sidebar is there: the account
 * arrives after the screen has mounted, and if the sidebar's arrival changed the screen's parent,
 * React would remount it and wipe what the tutor had already typed (or the photo already chosen).
 *
 * It also hosts what every signed-in screen shares (specs/017): pull down to refresh the data (phone design only) and
 * the "Hay una versión nueva" bar. Both sit after the screen, so the screen's place in the tree does not change. Without a
 * connection (specs/067) a strip on top says so and the hour of the data shown.
 */
export function AppShell({ activeChildId, children }: AppShellProps) {
  const { accountId, hasSidebar, sidebarPending } = useSidebarSession()

  const isDesktop = useIsDesktop()
  const pull = usePullToRefresh(!isDesktop)

  const sidebar = hasSidebar && accountId !== null
  const column = sidebar || sidebarPending

  return (
    <>
      {/* specs/067: «Sin conexión · datos de las 08:15», always in the tree (hidden when online) so the screen keeps its place. */}
      <div className="sticky top-0 z-30">
        <OfflineBanner />
      </div>
      <div className={column ? 'flex min-h-screen' : undefined}>
        {sidebar ? <ChildrenSidebar activeChildId={activeChildId} /> : sidebarPending && <SidebarPlaceholder />}
        {/* specs/072: a screen that breaks shows the error screen here (A) while the sidebar stays. */}
        <div className={column ? 'min-w-0 flex-1' : undefined}>
          <RenderErrorBoundary frame="shell">{children}</RenderErrorBoundary>
        </div>
      </div>
      {!isDesktop && <PullIndicator state={pull} />}
      <MarkNotice />
      <UpdateNotice />
    </>
  )
}
