import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider, QueryObserver, useQuery } from '@tanstack/react-query'
import { account, callsOf, stubApi, type Reply } from '../account/account.test-utils'
import type { Account, AccountLegal } from '../home/types'
import type { SubscriptionInfo, SubscriptionState } from '../plans/types'
import { AcceptanceRequest } from './AcceptanceRequest'
import { checkAllBoxes, legalCurrent, sentAcceptance } from './legal.test-utils'

// specs/111 (contracts/ui.md §4): the request that asks to accept the documents, and its ways out.

const share = vi.hoisted(() => ({ canShareFile: vi.fn(() => false), shareFile: vi.fn(async () => true), downloadFile: vi.fn() }))
vi.mock('../pdfExport/share', () => share)

const logout = vi.hoisted(() => vi.fn(async () => undefined))
vi.mock('../auth/useLogout', () => ({ useLogout: () => logout }))

const never: AccountLegal = { status: 'never', acceptedAt: null, termsVersion: null, privacyVersion: null, changes: [] }
const outdated: AccountLegal = {
  status: 'outdated',
  acceptedAt: '2026-12-01T10:00:00Z',
  termsVersion: '2026-12-01',
  privacyVersion: '2026-12-01',
  changes: [
    { document: 'privacy', version: '2026-12-20', material: true, summary: 'Agregamos un proveedor.' },
    { document: 'privacy', version: '2026-12-28', material: false, summary: 'Corregimos el correo.' },
    { document: 'consent', version: '2026-12-28', material: true, summary: 'Nueva casilla.' },
  ],
}
const accepted: AccountLegal = { ...outdated, status: 'accepted', changes: [] }

const info = (extra: Partial<SubscriptionInfo> = {}): SubscriptionInfo => ({
  status: 'active', paidThrough: '2027-10-15T12:00:00', renews: true, nextRenewalAt: '2027-10-15T12:00:00', graceUntil: null, endedAt: null, checkoutUrl: null, ...extra,
})
const subscription = (extra: Partial<SubscriptionInfo> | null = {}): SubscriptionState => ({
  available: true, price: { amount: 499, currency: 'MXN', period: 'year' }, canSubscribe: false, blockedReason: null, coveredBy: null,
  subscription: extra && info(extra),
})

const ACCEPT = 'POST /accounts/a1/legal-acceptance'
const SUBSCRIPTION = 'GET /accounts/a1/subscription'

function stubDesktop(matches: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches, media: query, addEventListener() {}, removeEventListener() {} }))
}

function setup(options: { legal?: AccountLegal; over?: Record<string, unknown>; routes?: Record<string, Reply | (() => Reply)>; desktop?: boolean } = {}) {
  const value = account({ plan: 'free', legal: options.legal ?? never, ...options.over }) as unknown as Account
  stubDesktop(options.desktop ?? false)
  const mock = stubApi({
    'GET /legal/current': { body: legalCurrent() },
    [ACCEPT]: { body: accepted },
    ...options.routes,
  })
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  queryClient.setQueryData(['accounts', 'me'], value)
  function Harness() {
    const { data } = useQuery<Account>({ queryKey: ['accounts', 'me'], queryFn: async () => value, staleTime: Infinity })
    return <AcceptanceRequest account={data!} />
  }
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Harness />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { mock, queryClient, user: userEvent.setup() }
}

const me = (queryClient: QueryClient) => queryClient.getQueryData<Account>(['accounts', 'me'])
const acceptButton = () => screen.getByRole('button', { name: 'Aceptar y continuar' })

beforeEach(() => {
  logout.mockClear()
  share.downloadFile.mockReset()
})
afterEach(() => vi.unstubAllGlobals())

