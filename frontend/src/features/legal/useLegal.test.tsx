import type { PropsWithChildren } from 'react'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useLegalCurrent, useLegalDocument } from './useLegal'
import { legalAnswer } from './legal.test-utils'

describe('useLegal', () => {
  beforeEach(() => vi.stubGlobal('fetch', vi.fn(async (input) => legalAnswer(input))))
  afterEach(() => vi.unstubAllGlobals())

  it('keeps the current versions and each document under their own keys', async () => {
    const client = new QueryClient()
    const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
    const { result } = renderHook(() => ({ current: useLegalCurrent(), terms: useLegalDocument('terms') }), { wrapper })

    await waitFor(() => expect(result.current.terms.isSuccess).toBe(true))
    await waitFor(() => expect(result.current.current.isSuccess).toBe(true))
    expect(client.getQueryData(['legal', 'current'])).toBeDefined()
    expect(client.getQueryData(['legal', 'document', 'terms'])).toMatchObject({ document: 'terms' })
  })

  it('says it failed at once, without trying again on its own', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false, json: async () => ({}) } as Response)
    const client = new QueryClient()
    const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
    const { result } = renderHook(() => ({ current: useLegalCurrent(), terms: useLegalDocument('terms') }), { wrapper })

    await waitFor(() => expect(result.current.current.isError && result.current.terms.isError).toBe(true))
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})
