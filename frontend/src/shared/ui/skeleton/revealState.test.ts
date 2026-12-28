import { describe, expect, it } from 'vitest'
import { revealState, type RevealSlotInfo } from './revealState'

const slot = (id: string, track: RevealSlotInfo['track'] = 'main', optional = false): RevealSlotInfo => ({ id, track, optional })
const state = (slots: RevealSlotInfo[], settled: string[], released = false) => revealState(slots, new Set(settled), released)

describe('revealState (contracts/revelado.md)', () => {
  const two = [slot('a'), slot('b')]

  it('answered and all the ones before too: content', () => {
    expect(state(two, ['a', 'b'])).toEqual({ a: 'content', b: 'content' })
  })

  it('answered but one before has not: the shape, and the content once the clock ran out', () => {
    expect(state(two, ['b'])).toEqual({ a: 'skeleton', b: 'skeleton' })
    expect(state(two, ['b'], true)).toEqual({ a: 'skeleton', b: 'content' })
  })

  it('an optional section draws nothing while it waits, and its shape once the clock ran out', () => {
    const slots = [slot('a'), slot('o', 'main', true), slot('b')]
    expect(state(slots, ['a'])).toEqual({ a: 'content', o: 'nothing', b: 'skeleton' })
    expect(state(slots, ['o'])).toEqual({ a: 'skeleton', o: 'nothing', b: 'skeleton' })
    expect(state(slots, ['a'], true)).toEqual({ a: 'content', o: 'skeleton', b: 'skeleton' })
  })

  const columns = [slot('t', 'top'), slot('m', 'main'), slot('s', 'side'), slot('end', 'bottom')]

  it('main and side wait for top, not for each other', () => {
    expect(state(columns, ['m', 's'])).toEqual({ t: 'skeleton', m: 'skeleton', s: 'skeleton', end: 'skeleton' })
    expect(state(columns, ['t', 's'])).toEqual({ t: 'content', m: 'skeleton', s: 'content', end: 'skeleton' })
    expect(state(columns, ['t', 'm'])).toEqual({ t: 'content', m: 'content', s: 'skeleton', end: 'skeleton' })
  })

  it('bottom waits for both columns', () => {
    expect(state(columns, ['t', 'm', 'end']).end).toBe('skeleton')
    expect(state(columns, ['t', 's', 'end']).end).toBe('skeleton')
    expect(state(columns, ['t', 'm', 's', 'end']).end).toBe('content')
  })

  describe('a section that holds back what is below it', () => {
    const held = [slot('a', 'main', true), { ...slot('hoy'), holdsBelow: true }, slot('o', 'main', true), slot('b')]

    it('nothing below it is drawn until it is shown, answered or not', () => {
      expect(state(held, ['a', 'b'])).toEqual({ a: 'content', hoy: 'skeleton', o: 'nothing', b: 'nothing' })
      expect(state(held, ['hoy', 'b'])).toEqual({ a: 'nothing', hoy: 'skeleton', o: 'nothing', b: 'nothing' })
    })

    it('once shown, what is below follows the usual rule', () => {
      expect(state(held, ['a', 'hoy'])).toEqual({ a: 'content', hoy: 'content', o: 'nothing', b: 'skeleton' })
    })

    it('the clock running out lets everything go', () => {
      expect(state(held, ['b'], true)).toEqual({ a: 'skeleton', hoy: 'skeleton', o: 'skeleton', b: 'content' })
    })
  })

  it('what is shown stays shown as more sections answer or the clock runs out', () => {
    expect(state(columns, ['t', 'm']).m).toBe('content')
    expect(state(columns, ['t', 'm'], true).m).toBe('content')
  })
})