describe.each([
  ['phone', false],
  ['web', true],
])('AcceptanceRequest (%s)', (_, desktop) => {
  it('an account that never accepted: the heading with the focus, three boxes without their own title, and no «Qué cambió»', async () => {
    setup({ desktop })
    const dialog = screen.getByRole('dialog', { name: 'Antes de seguir usando PediTrack' })
    expect(within(dialog).getByRole('heading', { level: 1 })).toHaveFocus()
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(within(dialog).getByText('Para seguir usando PediTrack, revísalos y acéptalos.')).toBeInTheDocument()
    expect(await within(dialog).findAllByRole('checkbox')).toHaveLength(3)
    expect(within(dialog).getByRole('group', { name: 'Tu aceptación' })).toBeInTheDocument()
    expect(screen.queryByText('Antes de crear tu cuenta')).not.toBeInTheDocument()
    expect(screen.queryByText('Qué cambió')).not.toBeInTheDocument()
    expect(within(dialog).getByText('Tus recordatorios y el acceso de tu familia siguen funcionando.')).toBeInTheDocument()
  })

  it('an outdated one: every change, each with its document', () => {
    setup({ desktop, legal: outdated })
    expect(screen.getByRole('dialog', { name: 'Actualizamos nuestros documentos' })).toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'Qué cambió' })
    expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Aviso de privacidad: Agregamos un proveedor.',
      'Aviso de privacidad: Corregimos el correo.',
      'Texto de aceptación: Nueva casilla.',
    ])
  })

  it('outdated with no change to tell (an accepted version no longer listed) has no «Qué cambió»', () => {
    setup({ desktop, legal: { ...outdated, changes: [] } })
    expect(screen.getByRole('dialog', { name: 'Actualizamos nuestros documentos' })).toBeInTheDocument()
    expect(screen.queryByText('Qué cambió')).not.toBeInTheDocument()
  })

  it('with a box missing nothing is sent and it says which', async () => {
    const { mock, user } = setup({ desktop })
    const boxes = await screen.findAllByRole('checkbox')
    await user.click(boxes[0])
    await user.click(acceptButton())
    expect(boxes[1]).toHaveFocus()
    expect(screen.getAllByText('Marca esta casilla para continuar.')).toHaveLength(2)
    expect(callsOf(mock)).not.toContain(ACCEPT)
  })

  it('accepting sends the versions read and keeps the answer in the account', async () => {
    const { mock, queryClient, user } = setup({ desktop })
    await checkAllBoxes(user)
    await user.click(acceptButton())
    await waitFor(() => expect(me(queryClient)?.legal).toEqual(accepted))
    const [, init] = mock.mock.calls.find(([url]) => String(url).endsWith('/legal-acceptance'))!
    expect(JSON.parse(init.body)).toEqual(sentAcceptance())
  })

  it('a failed save keeps the boxes ticked and says so', async () => {
    const { user } = setup({ desktop, routes: { [ACCEPT]: { status: 500, body: {} } } })
    await checkAllBoxes(user)
    await user.click(acceptButton())
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No pudimos guardar tu aceptación. Revisa tu conexión e inténtalo de nuevo.',
    )
    for (const box of screen.getAllByRole('checkbox')) expect(box).toBeChecked()
    expect(acceptButton()).toBeEnabled()
  })

  it('a version that changed while sending: unticked, says so and reads the account again for «Qué cambió»', async () => {
    const { queryClient, user } = setup({ desktop, routes: { [ACCEPT]: { status: 409, body: { error: 'legal_version_outdated' } } } })
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    await checkAllBoxes(user)
    await user.click(acceptButton())
    expect(await screen.findByText(/Los documentos cambiaron mientras llenabas el formulario/)).toBeInTheDocument()
    for (const box of await screen.findAllByRole('checkbox')) expect(box).not.toBeChecked()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['accounts', 'me'] })
  })

  it('leaves by downloading, deleting or logging out', async () => {
    const { mock, user } = setup({ desktop, routes: { 'POST /accounts/a1/data-export': { fileName: 'datos.zip' } } })
    expect(screen.getByRole('heading', { name: '¿No quieres aceptar?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Descargar mis datos' }))
    expect(await screen.findByText('Listo: tu archivo se descargó.')).toBeInTheDocument()
    expect(share.downloadFile).toHaveBeenCalledWith(expect.any(Blob), 'datos.zip')
    expect(callsOf(mock)).toContain('POST /accounts/a1/data-export')
    expect(screen.getByRole('link', { name: 'Eliminar mi cuenta' })).toHaveAttribute('href', '/cuenta/eliminar')
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    expect(logout).toHaveBeenCalled()
  })

  it('separates the ways out with dots only on the web: on the phone they wrap and a dot would hang', () => {
    setup({ desktop })
    expect(screen.queryAllByText('·')).toHaveLength(desktop ? 2 : 0)
  })

  it('has one solid button', async () => {
    setup({ desktop })
    await screen.findAllByRole('checkbox')
    const solid = screen.getAllByRole('button').filter((button) => button.className.includes('bg-confirmed'))
    expect(solid).toEqual([acceptButton()])
  })
})

