import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { account, callsOf, stubApi, type Reply } from '../account/account.test-utils'
import type { Account, AccountLegal } from '../home/types'
import { reportNetworkFailure, resetConnectivity } from '../../shared/offline/connectivity'
import { UpdatedNotice } from './UpdatedNotice'

// specs/111 (contracts/ui.md §5): the notice of a change that does not ask to accept again.

const PUT = 'PUT /accounts/a1/legal-notice'
const change = (document: 'terms' | 'privacy' | 'consent', summary: string) => ({ document, version: '2026-12-28', material: false, summary })
const legal = (changes: AccountLegal['changes'], status: AccountLegal['status'] = 'accepted'): AccountLegal => ({
  status,
  acceptedAt: '2026-12-01T10:00:00Z',
  termsVersion: '2026-12-01',
  privacyVersion: '2026-12-01',
  changes,
})

function setup(value: AccountLegal | undefined, reply: Reply = { status: 204 }) {
  const stored = account({ legal: value }) as unknown as Account
  const mock = stubApi({
    [PUT]: reply,
    'GET /legal/documents/privacy': { body: { document: 'privacy', version: '2026-12-28', publishedOn: '2026-12-28', draft: false, markdown: 'Texto del aviso.' } },
  })
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  queryClient.setQueryData(['accounts', 'me'], stored)
  function Harness() {
    const { data } = useQuery<Account>({ queryKey: ['accounts', 'me'], queryFn: async () => stored, staleTime: Infinity })
    return <UpdatedNotice account={data!} />
  }
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Harness />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { mock, user: userEvent.setup() }
}

const notice = () => screen.queryByRole('region', { name: 'Cambios en los documentos' })

afterEach(() => {
  vi.unstubAllGlobals()
  resetConnectivity()
})

describe('UpdatedNotice', () => {
  it.each([
    ['no `legal`', undefined],
    ['nothing new', legal([])],
    ['a pending acceptance, which has its own screen', legal([change('privacy', 'x')], 'outdated')],
  ])('is not there with %s', (_, value) => {
    setup(value)
    expect(notice()).not.toBeInTheDocument()
  })

  it('is not there without a connection', () => {
    act(() => reportNetworkFailure())
    setup(legal([change('privacy', 'x')]))
    expect(notice()).not.toBeInTheDocument()
  })

  it('says each change with its document; only the documents can be read', () => {
    setup(legal([change('privacy', 'Corregimos el correo.'), change('terms', 'Ajustamos un plazo.'), change('consent', 'Aclaramos una casilla.')]))
    expect(screen.getByText('Actualizamos el Aviso de privacidad: Corregimos el correo.')).toBeInTheDocument()
    expect(screen.getByText('Actualizamos los Términos y condiciones: Ajustamos un plazo.')).toBeInTheDocument()
    expect(screen.getByText('Actualizamos el texto de aceptación: Aclaramos una casilla.')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Leer/ })).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: 'Cerrar' })).toHaveLength(1)
  })

  it('«Leer» opens that document over the screen', async () => {
    const { user } = setup(legal([change('privacy', 'Corregimos el correo.')]))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Leer' }))
    expect(await screen.findByText('Texto del aviso.')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Aviso de privacidad' })).toBeInTheDocument()
  })

  it('«Cerrar» saves it in the account and only then goes away', async () => {
    const { mock, user } = setup(legal([change('privacy', 'x')]))
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    await waitFor(() => expect(notice()).not.toBeInTheDocument())
    expect(callsOf(mock)).toContain(PUT)
  })

  it('stays if it could not be saved', async () => {
    const { mock, user } = setup(legal([change('privacy', 'x')]), { status: 500, body: {} })
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    await waitFor(() => expect(callsOf(mock)).toContain(PUT))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cerrar' })).toBeEnabled())
    expect(notice()).toBeInTheDocument()
  })
})
