import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { DetectedWord } from './boxReader/types'
import { item, stubApi } from './cabinet.test-utils'
import { useKnownName } from './useKnownName'

const word = (id: number, text: string, line: number, left = id * 100): DetectedWord => ({ id, text, confidence: 90, line, box: { left, top: line * 100, width: 80, height: 40 } })

function named(words: DetectedWord[], cabinet: string[], cached: unknown = undefined) {
  stubApi({ 'GET /accounts/a1/medicine-cabinet': { body: { items: cabinet.map((name) => item({ name })), canEdit: true, canAdd: true, limit: 200 } } })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  if (cached) client.setQueryData(['consultation', 'c1'], cached)
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  return renderHook(() => useKnownName(words, 'a1'), { wrapper })
}

afterEach(() => vi.unstubAllGlobals())

describe('useKnownName', () => {
  it('finds a name of the cabinet among the words, in reading order', async () => {
    const { result } = named([word(0, 'infantil', 0, 300), word(1, 'Tylenol', 0, 0)], ['Tylenol infantil'])
    await waitFor(() => expect(result.current).toBe('Tylenol infantil'))
  })

  it('also one of the consultations already loaded, as it was saved', async () => {
    const { result } = named([word(0, 'AMOXIL', 0)], [], { medications: [{ name: 'Amoxil' }] })
    await waitFor(() => expect(result.current).toBe('Amoxil'))
  })

  it('nothing when no known name shows', async () => {
    const { result } = named([word(0, 'Laboratorios', 0)], ['Tempra'], {})
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(result.current).toBeUndefined()
  })
})
