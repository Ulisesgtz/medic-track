import { useParams } from 'react-router-dom'
import { PageHeader } from '../../shared/ui/PageHeader'
import { useIsDesktop } from '../../shared/ui/useIsDesktop'
import { AppShell } from '../home/AppShell'
import { ChildDetailFrame } from './ChildDetailFrame'
import { childDetailSlots } from './childDetailSlots'
import { CHILD } from './childDetailText'

/**
 * `/children/:childId` while the session is still being confirmed (specs/110): the page as it looks while it loads, so nothing
 * changes place when it takes over. It asks for nothing (no query runs without a session).
 */
export function ChildDetailLoading() {
  const { childId = '' } = useParams<{ childId: string }>()
  const variant = useIsDesktop() ? 'desktop' : 'phone'
  return (
    <AppShell activeChildId={childId}>
      <ChildDetailFrame
        childId={childId}
        variant={variant}
        header={<PageHeader variant={variant} back={{ label: CHILD.backHome, to: '/home' }} state="loading" avatarSpace actionSpace announce={false} />}
        slots={childDetailSlots(variant)}
        footer={<div className="h-6" />}
        waitOnly
      />
    </AppShell>
  )
}
