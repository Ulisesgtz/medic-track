import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { downloadName, MIME, openDocumentFile, REVOKE_AFTER_MS } from './openDocumentFile'

const file = { id: 'f1', kind: 'pdf' as const, name: 'Análisis.pdf', size: 10 }

describe('openDocumentFile', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('fetches with the session in a header, downloads a Blob of the closed type and revokes it after a minute', async () => {
    const fetchMock = vi.fn(async () => new Response(new TextEncoder().encode('x'), { status: 200, headers: { 'Content-Type': 'text/html' } }))
    vi.stubGlobal('fetch', fetchMock)
    const clicked: HTMLAnchorElement[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this)
    })
    await openDocumentFile('c1', 'd1', file, 'tok')
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toMatch(/\/children\/c1\/documents\/d1\/files\/f1$/)
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok')
    const blob = (URL.createObjectURL as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0] as Blob
    expect(blob.type).toBe(MIME.pdf)
    expect(clicked[0].download).toBe('Análisis.pdf')
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    vi.advanceTimersByTime(REVOKE_AFTER_MS)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x')
  })

  it('does not ask without connection', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await expect(openDocumentFile('c1', 'd1', file, 'tok')).rejects.toThrow('offline')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('fails with the api error when the server refuses', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 503, headers: { 'Content-Type': 'application/json' } })))
    await expect(openDocumentFile('c1', 'd1', file, 'tok')).rejects.toMatchObject({ kind: 'unknown' })
  })

  it('cleans the download name', () => {
    expect(downloadName({ name: '../a/b\\c.jpg', kind: 'jpeg' })).toBe('..abc.jpg')
    expect(downloadName({ name: ' ', kind: 'jpeg' })).toBe('documento.jpg')
    expect(downloadName({ name: '', kind: 'pdf' })).toBe('documento.pdf')
  })
})
