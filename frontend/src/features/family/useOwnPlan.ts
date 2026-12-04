import type { QueryClient } from '@tanstack/react-query'
import { fetchSubscription } from '../plans/api'
import { subscriptionKey, useSubscription } from '../plans/hooks'
import type { SubscriptionState } from '../plans/types'
import { ownPlanStanding, type OwnPlanStanding } from './ownPlan'

/** How long accepting waits for a subscription that is still being read before it goes on without it. */
export const SUBSCRIPTION_WAIT_MS = 5000

/**
 * The person's own plan as the invitation sees it (specs/096): reads their subscription with the query Planes uses (same key, so
 * Planes and the invitation never ask twice). While it loads it says nothing; if it fails (no 404/403 when payments are not configured, or
 * any error), it is the account's own plan: it never blocks answering the invitation.
 */
export function useOwnPlan(account: { id: string; plan: string }, enabled: boolean): OwnPlanStanding {
  const subscription = useSubscription(enabled ? account.id : undefined)
  // While the read is still pending there is nothing to say: `manual` would be a wrong A2 for someone who renews (specs/096).
  if (enabled && subscription.isPending) return { kind: 'none' }
  return ownPlanStanding(account, subscription.data)
}

/**
 * The own plan at the moment the invitation was accepted (specs/096, research R5). If the subscription is still being read, wait
 * for that same read (`fetchQuery` shares the request in flight; a read that already settled — answered or failed — is not
 * asked again) for at most `SUBSCRIPTION_WAIT_MS`; when it fails or the time runs out the person is told nothing about it, as
 * when it was never read.
 */
export async function settledOwnPlan(
  queryClient: QueryClient,
  account: { id: string; plan: string },
  getToken: () => Promise<string | null>,
  waitMs: number = SUBSCRIPTION_WAIT_MS,
): Promise<OwnPlanStanding> {
  const key = subscriptionKey(account.id)
  const state = queryClient.getQueryState<SubscriptionState>(key)
  let data = state?.data
  if (state?.status !== 'error' && (!state || state.fetchStatus === 'fetching' || data === undefined)) {
    let timer: ReturnType<typeof setTimeout> | undefined
    const wait = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), waitMs)
    })
    const read = queryClient
      .fetchQuery({ queryKey: key, queryFn: async () => fetchSubscription(account.id, await getToken()), staleTime: Infinity, retry: false })
      .catch(() => undefined)
    data = await Promise.race([read, wait])
    clearTimeout(timer)
  }
  return ownPlanStanding(account, data)
}