describe('AcceptanceRequest, «Tu suscripción»', () => {
  const paid = { plan: 'paid' }
  const withState = (body: SubscriptionState) => setup({ over: paid, routes: { [SUBSCRIPTION]: { body } } })

  it.each([
    ['the free plan', { plan: 'free' }],
    ['the family’s plan', { plan: 'free', family: { plan: 'paid', ownerName: 'Luis', role: 'tutor', ownerAccountId: 'o1', readOnly: false } }],
  ])('never asks with %s', async (_, over) => {
    const { mock } = setup({ over })
    await screen.findAllByRole('checkbox')
    expect(callsOf(mock)).not.toContain(SUBSCRIPTION)
    expect(screen.queryByText('Tu suscripción')).not.toBeInTheDocument()
  })

  it('an active one says until when, renews, and can be canceled', async () => {
    withState(subscription())
    expect(await screen.findByRole('heading', { name: 'Tu suscripción' })).toBeInTheDocument()
    expect(screen.getByText('Vigente hasta 15 oct 2027')).toBeInTheDocument()
    expect(screen.getByText('Se renovará el 15 oct 2027.')).toBeInTheDocument()
    // Its own padding is taken back, so its words start where the rest of the text does.
    expect(screen.getByRole('button', { name: 'Cancelar renovación' }).parentElement).toHaveClass('-ml-3.5', 'flex')
    expect(screen.getByText('Eliminar tu cuenta también la cancela.')).toBeInTheDocument()
  })

  it('one in days of grace can be canceled too', async () => {
    withState(subscription({ status: 'grace', graceUntil: '2027-10-20T12:00:00' }))
    expect(await screen.findByText('No pudimos cobrar tu renovación')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar renovación' })).toBeInTheDocument()
  })

  it.each([
    ['a plan given by hand', { body: subscription(null) }],
    ['an ended one', { body: subscription({ status: 'ended', endedAt: '2026-10-15T12:00:00' }) }],
    ['one already canceled', { body: subscription({ status: 'canceled' }) }],
    ['a pending one', { body: subscription({ status: 'pending' }) }],
    ['no charge configured (404 without JSON)', { status: 404 }],
  ])('shows nothing with %s', async (_, reply) => {
    const { mock } = setup({ over: paid, routes: { [SUBSCRIPTION]: reply } })
    await waitFor(() => expect(callsOf(mock)).toContain(SUBSCRIPTION))
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Revisando tu suscripción' })).not.toBeInTheDocument())
    expect(screen.queryByText('Tu suscripción')).not.toBeInTheDocument()
  })

  it('holds its place with a skeleton while it asks', () => {
    withState(subscription())
    expect(screen.getByRole('status', { name: 'Revisando tu suscripción' })).toBeInTheDocument()
  })

  it('when it can’t be read it offers to retry and says Mercado Pago', async () => {
    let fail = true
    const { user } = setup({
      over: paid,
      routes: { [SUBSCRIPTION]: () => (fail ? { status: 500, body: {} } : { body: subscription() }) },
    })
    expect(await screen.findByText('No pudimos revisar tu suscripción.')).toBeInTheDocument()
    expect(screen.getByText('También puedes cancelarla en Mercado Pago.')).toBeInTheDocument()
    fail = false
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('button', { name: 'Cancelar renovación' })).toBeInTheDocument()
  })

  it.each([
    ['is gone (a plan now given by hand)', subscription(null)],
    ['ended', subscription({ status: 'ended' })],
  ])('goes away when the subscription it offered to cancel %s', async (_, next) => {
    const { queryClient } = withState(subscription())
    await screen.findByRole('button', { name: 'Cancelar renovación' })
    act(() => void queryClient.setQueryData(['subscription', 'a1'], next))
    await waitFor(() => expect(screen.queryByText('Tu suscripción')).not.toBeInTheDocument())
  })

  it('canceling leaves the date focused, with the boxes as they were', async () => {
    const { user } = setup({
      over: paid,
      routes: {
        [SUBSCRIPTION]: { body: subscription() },
        'POST /accounts/a1/subscription/cancel': { body: subscription({ status: 'canceled', renews: false }) },
      },
    })
    await checkAllBoxes(user)
    await user.click(await screen.findByRole('button', { name: 'Cancelar renovación' }))
    const confirm = screen.getByRole('dialog', { name: '¿Cancelar la renovación?' })
    await act(() => user.click(within(confirm).getByRole('button', { name: 'Cancelar renovación' })))
    const done = await screen.findByText('No se renovará; tu plan sigue hasta 15 oct 2027')
    await waitFor(() => expect(done).toHaveFocus())
    // Focused by the app, never a stop of its own for Tab.
    expect(done).toHaveAttribute('tabindex', '-1')
    expect(screen.queryByRole('button', { name: 'Cancelar renovación' })).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: '¿Cancelar la renovación?' })).not.toBeInTheDocument()
    for (const box of screen.getAllByRole('checkbox')) expect(box).toBeChecked()
  })
})

describe('AcceptanceRequest, what is asked again after accepting', () => {
  it('what had failed or is still retrying, and not what was fine', async () => {
    const { queryClient, user } = setup()
    const fine = vi.fn(async () => 'ok')
    const refused = vi.fn<() => Promise<string>>().mockRejectedValue(new Error('409'))
    const retrying = vi.fn<() => Promise<string>>().mockRejectedValue(new Error('409'))
    const watch = (key: string, queryFn: () => Promise<string>, retry: number) =>
      new QueryObserver(queryClient, { queryKey: [key], queryFn, retry, retryDelay: 60_000, staleTime: Infinity }).subscribe(() => {})
    // It already had data (a refetch that is being retried): without it, the retries go on by themselves.
    queryClient.setQueryData(['retrying'], 'before')
    const stop = [watch('fine', fine, 0), watch('refused', refused, 0), watch('retrying', retrying, 1)]
    void queryClient.refetchQueries({ queryKey: ['retrying'] })
    await waitFor(() => expect(queryClient.getQueryState(['retrying'])?.fetchFailureCount).toBe(1))
    await waitFor(() => expect(queryClient.getQueryState(['refused'])?.status).toBe('error'))

    await checkAllBoxes(user)
    await user.click(acceptButton())

    await waitFor(() => expect(refused).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(retrying).toHaveBeenCalledTimes(2))
    expect(fine).toHaveBeenCalledTimes(1)
    stop.forEach((unsubscribe) => unsubscribe())
  })
})
