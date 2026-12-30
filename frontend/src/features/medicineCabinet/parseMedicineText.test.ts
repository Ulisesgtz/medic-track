import { describe, expect, it } from 'vitest'
import { firstStrength, fixStrengthNumbers, matchKnown, parseExpiry, tidyStrength, tokenLines, trimToken } from './parseMedicineText'

/** The first strength of a text as it is written in the field. */
function strengthIn(text: string): string | undefined {
  const found = firstStrength(fixStrengthNumbers(text))
  return found ? tidyStrength(found) : undefined
}

/** The known name that shows in a text, each of its lines as a line of words. */
const knownIn = (text: string, known: string[]) => matchKnown(tokenLines(text.split('\n').flatMap((l, line) => l.split(' ').map((word) => ({ text: word, line })))), known)

describe('parseExpiry (specs/062 R4)', () => {
  it('understands the usual date shapes after CAD, EXP or Vence, and none without them', () => {
    expect(parseExpiry('CAD: 03/2027')).toEqual({ year: 2027, month: 3, day: null })
    expect(parseExpiry('EXP 12/08/2026')).toEqual({ year: 2026, month: 8, day: 12 })
    expect(parseExpiry('Cad. ENE 2028')).toEqual({ year: 2028, month: 1, day: null })
    expect(parseExpiry('Vence: 3 sep 2027')).toEqual({ year: 2027, month: 9, day: 3 })
    expect(parseExpiry('Caducidad 2027-06')).toEqual({ year: 2027, month: 6, day: null })
    expect(parseExpiry('EXP 11-26')).toEqual({ year: 2026, month: 11, day: null })
    expect(parseExpiry('EXP JUN/27')).toEqual({ year: 2027, month: 6, day: null })
    for (const text of ['03/2027', 'CAD 31/02/2027', 'CAD 13/2027', 'CAD pronto']) expect(parseExpiry(text)).toBeUndefined()
    // A word that only starts like one (expectorante) does not hide the real date.
    expect(parseExpiry('AMBROXOL EXPECTORANTE\nJarabe\nCAD 03/2027')).toEqual({ year: 2027, month: 3, day: null })
    expect(parseExpiry('EXP lote 7\nCAD 05/2028')).toEqual({ year: 2028, month: 5, day: null })
  })
})

describe('the strength with its units', () => {
  it('reads them', () => {
    expect(strengthIn('Paracetamol 500mg tabletas')).toBe('500 mg')
    expect(strengthIn('Vitamina D 400 UI')).toBe('400 UI')
    expect(strengthIn('Amoxicilina 250 MG / 5 ML')).toBe('250 mg/5 ml')
    expect(strengthIn('Pomada de óxido de zinc')).toBeUndefined()
  })
})

describe('matchKnown (bugfix/081)', () => {
  it('symbols at the edges of a word do not count', () => {
    expect(trimToken('«TEMPRA®»')).toBe('TEMPRA')
    expect(knownIn('TEMPRA® (500)', ['Tempra'])).toBe('Tempra')
    expect(tokenLines([{ text: '—', line: 0 }])).toEqual([])
  })

  it('compares without case or accents, by whole name, by every word and by closeness', () => {
    expect(knownIn('IBUPROFÉNO', ['Ibuprofeno'])).toBe('Ibuprofeno')
    expect(knownIn('Paracetamol\nlote\nInfantil', ['Paracetamol infantil'])).toBe('Paracetamol infantil')
    expect(knownIn('PARACETAMOL INFANTIL', ['Paracetamol Infantil'])).toBe('Paracetamol Infantil')
    expect(knownIn('Ibuprofenc', ['Ibuprofeno'])).toBe('Ibuprofeno')
    expect(knownIn('Tenpra', ['Tempra'])).toBe('Tempra')
    // Too different, too short, or two edits on a short name: not the same.
    expect(knownIn('Amoxicilina', ['Ibuprofeno'])).toBeUndefined()
    expect(knownIn('Zinc CAD', ['Zin', ' '])).toBeUndefined()
    expect(knownIn('Tenpro', ['Tempra'])).toBeUndefined()
  })

  it('the closest known name wins, then the longest', () => {
    expect(knownIn('Tempra Forte', ['Tempra', 'Tempra Forte'])).toBe('Tempra Forte')
    expect(knownIn('Tenpra', ['Tempro', 'Tempra'])).toBe('Tempra')
  })
})

// A wrong strength is worse than none: a number whose beginning the engine lost is not proposed.
describe('strength with a badly read number', () => {
  it.each([
    ['O.5 mg', '0.5 mg'],
    ['o,5 mg', '0,5 mg'],
    ['Q.5 mg', '0.5 mg'],
    ['1O mg', '10 mg'],
    ['5Omg', '50 mg'],
    ['1OO mg', '100 mg'],
    ['2O5 mg', '205 mg'],
    ['.5 mg', '0.5 mg'],
    ['Solución .5 mg', '0.5 mg'],
    ['Dosis (5 mg)', '5 mg'],
    ['Dosis:5 mg', '5 mg'],
    ['Zinc, 5 mg', '5 mg'],
    ['B12 100 mg', '100 mg'],
  ])('%s -> %s', (read, expected) => {
    expect(strengthIn(read)).toBe(expected)
  })

  it.each(['D.5 mg', 'l0 mg', 'E5 mg', 'OOO mg', 'LO mg', 'O mg', '0 mg', '00 mg', '0.0 mg', '5 mg/0 ml', 'D.5 mg y 10 mg', '0 mg y 10 mg'])('proposes no strength for %s', (read) => {
    expect(strengthIn(read)).toBeUndefined()
  })
})
