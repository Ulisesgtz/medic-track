import { afterEach, describe, expect, it, vi } from 'vitest'
import { bodyOf, callsOf, stubApi } from '../medicineCabinet/cabinet.test-utils'
import {
  DocumentApiError,
  createDocument,
  deleteDocument,
  deleteUpload,
  fetchDocument,
  fetchDocumentFile,
  fetchDocuments,
  kindFor,
  updateDocument,
} from './api'
import type { CreateDocumentInput } from './types'

const input: CreateDocumentInput = {
  title: 'Biometría hemática',
  type: 'lab_test',
  studyDate: '2026-10-03',
  place: 'Laboratorio Hidalgo',
  note: 'ayuno de 8 horas',
  uploads: ['u1'],
  links: [{ url: 'https://imagenes.hospital.example/visor?id=1', name: null }],
}

describe('documents api', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('reads the list and one document of a child and of a person with nothing but ids in the address', async () => {
    const mock = stubApi({
      'GET /children/c1/documents': { body: { documents: [], canWrite: true, planAllowsAdd: true } },
      'GET /accounts/a1/documents/d1': { body: { id: 'd1' } },
    })
    await fetchDocuments('c1', 'tok')
    await fetchDocument({ kind: 'person', accountId: 'a1' }, 'd1', null)
    expect(callsOf(mock)).toEqual(['GET /children/c1/documents', 'GET /accounts/a1/documents/d1'])
    for (const call of mock.mock.calls) expect(String(call[0])).not.toContain('?')
  })

  it('writes, corrects and deletes with the texts and links in the body, never in the address', async () => {
    const mock = stubApi({
      'POST /children/c1/documents': { status: 201, body: { id: 'd1' } },
      'PUT /children/c1/documents/d1': { body: { id: 'd1' } },
      'DELETE /children/c1/documents/d1': { status: 204 },
      'DELETE /children/c1/document-uploads/u1': { status: 204 },
    })
    await createDocument('c1', input, 't')
    await updateDocument('c1', 'd1', { ...input, files: [{ id: 'f1' }, { uploadId: 'u1' }], expectedVersion: 3 }, 't')
    await deleteDocument('c1', 'd1', 't')
    await deleteUpload('c1', 'u1', 't')
    expect(bodyOf(mock, 'POST /children/c1/documents')).toEqual(input)
    expect(bodyOf(mock, 'PUT /children/c1/documents/d1').expectedVersion).toBe(3)
    for (const call of mock.mock.calls) {
      const address = String(call[0])
      expect(address).not.toContain('Biometr')
      expect(address).not.toContain('hospital')
    }
  })

  it('sends the session in the Authorization header', async () => {
    const mock = stubApi({ 'GET /children/c1/documents': { body: {} } })
    await fetchDocuments('c1', 'tok')
    expect(JSON.stringify((mock.mock.calls[0][1] as RequestInit).headers)).toContain('tok')
  })

  it.each([
    [403, undefined, 'forbidden'],
    [404, undefined, 'notFound'],
    [400, 'validation_error', 'validation'],
    [409, 'document_conflict', 'conflict'],
    [422, 'freemium_consultation_limit_exceeded', 'plan'],
    [422, 'document_limit_exceeded', 'limit'],
    [422, 'file_limit_exceeded', 'limit'],
    [422, 'link_limit_exceeded', 'limit'],
    [422, 'pending_upload_limit_exceeded', 'limit'],
    [503, 'photo_storage_unavailable', 'storage'],
    [500, undefined, 'unknown'],
    [422, 'something_else', 'unknown'],
    [409, 'other', 'unknown'],
  ] as const)('reads %s %s as %s', (status, code, kind) => {
    expect(kindFor(status, code)).toBe(kind)
  })

  it('carries the field details of a validation error and the saved version of a conflict', async () => {
    stubApi({
      'POST /children/c1/documents': { status: 400, body: { error: 'validation_error', message: 'm', details: [{ field: 'title', code: 'required' }] } },
      'PUT /children/c1/documents/d1': { status: 409, body: { error: 'document_conflict', currentVersion: 5 } },
    })
    const validation = await createDocument('c1', input, 't').catch((e: DocumentApiError) => e)
    expect(validation).toBeInstanceOf(DocumentApiError)
    expect(validation).toMatchObject({ kind: 'validation', details: [{ field: 'title', code: 'required' }] })
    const conflict = await updateDocument('c1', 'd1', { ...input, files: [], expectedVersion: 1 }, 't').catch((e: DocumentApiError) => e)
    expect(conflict).toMatchObject({ kind: 'conflict', currentVersion: 5 })
    expect((conflict as DocumentApiError).details).toBeUndefined()
  })

  it('survives an error answer that is not JSON', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => Promise.reject(new Error('x')) }))
    await expect(fetchDocuments('c1', 't')).rejects.toMatchObject({ kind: 'unknown', message: 'Unexpected error fetching the documents' })
  })

  it('opens a file as bytes and says why it could not', async () => {
    const blob = new Blob(['%PDF-'])
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, blob: async () => blob })
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ error: 'photo_storage_unavailable' }) })
      .mockResolvedValueOnce({ ok: false, status: 404, json: async () => Promise.reject(new Error('no json')) })
    vi.stubGlobal('fetch', fetchMock)
    expect(await fetchDocumentFile('c1', 'd1', 'f1', 't')).toBe(blob)
    expect(String(fetchMock.mock.calls[0][0])).toContain('/children/c1/documents/d1/files/f1')
    await expect(fetchDocumentFile('c1', 'd1', 'f1', 't')).rejects.toMatchObject({ kind: 'storage' })
    await expect(fetchDocumentFile('c1', 'd1', 'f1', 't')).rejects.toMatchObject({ kind: 'notFound' })
  })
})
