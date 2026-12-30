import { describe, it, expect } from 'vitest'
import { parseReading } from './parseReading'

const date = (year: number, month: number, day: number | null = null) => ({ year, month, day })

describe('parseReading: name', () => {
  it('takes the symbols off the ends and keeps the capitals of the box', () => {
    expect(parseReading('name', '«TEMPRA®')).toEqual({ target: 'name', text: 'TEMPRA' })
    expect(parseReading('name', '  Motrin \n  Infantil. ')).toEqual({ target: 'name', text: 'Motrin Infantil' })
  })

  it('cuts at 120 characters', () => {
    expect(parseReading('name', 'a'.repeat(130))?.text).toHaveLength(120)
  })
})

describe('parseReading: a name needs two letters or digits', () => {
  it('a lone mark is what a blank zone reads as: nothing is proposed', () => {
    for (const read of ['o', 'O.', '«l»', '7', '- a -']) expect(parseReading('name', read)).toBeNull()
  })

  it('two are enough', () => {
    for (const read of ['B6', 'K-1', 'o o', 'Ñu']) expect(parseReading('name', read)).not.toBeNull()
  })
})

describe('parseReading: strength', () => {
  it.each([
    ['160 mg/5 mI', '160 mg/5 ml'],
    ['160mg / 5 mi', '160 mg/5 ml'],
    ['120 m1', '120 ml'],
    ['Paracetamol 500 MG tabletas', '500 mg'],
    ['500', '500'],
    ['«500».', '500'],
  ])('%s -> %s', (read, expected) => {
    expect(parseReading('strength', read)).toEqual({ target: 'strength', text: expected })
  })

  // A box with two active ingredients prints both, one next to the other: they are copied, never added or converted.
  it.each([
    ['10 mg, 20 mg', '10 mg, 20 mg'],
    ['0.5 mg , 2.5 mg / 2.5 mL', '0.5 mg, 2.5 mg/2.5 ml'],
    ['0,5 mg; 2,5 mg', '0,5 mg; 2,5 mg'],
    ['125 mg/5 mg', '125 mg/5 mg'],
    ['5 mg + 10 mg', '5 mg + 10 mg'],
    ['5MG+10MG', '5 mg + 10 mg'],
    ['5 mg y 10 mg', '5 mg y 10 mg'],
    ['5 mg Y 10 mg', '5 mg y 10 mg'],
    ['80 mg/12.5 mg/5 ml', '80 mg/12.5 mg/5 ml'],
    ['10 mg, 5 mI + 2 m1', '10 mg, 5 ml + 2 ml'],
    ['Tabletas 10 mg, 20 mg caja', '10 mg, 20 mg'],
    ['100 mg 120 ml', '100 mg'],
    ['10 mg, 20 tabletas', '10 mg'],
    ['10 mg y contiene 20 mg', '10 mg'],
    ['10 mg,, 20 mg', '10 mg'],
  ])('several: %s -> %s', (read, expected) => {
    expect(parseReading('strength', read)).toEqual({ target: 'strength', text: expected })
  })

  it('leaves out a strength that does not fit in 60 characters, instead of cutting it', () => {
    const seven = Array(7).fill('100 mg').join(', ') // 54 characters
    expect(parseReading('strength', `${seven}, 200 mg`)?.text).toBe(seven)
    expect(parseReading('strength', `${seven}, 5 g, 200 mg`)?.text).toBe(`${seven}, 5 g`)
  })

  it.each([
    ['O.5 mg', '0.5 mg'],
    ['1O mI', '10 ml'],
    ['.5 mg', '0.5 mg'],
    ['O.5 mg, 2.5 mg/2.5 ml', '0.5 mg, 2.5 mg/2.5 ml'],
    ['10 mg, 2O mg', '10 mg, 20 mg'],
    ['10 mg y5 mg', '10 mg y 5 mg'],
  ])('repairs a misread zero: %s -> %s', (read, expected) => {
    expect(parseReading('strength', read)?.text).toBe(expected)
  })

  // Not a strength: the text is left as it was read, for the parent to correct.
  it.each(['D.5 mg', 'l0 mg', 'E5 mg', '0 mg', 'LO mg', 'D.5 mg, 10 mg'])('keeps what was read for %s', (read) => {
    expect(parseReading('strength', read)?.text).toBe(read)
  })

  it('only turns mi into ml after a number', () => {
    expect(parseReading('strength', 'mi dosis')?.text).toBe('mi dosis')
    expect(parseReading('strength', '2 mil')?.text).toBe('2 mil')
  })

  it('cuts at 60 characters', () => {
    expect(parseReading('strength', 'b'.repeat(70))?.text).toHaveLength(60)
  })
})

describe('parseReading: expires', () => {
  it.each([
    ['03/27', date(2027, 3)],
    ['EXP 08 2028', date(2028, 8)],
    ['12/03/2027', date(2027, 3, 12)],
    ['12 03 2027', date(2027, 3, 12)],
    ['CAD MAR 27', date(2027, 3)],
    ['vence: 12MAR2027', date(2027, 3, 12)],
    ['EXP.11/2027', date(2027, 11)],
    ['03 / 27', date(2027, 3)],
    ['2028 08', date(2028, 8)],
    ['Lote 4471 08 2028', date(2028, 8)],
    ['FAB 01/25 CAD 03/27', date(2027, 3)],
    ['45/99 y luego 03/27', date(2027, 3)],
  ])('%s', (read, expires) => {
    expect(parseReading('expires', read)?.expires).toEqual(expires)
  })

  it('keeps the text that was read, to correct it', () => {
    expect(parseReading('expires', ' EXP 08 2028 ')).toEqual({ target: 'expires', text: 'EXP 08 2028', expires: date(2028, 8) })
  })

  it.each(['LOTE 4471', '45/99', '45/03/2027', 'Caducidad', '31/02/2027'])('proposes nothing for %s', (read) => {
    expect(parseReading('expires', read)).toBeNull()
  })
})

describe('parseReading: nothing useful', () => {
  it.each(['name', 'strength', 'expires'] as const)('%s: empty or only symbols', (target) => {
    expect(parseReading(target, '')).toBeNull()
    expect(parseReading(target, ' «®» -- ')).toBeNull()
  })
})

describe('parseReading: a number that lost its beginning', () => {
  it.each([
    ['(.5 mg)', '0.5 mg'],
    ['«.5 mg»', '0.5 mg'],
    ['..... 10 mg', '10 mg'],
    ['Ketorolaco .....10 mg', '10 mg'],
    ['10 mg ,20 mg', '10 mg, 20 mg'],
  ])('%s → %s', (read, expected) => {
    expect(parseReading('strength', read)?.text).toBe(expected)
  })

  it('a comma before the number: the text as read, never the cut number alone', () => {
    expect(parseReading('strength', ',5 mg')?.text).toBe(',5 mg')
  })

  it('a second strength of zero: the text as read, not only the first one', () => {
    expect(parseReading('strength', '10 mg, 0 mg')?.text).toBe('10 mg, 0 mg')
  })
})
