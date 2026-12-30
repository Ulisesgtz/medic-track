import { dateAt, firstStrength, fixStrengthNumbers, hasZeroAmount, parseExpiry, STRENGTH, tidyStrength, trimToken } from '../parseMedicineText'
import type { Expires } from '../types'
import type { Reading, Target } from './types'

// specs/113 research R4: what the text read from the place the parent pointed at puts in a field. Pure; it only copies
// what is printed (Principio I) and the parent corrects it before it is used.

const NAME_MAX = 120
const STRENGTH_MAX = 60
/** A blank part of the box is read as a lone mark («o»): a name has at least two letters or digits. */
const TWO_OF_NAME = /[\p{L}\p{N}].*[\p{L}\p{N}]/u

/** «ml» read as mI, mi or m1 after a number: a letter mix-up of the engine. */
const MISREAD_ML = /(\d\s*)m[Ii1](?![\p{L}\p{N}])/gu

// A second strength (two active ingredients) counts only when nothing but a printed separator comes before it. Both are
// sticky: they are tried at one position, not searched for.
const NEXT_SEPARATOR = /\s*([,;+/]|y)\s*/iy
const NEXT_STRENGTH = new RegExp(STRENGTH.source, 'iy')
const JOINED: Record<string, string> = { ',': ', ', ';': '; ', '+': ' + ', '/': '/', y: ' y ' }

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

function matchAt(pattern: RegExp, text: string, from: number) {
  pattern.lastIndex = from
  return pattern.exec(text)
}

/** What was read, to be corrected: a cut number («,5 mg») keeps the mark that shows it is cut. */
function asRead(text: string): string {
  const trimmed = trimToken(text)
  const before = text.slice(0, text.indexOf(trimmed))
  return /^\d/.test(trimmed) && /[.,]$/.test(before) ? before.slice(-1) + trimmed : trimmed
}

/** The first strength and the ones printed right after it, as many whole ones as fit in the field. */
function withFollowing(text: string, first: RegExpMatchArray): string {
  let all = tidyStrength(first)
  let end = (first.index ?? 0) + first[0].length
  for (;;) {
    const separator = matchAt(NEXT_SEPARATOR, text, end)
    if (!separator) return all
    const next = matchAt(NEXT_STRENGTH, text, end + separator[0].length)
    if (!next) return all
    // A misread second strength: the first one alone would be incomplete.
    if (hasZeroAmount(next)) return asRead(text)
    const longer = all + JOINED[separator[1].toLowerCase()] + tidyStrength(next)
    if (longer.length > STRENGTH_MAX) return all
    all = longer
    end = next.index + next[0].length
  }
}

function strengthOf(text: string): string {
  const fixed = fixStrengthNumbers(text).replace(MISREAD_ML, '$1ml')
  const found = firstStrength(fixed)
  return (found ? withFollowing(fixed, found) : asRead(fixed)).slice(0, STRENGTH_MAX)
}

/** The field's value for what was read, or null when there is nothing useful: then nothing is proposed. */
export function parseReading(target: Target, read: string): Reading | null {
  const text = read.replace(/\s+/g, ' ').trim()
  if (!trimToken(text)) return null
  if (target === 'name') return TWO_OF_NAME.test(text) ? { target, text: trimToken(text).slice(0, NAME_MAX) } : null
  if (target === 'strength') return { target, text: strengthOf(text) }
  const expires = findExpiry(text)
  return expires ? { target, text, expires } : null
}
