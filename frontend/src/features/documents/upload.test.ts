import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DocumentApiError } from './api'
import { uploadFile } from './upload'

class FakeXhr {
  static last: FakeXhr
  method = ''
  url = ''
  headers: Record<string, string> = {}
  sent = ''
  status = 0
  responseText = ''
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null }
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  onabort: (() => void) | null = null
  constructor() {
    FakeXhr.last = this
  }
  open(method: string, url: string) {
    this.method = method
    this.url = url
  }
  setRequestHeader(key: string, value: string) {
    this.headers[key] = value
  }
  send(body: string) {
    this.sent = body
  }
  abort() {
    this.onabort?.()
  }
  answer(status: number, body: unknown) {
    this.status = status
    this.responseText = typeof body === 'string' ? body : JSON.stringify(body)
    this.onload?.()
  }
}

const file = () => new Blob(['%PDF-1.4'], { type: 'application/pdf' })
const started = async () => {
  await vi.waitFor(() => expect(FakeXhr.last?.sent).not.toBe(''))
  return FakeXhr.last
}

describe('uploadFile', () => {
  beforeEach(() => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr)
    FakeXhr.last = undefined as unknown as FakeXhr
  })
  afterEach(() => vi.unstubAllGlobals())

  it('posts the name and the bytes in the body with the session and reports progress', async () => {
    const progress: number[] = []
    const handle = uploadFile('c1', file(), 'biometria.pdf', 'pdf', 'tok', (f) => progress.push(f))
    const xhr = await started()
    expect(xhr.method).toBe('POST')
    expect(xhr.url).toContain('/children/c1/document-uploads')
    expect(xhr.url).not.toContain('biometria')
    expect(xhr.headers['Content-Type']).toBe('application/json')
    expect(JSON.stringify(xhr.headers)).toContain('tok')
    expect(JSON.parse(xhr.sent)).toEqual({ kind: 'pdf', name: 'biometria.pdf', dataBase64: expect.any(String) })
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 4 })
    xhr.upload.onprogress?.({ lengthComputable: false, loaded: 1, total: 0 })
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 4, total: 4 })
    expect(progress).toEqual([0.25, 1])
    xhr.answer(201, { uploadId: 'u1', kind: 'pdf', size: 8, name: 'biometria.pdf' })
    await expect(handle.promise).resolves.toEqual({ uploadId: 'u1', kind: 'pdf', size: 8, name: 'biometria.pdf' })
  })

  it('reads the server refusals as the documents api does', async () => {
    const handle = uploadFile({ kind: 'person', accountId: 'a1' }, file(), 'x.pdf', 'pdf', null, () => {})
    const xhr = await started()
    expect(xhr.url).toContain('/accounts/a1/document-uploads')
    xhr.answer(422, { error: 'freemium_consultation_limit_exceeded', reason: 'documents' })
    await expect(handle.promise).rejects.toMatchObject({ kind: 'plan' })
  })

  it('survives an answer that is not JSON and a network failure', async () => {
    const first = uploadFile('c1', file(), 'x.pdf', 'pdf', 't', () => {})
    const xhr = await started()
    xhr.answer(413, '<html>too big</html>')
    await expect(first.promise).rejects.toMatchObject({ kind: 'unknown' })

    FakeXhr.last = undefined as unknown as FakeXhr
    const second = uploadFile('c1', file(), 'x.pdf', 'pdf', 't', () => {})
    const again = await started()
    again.answer(503, '')
    await expect(second.promise).rejects.toBeInstanceOf(DocumentApiError)

    FakeXhr.last = undefined as unknown as FakeXhr
    const third = uploadFile('c1', file(), 'x.pdf', 'pdf', 't', () => {})
    const failing = await started()
    failing.onerror?.()
    await expect(third.promise).rejects.toMatchObject({ kind: 'unknown', message: 'Network error' })
  })

  it('can be aborted', async () => {
    const handle = uploadFile('c1', file(), 'x.pdf', 'pdf', 't', () => {})
    await started()
    handle.abort()
    await expect(handle.promise).rejects.toMatchObject({ message: 'Aborted' })
  })
})
