import { describe, expect, it } from 'vitest'
import { ownPlanStanding, paidThroughDay, renewalDay } from './ownPlan'
import type { SubscriptionInfo, SubscriptionState, SubscriptionStatus } from '../plans/types'

const info = (status: SubscriptionStatus, renews: boolean): SubscriptionInfo => ({
  status,
  paidThrough: '2027-03-12T10:00:00Z',
  renews,
  nextRenewalAt: '2027-03-12T10:00:00Z',
  graceUntil: null,
  endedAt: null,
  checkoutUrl: null,
})
const state = (subscription: SubscriptionInfo | null): SubscriptionState => ({
  available: true,
  price: { amount: 499, currency: 'MXN', period: 'year' },
  canSubscribe: false,
  blockedReason: null,
  coveredBy: null,
  subscription,
})
const paid = { plan: 'paid' }
const free = { plan: 'free' }

describe('ownPlanStanding', () => {
  it.each(['active', 'grace'] as const)('a %s subscription that renews is renewing', (status) => {
    expect(ownPlanStanding(paid, state(info(status, true)))).toEqual({
      kind: 'renewing',
      nextRenewalAt: '2027-03-12T10:00:00Z',
      paidThrough: '2027-03-12T10:00:00Z',
    })
  })

  it.each(['active', 'grace'] as const)('a %s subscription that no longer renews is not renewing', (status) => {
    expect(ownPlanStanding(paid, state(info(status, false)))).toEqual({ kind: 'none' })
  })

  it.each(['pending', 'canceled', 'ended'] as const)('a %s subscription is not renewing', (status) => {
    expect(ownPlanStanding(free, state(info(status, true)))).toEqual({ kind: 'none' })
  })

  it('a paid account with no open subscription has a plan given by hand', () => {
    expect(ownPlanStanding(paid, state(null))).toEqual({ kind: 'manual' })
  })

  it('a free account with no subscription has none', () => {
    expect(ownPlanStanding(free, state(null))).toEqual({ kind: 'none' })
  })

  it('without the subscription information it falls back on the account plan', () => {
    expect(ownPlanStanding(paid, undefined)).toEqual({ kind: 'manual' })
    expect(ownPlanStanding(free, undefined)).toEqual({ kind: 'none' })
    expect(ownPlanStanding(paid, {} as SubscriptionState)).toEqual({ kind: 'manual' })
  })
})

describe('renewalDay and paidThroughDay', () => {
  const renewing = { kind: 'renewing' as const, nextRenewalAt: '2027-03-12T12:00:00Z', paidThrough: '2027-04-01T12:00:00Z' }
  it('format the instants like Planes does', () => {
    expect(renewalDay(renewing)).toBe('12 mar 2027')
    expect(paidThroughDay(renewing)).toBe('01 abr 2027')
  })
  it('fall back on the other instant when one is missing', () => {
    expect(renewalDay({ ...renewing, nextRenewalAt: null })).toBe('01 abr 2027')
    expect(paidThroughDay({ ...renewing, paidThrough: null })).toBe('12 mar 2027')
  })
})
