import { describe, expect, it } from 'vitest'
import { childDetailSlots } from './childDetailSlots'

describe('childDetailSlots (contracts/revelado.md)', () => {
  it('on the phone «Hoy» holds back what is below it, with its tall shape meanwhile', () => {
    const holding = childDetailSlots('phone').filter((slot) => slot.holdsBelow)
    expect(holding.map((slot) => slot.id)).toEqual(['hoy'])
    expect(holding[0].holdingSkeleton).toBeTruthy()
  })

  it('on the web nothing holds back: every shape is drawn from the start', () => {
    expect(childDetailSlots('desktop').filter((slot) => slot.holdsBelow || slot.holdingSkeleton)).toEqual([])
  })
})
