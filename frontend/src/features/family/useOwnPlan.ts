import { useSubscription } from '../plans/hooks'
import { ownPlanStanding, type OwnPlanStanding } from './ownPlan'

/**
 * The person's own plan as the invitation sees it (specs/096): reads their subscription with the query Planes uses (same key, so
 * Planes and the invitation never ask twice). While it loads, or if it fails (no 404/403 when payments are not configured, or
 * any error), it is the account's own plan: it never blocks answering the invitation.
 */
export function useOwnPlan(account: { id: string; plan: string }, enabled: boolean): OwnPlanStanding {
  const subscription = useSubscription(enabled ? account.id : undefined)
  return ownPlanStanding(account, subscription.data)
}
