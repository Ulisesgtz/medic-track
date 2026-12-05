import { describe, expect, it } from 'vitest'
import { EMPTY_VALUES, errorsFromServer, isDialable, isDirty, mapsQuery, mapsTarget, toInput, validate, valuesOf, type DoctorValues } from './doctorForm'
import { DOCTORS } from './doctorsText'
import { doctor } from './doctors.test-utils'

const filled = (over: Partial<DoctorValues> = {}): DoctorValues => ({ ...EMPTY_VALUES, name: 'Dra. Laura Méndez', ...over })

describe('isDialable', () => {
  it.each(['33 1234 5678', '+52 (33) 1234-5678', '3312345678', '33.1234.5678'])('accepts %s', (n) => expect(isDialable(n)).toBe(true))
  it.each(['33 12', 'abc', '33 1234 5678 ext 3', '++5233123456', '33+12345678', '1234567890123456', ''])('rejects %s', (n) => expect(isDialable(n)).toBe(false))
})

describe('validate', () => {
  it('only the name is required', () => {
    expect(validate(filled())).toEqual({})
    expect(validate(filled({ name: '   ' }))).toEqual({ name: DOCTORS.errorName })
  })

  it('checks the lengths with the server’s limits', () => {
    expect(validate(filled({ name: 'a'.repeat(201) })).name).toBe(DOCTORS.errorTooLong)
    expect(validate(filled({ name: 'a'.repeat(200) }))).toEqual({})
    const long = validate(filled({ specialty: 'a'.repeat(81), place: 'a'.repeat(201), address: 'a'.repeat(301), note: 'a'.repeat(501) }))
    expect(Object.keys(long).sort()).toEqual(['address', 'note', 'place', 'specialty'])
  })

  it('checks each phone and its label, ignoring a row left empty', () => {
    expect(validate(filled({ phones: [{ number: '', label: '' }] }))).toEqual({})
    expect(validate(filled({ phones: [{ number: '33 12', label: 'Consultorio' }, { number: '33 1234 5678', label: 'a'.repeat(31) }] }))).toEqual({
      phone0: DOCTORS.errorPhone,
      phone1Label: DOCTORS.errorTooLong,
    })
    expect(validate(filled({ phones: [{ number: '', label: 'Celular' }] }))).toEqual({ phone0: DOCTORS.errorPhone })
    expect(validate(filled({ phones: [{ number: '3'.repeat(31), label: '' }] }))).toEqual({ phone0: DOCTORS.errorPhone })
  })

  it('accepts only https links for Maps', () => {
    expect(validate(filled({ mapsUrl: 'https://maps.app.goo.gl/abc' }))).toEqual({})
    expect(validate(filled({ mapsUrl: 'http://maps.app.goo.gl/abc' }))).toEqual({ mapsUrl: DOCTORS.errorMapsUrl })
    expect(validate(filled({ mapsUrl: 'javascript:alert(1)' }))).toEqual({ mapsUrl: DOCTORS.errorMapsUrl })
    expect(validate(filled({ mapsUrl: `https://x.com/${'a'.repeat(500)}` }))).toEqual({ mapsUrl: DOCTORS.errorMapsUrl })
  })
})

describe('toInput and isDirty', () => {
  it('trims the texts and drops the empty phone rows', () => {
    const input = toInput(
      filled({ name: ' Dra. Laura ', specialty: ' Pediatra ', phones: [{ number: ' 33 1234 5678 ', label: ' Consultorio ' }, { number: ' ', label: '' }], note: ' n ' }),
    )
    expect(input).toEqual({
      name: 'Dra. Laura',
      specialty: 'Pediatra',
      phones: [{ number: '33 1234 5678', label: 'Consultorio' }],
      place: '',
      address: '',
      mapsUrl: '',
      note: 'n',
    })
  })

  it('is dirty only when something differs from the start', () => {
    const start = filled()
    expect(isDirty(start, start)).toBe(false)
    expect(isDirty({ ...start, name: ' Dra. Laura Méndez ' }, start)).toBe(false)
    expect(isDirty({ ...start, note: 'x' }, start)).toBe(true)
  })

  it('a phone label typed without its number is something to lose; blank rows and spaces are not', () => {
    const start = filled()
    expect(isDirty({ ...start, phones: [...start.phones, { number: '', label: 'Celular' }] }, start)).toBe(true)
    expect(isDirty({ ...start, phones: [...start.phones, { number: '', label: '   ' }] }, start)).toBe(false)
    expect(isDirty({ ...start, phones: [...start.phones, { number: '  ', label: '' }] }, start)).toBe(false)
    expect(isDirty({ ...start, phones: [{ ...start.phones[0], label: 'Otra' }] }, start)).toBe(true)
  })
})

describe('valuesOf', () => {
  it('starts the form from a saved doctor with null texts as empty ones and at least one phone row', () => {
    const v = valuesOf(doctor({ specialty: null, place: null, phones: [] }))
    expect(v).toMatchObject({ specialty: '', place: '', address: '', mapsUrl: '', note: '', phones: [{ number: '', label: '' }] })
    expect(valuesOf(doctor({ phones: [{ number: '1234567', label: null }] })).phones).toEqual([{ number: '1234567', label: '' }])
  })
})

describe('errorsFromServer', () => {
  it('maps the codes of the server to the form fields without repeating any value', () => {
    expect(
      errorsFromServer([
        { field: 'name', message: 'required' },
        { field: 'phones[0].number', message: 'invalid' },
        { field: 'phones[1].label', message: 'too_long' },
        { field: 'mapsUrl', message: 'invalid' },
        { field: 'note', message: 'too_long' },
        { field: 'phones', message: 'too_long' },
        { field: 'somethingElse', message: 'x' },
        { field: 'constructor', message: 'x' },
      ]),
    ).toEqual({
      name: DOCTORS.errorName,
      phone0: DOCTORS.errorPhone,
      phone1Label: DOCTORS.errorTooLong,
      mapsUrl: DOCTORS.errorMapsUrl,
      note: DOCTORS.errorTooLong,
      phone1: DOCTORS.errorTooLong,
    })
    expect(errorsFromServer([{ field: 'name', message: 'too_long' }]).name).toBe(DOCTORS.errorTooLong)
  })
})

describe('maps', () => {
  it('searches the name, the place and the address the parent wrote', () => {
    expect(mapsQuery({ name: 'Dra. Laura', place: ' Hospital Ángeles ', address: '' })).toBe('Dra. Laura, Hospital Ángeles')
    expect(mapsQuery({ name: '', place: '', address: '' })).toBe('')
  })

  it('opens the saved link, else a search of the place and the address, else nothing', () => {
    const search = (q: string) => `search:${q}`
    expect(mapsTarget({ mapsUrl: ' https://maps.app.goo.gl/x ', place: 'p', address: 'a' }, search)).toBe('https://maps.app.goo.gl/x')
    expect(mapsTarget({ mapsUrl: null, place: 'Hospital', address: 'Av. Patria' }, search)).toBe('search:Hospital, Av. Patria')
    expect(mapsTarget({ mapsUrl: null, place: null, address: ' ' }, search)).toBeNull()
  })
})
