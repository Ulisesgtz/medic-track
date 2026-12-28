import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useAccountSignup } from './useAccountSignup'
import { CreateAccountError } from './api'
import { sentAcceptance } from '../legal/legal.test-utils'

function createWrapper() {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  return ({ children }: { children: ReactNode }) =>
    QueryClientProvider({ client: queryClient, children })
}

describe('useAccountSignup', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('surfaces a freemium_child_limit_exceeded error on 422 without throwing away caller state', async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      status: 422,
      json: async () => ({
        error: 'freemium_child_limit_exceeded',
        message: 'The free plan includes only one child per account',
        limit: 1,
        received: 2,
      }),
    } as Response)

    const { result } = renderHook(() => useAccountSignup(), { wrapper: createWrapper() })

    act(() => {
      result.current.mutate({
        payload: {
          legalAcceptance: sentAcceptance(),
          firstName: 'Carla',
          lastName: 'Ruiz',
          children: [
            { firstName: 'H1', lastName: 'Ruiz', birthDate: '2018-01-01' },
            { firstName: 'H2', lastName: 'Ruiz', birthDate: '2021-01-01' },
          ],
        },
        token: 'test-token',
      })
    })

    await waitFor(() => expect(result.current.isError).toBe(true))

    expect(result.current.error).toBeInstanceOf(CreateAccountError)
    expect((result.current.error as CreateAccountError).kind).toBe('freemium_child_limit_exceeded')
    // The hook itself holds no form field state to lose — it only reports
    // success/error, so the caller (AccountSignupForm) keeps its own values.
    expect(result.current.data).toBeUndefined()
  })

  it('reports success with the created account on 201', async () => {
    const created = {
      id: 'abc-123',
      firstName: 'Ana',
      lastName: 'Gómez',
      email: 'ana@example.com',
      countryCode: null,
      stateCode: null,
      plan: 'free',
      children: [],
    }
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => created,
    } as Response)

    const { result } = renderHook(() => useAccountSignup(), { wrapper: createWrapper() })

    act(() => {
      result.current.mutate({
        payload: { firstName: 'Ana', lastName: 'Gómez', children: [], legalAcceptance: sentAcceptance() },
        token: 'test-token',
      })
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual(created)
  })
})

describe('useAccountSignup — account cache', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("seeds the ['accounts','me'] cache with the created account, so /home never shows a cached 404", async () => {
    const account = { id: 'a1', firstName: 'Ana', lastName: 'Gómez', email: 'ana@example.com', countryCode: null, stateCode: null, plan: 'free', children: [] }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => account }))
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    const wrapper = ({ children }: { children: ReactNode }) => QueryClientProvider({ client: queryClient, children })
    const { result } = renderHook(() => useAccountSignup(), { wrapper })

    act(() => {
      result.current.mutate({ payload: { firstName: 'Ana', lastName: 'Gómez', children: [], legalAcceptance: sentAcceptance() }, token: 'tok' })
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(queryClient.getQueryData(['accounts', 'me'])).toEqual(account)
  })
})
