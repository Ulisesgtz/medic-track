import { describe, expect, it } from 'vitest'

// specs/110 (FR-010): a skeleton does not blink. A pulse is only allowed with `motion-safe:` (a progress bar, not a skeleton).

const sources = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}'], { query: '?raw', import: 'default', eager: true }) as Record<
  string,
  string
>

describe('no loading animation', () => {
  it('reads the source files', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(200)
  })

  it('never `animate-pulse` without `motion-safe:`', () => {
    const offenders = Object.entries(sources)
      .filter(([, code]) => /(?<!motion-safe:)animate-pulse/.test(code))
      .map(([path]) => path)
    expect(offenders).toEqual([])
  })
})
