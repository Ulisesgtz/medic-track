import { describe, expect, it } from 'vitest'
import { blankValues, clockOf, dayOf, instantOf, isDirty, parseTemperature, serverErrors, toInput, validate, valuesOf } from './illnessForm'
import type { IllnessEntry } from './types'

const now = new Date(2026, 11, 3, 3, 10)

function entry(over: Partial<IllnessEntry> = {}): IllnessEntry {
  return {
    id: 'e1', recordedAt: new Date(2026, 11, 3, 3, 10).toISOString(), utcOffsetMinutes: -360, temperature: 38.5, measureSite: 'axillary',
    symptoms: [{ code: 'cough', name: 'Tos' }], note: 'vomitó una vez', consultation: { id: 'c1', doctorName: 'Dra. Pérez', date: '2026-12-02' },
    createdByName: 'Ana', createdAt: '2026-12-03T09:11:00Z', correctedByName: null, correctedAt: null, version: 1, canEdit: true, ...over,
  }
}

describe('illnessForm', () => {
  it('starts with now and nothing else', () => {
    const v = blankValues(now)
    expect(v).toEqual({ date: '2026-12-03', time: '03:10', temperature: '', site: '', symptoms: [], note: '', consultationId: '' })
    expect(dayOf(now)).toBe('2026-12-03')
    expect(clockOf(now)).toBe('03:10')
    expect(blankValues().date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('reads a temperature with a comma or a point, one decimal at most', () => {
    expect(parseTemperature('38,5')).toBe(38.5)
    expect(parseTemperature(' 38.5 ')).toBe(38.5)
    expect(parseTemperature('38')).toBe(38)
    expect(parseTemperature('')).toBeNull()
    expect(parseTemperature('3.85')).toBeNaN()
    expect(parseTemperature('abc')).toBeNaN()
  })

  it('asks for at least one thing', () => {
    expect(validate(blankValues(now), now).entry).toBe('Anota la temperatura, un síntoma o una nota.')
    expect(validate({ ...blankValues(now), note: 'x' }, now)).toEqual({})
    expect(validate({ ...blankValues(now), symptoms: ['cough'] }, now)).toEqual({})
    expect(validate({ ...blankValues(now), temperature: '38,5' }, now)).toEqual({})
  })

  it('checks the capture of the temperature, not a threshold', () => {
    for (const t of ['385', '3.85', '29.9', '45.1', 'x']) {
      expect(validate({ ...blankValues(now), temperature: t }, now).temperature).toBe('Escribe la temperatura en °C con un decimal, entre 30.0 y 45.0.')
    }
    expect(validate({ ...blankValues(now), temperature: '45' }, now).temperature).toBeUndefined()
    expect(validate({ ...blankValues(now), temperature: '30' }, now).temperature).toBeUndefined()
  })

  it('checks the hour: missing, future, before the birth', () => {
    const base = { ...blankValues(now), note: 'x' }
    expect(validate({ ...base, time: '' }, now).recordedAt).toBe('Escribe la fecha y la hora.')
    expect(validate({ ...base, date: '', time: '03:10' }, now).recordedAt).toBe('Escribe la fecha y la hora.')
    expect(validate({ ...base, time: '03:20' }, now).recordedAt).toBe('La hora no puede ser posterior a ahora.')
    expect(validate({ ...base, time: '03:14' }, now).recordedAt).toBeUndefined()
    expect(validate({ ...base, date: '2020-01-01' }, now, { date: '2024-05-01', name: 'Mateo' }).recordedAt).toBe('La fecha no puede ser anterior al nacimiento de Mateo.')
    expect(validate({ ...base, date: '2020-01-01' }, now, { date: '2024-05-01', name: '' }).recordedAt).toBe('La fecha no puede ser anterior al nacimiento.')
    expect(validate(base, now, { date: '2024-05-01', name: 'Mateo' })).toEqual({})
  })

  it('allows exactly five minutes of a fast clock and a day that is the very day of the birth', () => {
    const base = { ...blankValues(now), note: 'x' }
    expect(validate({ ...base, time: '03:15' }, now).recordedAt).toBeUndefined()
    expect(validate({ ...base, time: '03:16' }, now).recordedAt).toBe('La hora no puede ser posterior a ahora.')
    expect(validate(base, now, { date: base.date, name: 'Mateo' }).recordedAt).toBeUndefined()
  })

  it('counts the note in characters', () => {
    expect(validate({ ...blankValues(now), note: 'á'.repeat(501) }, now).note).toBe('La nota puede tener hasta 500 caracteres.')
    expect(validate({ ...blankValues(now), note: 'á'.repeat(500) }, now).note).toBeUndefined()
  })

  it('builds the body with the device’s zone and the place only with a temperature', () => {
    const body = toInput({ ...blankValues(now), temperature: '38,5', site: 'oral', symptoms: ['cough'], note: ' vomitó ', consultationId: 'c1' })
    expect(body).toEqual({
      recordedAt: new Date(2026, 11, 3, 3, 10).toISOString(),
      utcOffsetMinutes: -new Date(2026, 11, 3, 3, 10).getTimezoneOffset(),
      temperature: 38.5, measureSite: 'oral', symptomCodes: ['cough'], note: 'vomitó', consultationId: 'c1',
    })
    const noTemp = toInput({ ...blankValues(now), site: 'oral', note: 'x' }, 3)
    expect(noTemp.temperature).toBeNull()
    expect(noTemp.measureSite).toBeNull()
    expect(noTemp.consultationId).toBeNull()
    expect(noTemp.expectedVersion).toBe(3)
    expect(toInput({ ...blankValues(now), date: '', note: 'x' }).recordedAt).toMatch(/Z$/)
    expect(instantOf({ ...blankValues(now), time: '3:10' })).toBeNull()
  })

  it('reads a saved entry back and knows when something changed', () => {
    const v = valuesOf(entry())
    expect(v).toEqual({ date: '2026-12-03', time: '03:10', temperature: '38.5', site: 'axillary', symptoms: ['cough'], note: 'vomitó una vez', consultationId: 'c1' })
    expect(isDirty(v, v)).toBe(false)
    expect(isDirty({ ...v, note: 'otra' }, v)).toBe(true)
    const bare = valuesOf(entry({ temperature: null, measureSite: null, note: null, consultation: null, symptoms: [] }))
    expect(bare).toMatchObject({ temperature: '', site: '', note: '', consultationId: '', symptoms: [] })
  })

  it('words the server’s field errors', () => {
    const errors = serverErrors(
      [
        { field: 'entry', message: 'empty' },
        { field: 'recordedAt', message: 'future' },
        { field: 'temperature', message: 'out_of_range' },
        { field: 'note', message: 'too_long' },
        { field: 'measureSite', message: 'invalid' },
        { field: 'consultationId', message: 'invalid' },
        { field: 'other', message: 'x' },
      ],
      'Mateo',
    )
    expect(Object.keys(errors).sort()).toEqual(['consultationId', 'entry', 'note', 'recordedAt', 'site', 'temperature'])
    expect(serverErrors([{ field: 'recordedAt', message: 'before_birth' }], 'Mateo').recordedAt).toContain('Mateo')
    expect(serverErrors([{ field: 'recordedAt', message: 'before_birth' }]).recordedAt).toBe('La fecha no puede ser anterior al nacimiento.')
    expect(serverErrors([{ field: 'recordedAt', message: 'invalid' }]).recordedAt).toBe('Escribe la fecha y la hora.')
    expect(serverErrors(undefined)).toEqual({})
  })
})
