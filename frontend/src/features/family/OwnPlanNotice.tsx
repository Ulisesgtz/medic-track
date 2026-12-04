import { Notice } from '../../shared/ui/Notice'
import { manualBefore, renewingBefore } from './acceptText'
import { renewalDay, type OwnPlanStanding } from './ownPlan'

/** A or A2 (specs/096, `contracts/ui.md`): what the person's own plan is, said before they accept. Nothing when there is none. */
export function OwnPlanNotice({ standing, ownerName }: { standing: OwnPlanStanding; ownerName: string }) {
  if (standing.kind === 'renewing') {
    const message = renewingBefore(ownerName, renewalDay(standing))
    return (
      <Notice tone="info">
        <strong className="text-ink">{message.title}</strong> {message.body}
      </Notice>
    )
  }
  if (standing.kind === 'manual') return <Notice tone="info">{manualBefore(ownerName)}</Notice>
  return null
}
