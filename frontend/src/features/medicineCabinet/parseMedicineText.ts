import type { DetectedWord } from './boxReader/types'
import { fold } from './cabinetForm'
import type { Expires } from './types'

// specs/062 research R4 and specs/113: what printed text says as a strength or an expiry date, and which name the family already
// wrote shows among the words read. Pure; it only copies (Principio I).

const MONTH_WORDS: Record<string, number> = {
  ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12,
}

/** 160 mg/5 ml, 500 mg, 0.5 g, 100 UI… (the first one on the box). */
export const STRENGTH = /(\d+(?:[.,]\d+)?)\s*(mg|mcg|µg|g|ml|ui|%)(?:\s*\/\s*(\d+(?:[.,]\d+)?)\s*(ml|g|mg))?(?![a-z])/i

/** A zero read as a letter: «O.5», or one stuck to a number («1O mg», «5Omg»). */
const LONE_ZERO = /(?<![\p{L}\p{N}])[OoQ](?=[.,]\d)/gu
const ZEROS_AFTER_DIGIT = /(?<=\d)[Oo]+(?=\d|\s*(?:mg|mcg|µg|ml|mi|m1|g|ui|%)(?![a-z]))/gi
/** A decimal printed without its zero («.5 mg», «(.5 mg)»); a row of dots is a leader, not a decimal point. */
const BARE_POINT = /(?<![\p{L}\p{N}.])\.(?=\d)/gu
/** What stands before a number that lost its beginning («D.5», «l0», «,5»). */
const CUT_START = /(?:\p{L}[.,]?|(?<![.,])[.,])$/u

/** The text with the numbers of a strength repaired where the mix-up is certain. */
export function fixStrengthNumbers(text: string): string {
  return text.replace(LONE_ZERO, '0').replace(ZEROS_AFTER_DIGIT, (zeros) => '0'.repeat(zeros.length)).replace(BARE_POINT, '0.')
}

const isZero = (amount: string | undefined) => amount !== undefined && Number(amount.replace(',', '.')) === 0

export const hasZeroAmount = (m: RegExpMatchArray) => isZero(m[1]) || isZero(m[3])

/**
 * The first strength of the text, or null. When the first candidate is not one (cut number, zero) no later one is taken:
 * it would be an incomplete strength, and a wrong one is worse than none.
 */
export function firstStrength(text: string): RegExpMatchArray | null {
  const found = text.match(STRENGTH)
  if (!found || hasZeroAmount(found) || CUT_START.test(text.slice(0, found.index))) return null
  return found
}

/** The words a box puts before its expiry date. A date with none of them is never guessed. */
const EXPIRY_WORD = /\b(?:cad(?:ucidad|uca)?|exp(?:ira|iry|iration)?|vence|venc(?:imiento)?|vto)\b\.?\s*[:.]?\s*/gi

const fullYear = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y))

function validDate(year: number, month: number, day: number | null): Expires | undefined {
  if (year < 2000 || year > 2100 || month < 1 || month > 12) return undefined
  if (day !== null) {
    const d = new Date(Date.UTC(year, month - 1, day))
    if (d.getUTCMonth() !== month - 1) return undefined
  }
  return { year, month, day }
}

/** Every expiry word of the text, in order: the first one followed by a date wins (a word without one doesn't hide the next). */
export function parseExpiry(text: string): Expires | undefined {
  for (const m of text.matchAll(EXPIRY_WORD)) {
    const found = dateAt(text.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 24).toLowerCase())
    if (found) return found
  }
  return undefined
}

export function dateAt(rest: string): Expires | undefined {
  let m = rest.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/)
  if (m) return validDate(fullYear(m[3]), Number(m[2]), Number(m[1]))
  m = rest.match(/^(\d{1,2})[/.-](\d{4}|\d{2})\b/)
  if (m) return validDate(fullYear(m[2]), Number(m[1]), null)
  m = rest.match(/^(\d{4})[/.-](\d{1,2})\b/)
  if (m) return validDate(Number(m[1]), Number(m[2]), null)
  m = rest.match(/^(?:(\d{1,2})\s*)?([a-z]{3})[a-z]*\.?[\s/.-]*(\d{4}|\d{2})\b/)
  if (m && MONTH_WORDS[m[2]]) return validDate(fullYear(m[3]), MONTH_WORDS[m[2]], m[1] ? Number(m[1]) : null)
  return undefined
}

export function tidyStrength(m: RegExpMatchArray): string {
  const unit = (u: string) => (u.toLowerCase() === 'ui' ? 'UI' : u.toLowerCase())
  const first = `${m[1]} ${unit(m[2])}`
  return m[3] ? `${first}/${m[3]} ${unit(m[4])}` : first
}

// A name the family already wrote shows in the box when a line's words (1-4 together) equal it without case or accents, or differ
// by at most tolerance(length) edits (length < 5: 0, 5-8: 1, 9+: 2), or every word of a name of several words is present.
const MAX_NAME_WORDS = 4

const squash = (t: string) => fold(t).replace(/[^a-z0-9]/g, '')
/** Trims the symbols at both ends of a token («TEMPRA®», «(Zinc)»). */
export const trimToken = (t: string) => t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')

function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[b.length]
}

const tolerance = (len: number) => (len < 5 ? 0 : len < 9 ? 1 : 2)

/** The lines of tokens the known names are compared against. */
export function tokenLines(words: Pick<DetectedWord, 'text' | 'line'>[]): string[][] {
  const byLine = new Map<number, string[]>()
  for (const w of words) {
    const t = trimToken(w.text)
    if (t) byLine.set(w.line, [...(byLine.get(w.line) ?? []), t])
  }
  return [...byLine.values()]
}

/** The known name the reading looks like (the closest, then the longest), as it was saved. */
export function matchKnown(lines: string[][], known: string[]): string | undefined {
  const squashed = lines.map((l) => l.map(squash))
  const allTokens = new Set(squashed.flat())
  let best: { name: string; dist: number; len: number } | undefined
  const offer = (name: string, dist: number, len: number) => {
    if (!best || dist < best.dist || (dist === best.dist && len > best.len)) best = { name, dist, len }
  }
  for (const name of known) {
    const target = squash(name)
    if (target.length < 4) continue
    const parts = fold(name).split(/\s+/).map(squash).filter(Boolean)
    if (parts.length > 1 && parts.every((p) => p.length >= 3 && allTokens.has(p))) offer(name, 0, target.length)
    const tol = tolerance(target.length)
    for (const line of squashed) {
      for (let start = 0; start < line.length; start++) {
        let joined = ''
        for (let end = start; end < Math.min(line.length, start + MAX_NAME_WORDS); end++) {
          joined += line[end]
          if (joined.length < 4 || Math.abs(joined.length - target.length) > tol) continue
          const d = distance(joined, target)
          if (d <= tol) offer(name, d, target.length)
        }
      }
    }
  }
  return best?.name
}
