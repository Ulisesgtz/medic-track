import { describe, expect, it } from 'vitest'
import { LEGAL } from './legalText'

// The same list as features/childRecord/recordText.test.ts: the app records, it never interprets (Principio I).
const FORBIDDEN = /riesgo|peligro|grave|urgente|sin alergias|sin padecimientos|alerta|cuidado|debes|recomend|normal/i

function sentences(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (typeof value === 'function') return [(value as (arg: string) => string)('15 oct 2027')]
  if (value && typeof value === 'object') return Object.values(value).flatMap(sentences)
  return []
}

describe('legal texts', () => {
  it('never interpret health data nor promise that nothing is shared', () => {
    const all = sentences(LEGAL)
    expect(all.length).toBeGreaterThan(20)
    for (const text of all) {
      expect(text, text).not.toMatch(FORBIDDEN)
      expect(text.toLowerCase(), text).not.toContain('no se comparten con terceros')
    }
  })
})
