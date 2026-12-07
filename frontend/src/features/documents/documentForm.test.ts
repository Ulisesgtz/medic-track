import { describe, expect, it } from 'vitest'
import { blankValues, isDirty, serverErrors, toInput, validate, type FormValues } from './documentForm'
import { DOCS } from './documentText'

const today = new Date(2026, 11, 7)
const file = { uploadId: 'u1', kind: 'jpeg' as const, name: 'a.jpg', size: 10 }
const filled = (over: Partial<FormValues> = {}): FormValues => ({ ...blankValues(today), title: 'Hemograma', type: 'lab_test', files: [file], ...over })

describe('documentForm', () => {
  it('starts with today and nothing else', () => {
    expect(blankValues(today)).toEqual({ title: '', type: '', studyDate: '2026-12-07', place: '', note: '', files: [], links: [] })
  })

  it('asks for a title, a type and at least one attachment', () => {
    expect(validate(blankValues(today), today)).toEqual({ title: DOCS.titleRequired, type: DOCS.typeRequired, attachments: DOCS.noAttachments })
  })

  it('accepts a file or a link as the attachment', () => {
    expect(validate(filled(), today)).toEqual({})
    expect(validate(filled({ files: [], links: [{ url: 'https://lab.example/r', name: '' }] }), today)).toEqual({})
  })

  it('refuses a future date and one before the birth', () => {
    expect(validate(filled({ studyDate: '2026-12-08' }), today).studyDate).toBe(DOCS.dateFuture('2026-12-07'))
    expect(validate(filled({ studyDate: '2020-01-01' }), today, '2021-01-01', 'Ana').studyDate).toBe(DOCS.dateBeforeBirth('Ana', '2021-01-01'))
    expect(validate(filled({ studyDate: '2021-01-01' }), today, '2021-01-01', 'Ana').studyDate).toBeUndefined()
    expect(validate(filled({ studyDate: '2020-01-01' }), today, undefined).studyDate).toBeUndefined()
    expect(validate(filled({ studyDate: '2020-01-01' }), today, '2021-01-01').studyDate).toBe(DOCS.dateBeforeBirth('', '2021-01-01'))
  })

  it('flags each invalid link by its position', () => {
    const errors = validate(filled({ links: [{ url: 'https://ok.example', name: '' }, { url: 'http://no.example', name: '' }, { url: 'javascript:alert(1)', name: '' }] }), today)
    expect(errors.links).toEqual({ 1: DOCS.linkInvalid, 2: DOCS.linkInvalid })
  })

  it('sends empty optional fields as null and trims', () => {
    const input = toInput(filled({ title: '  Hemograma ', links: [{ url: ' https://lab.example/r ', name: '  ' }, { url: 'https://b.example', name: ' Rx ' }], place: ' ', note: ' x ' }))
    expect(input).toEqual({
      title: 'Hemograma', type: 'lab_test', studyDate: '2026-12-07', place: null, note: 'x', uploads: ['u1'],
      links: [{ url: 'https://lab.example/r', name: null }, { url: 'https://b.example', name: 'Rx' }],
    })
  })

  it('knows when something changed', () => {
    const a = blankValues(today)
    expect(isDirty(a, a)).toBe(false)
    expect(isDirty({ ...a, title: 'x' }, a)).toBe(true)
  })
})

describe('serverErrors', () => {
  const values = filled({ links: [{ url: 'https://ok.example', name: '' }, { url: 'http://no.example', name: '' }] })
  it('puts each code under its own field in the form words', () => {
    const errors = serverErrors(
      [
        { field: 'title', message: 'required' },
        { field: 'type', message: 'invalid' },
        { field: 'studyDate', message: 'future' },
        { field: 'attachments', message: 'required' },
      ],
      values,
      today,
    )
    expect(errors).toEqual({ title: DOCS.titleRequired, type: DOCS.typeRequired, studyDate: DOCS.dateFuture('2026-12-07'), attachments: DOCS.noAttachments })
  })

  it('words the date before the birth and an invalid date', () => {
    expect(serverErrors([{ field: 'studyDate', message: 'before_birth' }], values, today, '2021-01-01', 'Ana').studyDate).toBe(DOCS.dateBeforeBirth('Ana', '2021-01-01'))
    expect(serverErrors([{ field: 'studyDate', message: 'before_birth' }], values, today).studyDate).toBe(DOCS.dateBeforeBirth('', ''))
    expect(serverErrors([{ field: 'studyDate', message: 'invalid' }], values, today).studyDate).toBe(DOCS.dateInvalid)
  })

  it('marks the links that fail the local check and puts the rest in the general sentence', () => {
    expect(serverErrors([{ field: 'link', message: 'invalid' }], values, today).links).toEqual({ 1: DOCS.linkInvalid })
    expect(serverErrors([{ field: 'link', message: 'invalid' }], filled(), today).links).toBeUndefined()
    expect(serverErrors([{ field: 'note', message: 'too_long' }], values, today).general).toBe(DOCS.tooLong)
    expect(serverErrors([{ field: 'title', message: 'too_long' }], values, today).title).toBe(DOCS.tooLong)
    expect(serverErrors([{ field: 'upload', message: 'invalid' }], values, today).general).toBe(DOCS.saveFailed)
    expect(serverErrors(undefined, values, today)).toEqual({})
  })
})
