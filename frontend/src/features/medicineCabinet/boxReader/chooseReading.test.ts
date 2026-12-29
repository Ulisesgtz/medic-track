import { describe, expect, it } from 'vitest'
import { chooseReading } from './chooseReading'

const read = (text: string, confidence: number) => ({ text, confidence })

describe('chooseReading', () => {
  it('takes the value most readings agree on, whatever the spaces and capitals', () => {
    expect(chooseReading('name', [read('Tempra', 95), read('TEMPRA', 40), read('Tempr a', 60)])).toEqual({ target: 'name', text: 'Tempra' })
    expect(chooseReading('name', [read('Motrn', 99), read('Motrin', 50), read('MOTRIN ', 70)])?.text).toBe('MOTRIN')
  })

  it('breaks a tie with the surest reading', () => {
    expect(chooseReading('name', [read('Aspirlna', 70), read('Aspirina', 90), read('Aspinna', 80)])?.text).toBe('Aspirina')
    expect(chooseReading('name', [read('a1', 80), read('b2', 80)])?.text).toBe('a1')
  })

  it('compares the strength that would be proposed', () => {
    expect(chooseReading('strength', [read('500 mg:', 30), read('590 mg', 90), read('500mg', 40)])?.text).toBe('500 mg')
  })

  it('compares dates by month, year and day, not by their writing', () => {
    const found = chooseReading('expires', [read('CAD 08/27', 95), read('CAD 03/27', 60), read('VTO MAR 2027', 50)])
    expect(found).toEqual({ target: 'expires', text: 'CAD 03/27', expires: { year: 2027, month: 3, day: null } })
    expect(chooseReading('expires', [read('12/03/27', 50), read('03/27', 90)])?.expires?.day).toBeNull()
  })

  it('does not count readings with nothing useful', () => {
    expect(chooseReading('expires', [read('LOTE 4471', 99), read('', 99), read('03/27', 10)])?.text).toBe('03/27')
    expect(chooseReading('name', [read('', 90), read('«»', 90)])).toBeNull()
    expect(chooseReading('name', [])).toBeNull()
  })
})
