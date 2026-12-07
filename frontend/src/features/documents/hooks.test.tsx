import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { callsOf, stubApi } from '../medicineCabinet/cabinet.test-utils'
import { documentKey, documentsKey, useCreateDocument, useDeleteDocument, useDeleteUpload, useDocument, useDocuments, useUpdateDocument } from './hooks'

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  return { queryClient, wrapper }
}

const input = { title: 'Biometría', type: 'lab_test' as const, studyDate: '2026-10-03', place: null, note: null, uploads: [], links: [] }

describe('documents hooks', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('keys the lists and the documents by subject', () => {
    expect(documentsKey('c1')).toEqual(['documents', 'c1'])
    expect(documentsKey({ kind: 'person', accountId: 'a1' })).toEqual(['documents', 'person:a1'])
    expect(documentKey('c1', 'd1')).toEqual(['documents', 'c1', 'one', 'd1'])
  })

  it('reads the list and one document, and waits while disabled', async () => {
    const mock = stubApi({
      'GET /children/c1/documents': { body: { documents: [], canWrite: true, planAllowsAdd: true } },
      'GET /children/c1/documents/d1': { body: { id: 'd1' } },
    })
    const { wrapper } = setup()
    const list = renderHook(() => useDocuments('c1'), { wrapper })
    const one = renderHook(() => useDocument('c1', 'd1'), { wrapper })
    const off = renderHook(() => useDocument('c1', 'd2', false), { wrapper })
    await waitFor(() => expect(list.result.current.isSuccess && one.result.current.isSuccess).toBe(true))
    expect(off.result.current.fetchStatus).toBe('idle')
    expect(callsOf(mock).sort()).toEqual(['GET /children/c1/documents', 'GET /children/c1/documents/d1'])
  })

  it('asks again for the lists after writing', async () => {
    stubApi({
      'POST /children/c1/documents': { status: 201, body: { id: 'd1' } },
      'PUT /children/c1/documents/d1': { body: { id: 'd1' } },
    })
    const { queryClient, wrapper } = setup()
    queryClient.setQueryData([...documentsKey('c1'), 'list'], { documents: [] })
    const created = renderHook(() => useCreateDocument('c1'), { wrapper })
    await act(async () => void (await created.result.current.mutateAsync(input)))
    expect(queryClient.getQueryState([...documentsKey('c1'), 'list'])?.isInvalidated).toBe(true)

    queryClient.setQueryData([...documentsKey('c1'), 'list'], { documents: [] })
    const updated = renderHook(() => useUpdateDocument('c1', 'd1'), { wrapper })
    await act(async () => void (await updated.result.current.mutateAsync({ ...input, files: [], expectedVersion: 1 })))
    expect(queryClient.getQueryState([...documentsKey('c1'), 'list'])?.isInvalidated).toBe(true)
  })

  it('forgets a deleted document and its lists are asked again', async () => {
    stubApi({ 'DELETE /children/c1/documents/d1': { status: 204 }, 'DELETE /children/c1/document-uploads/u1': { status: 204 } })
    const { queryClient, wrapper } = setup()
    queryClient.setQueryData(documentKey('c1', 'd1'), { id: 'd1' })
    queryClient.setQueryData([...documentsKey('c1'), 'list'], { documents: [] })
    const deleted = renderHook(() => useDeleteDocument('c1'), { wrapper })
    await act(async () => void (await deleted.result.current.mutateAsync('d1')))
    expect(queryClient.getQueryData(documentKey('c1', 'd1'))).toBeUndefined()
    expect(queryClient.getQueryState([...documentsKey('c1'), 'list'])?.isInvalidated).toBe(true)

    const upload = renderHook(() => useDeleteUpload('c1'), { wrapper })
    await act(async () => void (await upload.result.current.mutateAsync('u1')))
    await waitFor(() => expect(upload.result.current.isSuccess).toBe(true))
  })
})
