import { parseReading } from './parseReading'
import type { RegionReading } from './readRegion'
import type { Reading, Target } from './types'

// specs/113: the same zone is read several ways; this picks what to propose.

/** What two readings must share to count as the same value. */
const valueOf = ({ text, expires }: Reading) => (expires ? `${expires.year}-${expires.month}-${expires.day}` : text.toLowerCase().replace(/\s+/g, ''))

/** The value most readings agree on; on a tie, the surest one. Readings with nothing useful do not count. */
export function chooseReading(target: Target, readings: RegionReading[]): Reading | null {
  const found = readings.flatMap(({ text, confidence }) => {
    const reading = parseReading(target, text)
    return reading ? [{ reading, confidence, value: valueOf(reading) }] : []
  })
  const times = new Map<string, number>()
  for (const { value } of found) times.set(value, (times.get(value) ?? 0) + 1)
  found.sort((a, b) => times.get(b.value)! - times.get(a.value)! || b.confidence - a.confidence)
  return found[0]?.reading ?? null
}
