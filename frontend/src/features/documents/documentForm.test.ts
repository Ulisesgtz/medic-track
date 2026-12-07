import { describe, expect, it } from 'vitest'
import { blankValues, fileKey, isDirty, serverErrors, toInput, toUpdateInput, validate, valuesOfDetail, type FormValues } from './documentForm'
import { detail } from './documents.test-utils'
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

  describe('editing a saved document', () => {
    it('starts from what is saved: files by their id, links by theirs, empty optionals as empty text', () => {
      const values = valuesOfDetail(detail({ place: null, note: null, links: [{ id: 'l1', url: 'https://lab.example.com/r', host: 'lab.example.com', name: null }] }))
      expect(values).toEqual({
        title: 'Hemograma completo', type: 'lab_test', studyDate: '2026-10-03', place: '', note: '',
        files: [{ uploadId: '', fileId: 'f1', kind: 'pdf', name: 'resultado.pdf', size: 612 * 1024 }],
        links: [{ id: 'l1', url: 'https://lab.example.com/r', name: '' }],
      })
      expect(isDirty(values, valuesOfDetail(detail({ place: null, note: null, links: [{ id: 'l1', url: 'https://lab.example.com/r', host: 'lab.example.com', name: null }] })))).toBe(false)
    })

    it('sends the final lists in order: the saved ones by id, the new ones by upload, the links with their id when they have one', () => {
      const values = valuesOfDetail(detail())
      const input = toUpdateInput({ ...values, files: [...values.files, file], links: [...values.links, { url: ' https://nueva.example ', name: '' }] }, 3)
      expect(input).toEqual({
        title: 'Hemograma completo', type: 'lab_test', studyDate: '2026-10-03', place: 'Laboratorio Chopo', note: 'En ayunas', expectedVersion: 3,
        files: [{ id: 'f1' }, { uploadId: 'u1' }],
        links: [{ id: 'l1', url: 'https://lab.example.com/r', name: 'Resultados en línea' }, { url: 'https://nueva.example', name: null }],
      })
      expect('uploads' in input).toBe(false)
    })

    it('tells a saved file from a new one by its key', () => {
      expect(fileKey({ uploadId: '', fileId: 'f1', kind: 'pdf', name: 'a', size: 1 })).toBe('f1')
      expect(fileKey(file)).toBe('u1')
    })

    it('words a refused list of files like any other general refusal', () => {
      expect(serverErrors([{ field: 'files', message: 'invalid' }], filled(), today).general).toBe(DOCS.saveFailed)
    })
  })
})
