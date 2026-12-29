import { dateAt, parseExpiry, STRENGTH, tidyStrength, trimToken } from '../parseMedicineText'
import type { Expires } from '../types'
import type { Reading, Target } from './types'

// specs/113 research R4: what the text read from the place the parent pointed at puts in a field. Pure; it only copies
// what is printed (Principio I) and the parent corrects it before it is used.

const NAME_MAX = 120
const STRENGTH_MAX = 60

/** «ml» read as mI, mi or m1 after a number: a letter mix-up of the engine. */
const MISREAD_ML = /(\d\s*)m[Ii1](?![\p{L}\p{N}])/gu

/** Spaces around a date separator («03 / 27»). */
const LOOSE_SEPARATOR = /(?<=\d)\s*([/.-])\s*(?=\d)/g
/** A space standing for the separator: day or month before the year («08 2028», «12 03 2027»), or year before month. */
const SPACE_BEFORE_YEAR = /(?<!\d)(\d{1,2})\s+(?=(?:\d{1,2}\s+)?(?:\d{4}|\d{2})(?!\d))/g
const SPACE_AFTER_YEAR = /(?<!\d)(20\d{2})\s+(?=(?:0[1-9]|1[0-2])(?!\d))/g

/** Where a date may start: a number that is not the tail of another one, or a word. */
const DATE_START = /(?<!\d)(?<!\d[/.-])\d|(?<![a-z\d])[a-z]/g

function firstDate(text: string): Expires | undefined {
  for (const start of text.matchAll(DATE_START)) {
    const found = dateAt(text.slice(start.index))
    if (found) return found
  }
  return undefined
}

/** The date after an expiry word wins (a box also prints when it was made); otherwise the first possible date. */
function findExpiry(text: string): Expires | undefined {
  const joined = text.toLowerCase().replace(LOOSE_SEPARATOR, '$1').replace(SPACE_BEFORE_YEAR, '$1/').replace(SPACE_AFTER_YEAR, '$1/')
  return parseExpiry(joined) ?? firstDate(joined)
}

function strengthOf(text: string): string {
  const fixed = text.replace(MISREAD_ML, '$1ml')
  const found = fixed.match(STRENGTH)
  return (found ? tidyStrength(found) : trimToken(fixed)).slice(0, STRENGTH_MAX)
}

/** The field's value for what was read, or null when there is nothing useful: then nothing is proposed. */
export function parseReading(target: Target, read: string): Reading | null {
  const text = read.replace(/\s+/g, ' ').trim()
  if (!trimToken(text)) return null
  if (target === 'name') return { target, text: trimToken(text).slice(0, NAME_MAX) }
  if (target === 'strength') return { target, text: strengthOf(text) }
  const expires = findExpiry(text)
  return expires ? { target, text, expires } : null
}
