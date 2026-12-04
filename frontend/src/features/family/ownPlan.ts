import { renewingAfter } from './acceptText'
import { dayOf } from '../plans/subscriptionText'
import type { SubscriptionState } from '../plans/types'

/**
 * What the person's own plan is when they open an invitation to a paid family (specs/096-familia-doble-cobro, research R1):
 * `renewing` = a subscription of their own that will charge again; `manual` = the plan was given by hand (no subscription to
 * cancel); `none` = nothing to say. Pure: the screen passes what it read, and an unreadable subscription is `undefined`.
 */
export type OwnPlanStanding = { kind: 'renewing'; nextRenewalAt: string | null; paidThrough: string | null } | { kind: 'manual' } | { kind: 'none' }

export function ownPlanStanding(account: { plan: string }, state: SubscriptionState | null | undefined): OwnPlanStanding {
  const sub = state?.subscription
  if (sub && (sub.status === 'active' || sub.status === 'grace')) {
    return sub.renews ? { kind: 'renewing', nextRenewalAt: sub.nextRenewalAt, paidThrough: sub.paidThrough } : { kind: 'none' }
  }
  return !sub && account.plan === 'paid' ? { kind: 'manual' } : { kind: 'none' }
}

export type Renewing = Extract<OwnPlanStanding, { kind: 'renewing' }>

/** The next charge as the person's own calendar day, formatted as Planes does («12 mar 2027»). */
export const renewalDay = (renewing: Renewing): string => dayOf(renewing.nextRenewalAt ?? renewing.paidThrough)

/** Until when what was paid lasts, formatted as Planes does. */
export const paidThroughDay = (renewing: Renewing): string => dayOf(renewing.paidThrough ?? renewing.nextRenewalAt)

/** The title of the card of step C («Ya eres parte de la familia de Ana.»). */
export const renewalStepTitle = (ownerName: string, renewing: Renewing): string => renewingAfter(ownerName, renewalDay(renewing)).title
