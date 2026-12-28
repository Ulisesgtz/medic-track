import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useAuth } from '@clerk/react'
import { InvitationPage } from './InvitationPage'
import { stubMatchMedia } from '../vaccinations/vaccinationsApi.test-utils'
import { readPendingInvitation, savePendingInvitation } from './pendingInvitation'

import { checkAllBoxes, legalAnswer, sentAcceptance } from '../legal/legal.test-utils'

vi.mock('@clerk/react', () => ({ useAuth: vi.fn() }))

type Reply = { status?: number; body?: unknown }
type Routes = Record<string, Reply | Reply[]>

const preview = {
  ownerName: 'Ana',
  role: 'tutor',
  childrenFirstNames: ['Mateo', 'Sofía'],
  email: 'papa@example.com',
  expiresAt: '2026-10-13T10:00:00Z',
  emailMatches: true,
  ownerHasGuests: false,
}
const account = { id: 'a1', firstName: 'Luis', lastName: 'Pérez', email: 'luis@example.com', plan: 'free', children: [] }

function stubApi(routes: Routes) {
  const calls: { method: string; path: string; url: string; body?: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input))
      const method = init?.method ?? 'GET'
      calls.push({ method, path: url.pathname, url: url.toString(), body: init?.body ? JSON.parse(String(init.body)) : undefined })
      const planned = routes[`${method} ${url.pathname}`] ?? { status: 204 }
      const reply = Array.isArray(planned) ? (planned.length > 1 ? planned.shift()! : planned[0]) : planned
      const status = reply.status ?? 200
      return { ok: status < 300, status, json: async () => reply.body ?? {} } as Response
    }),
  )
  return calls
}

function renderPage(hash = '#SECRET') {
  window.location.hash = hash
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/familia/invitacion']}>
        <Routes>
          <Route path="/familia/invitacion" element={<InvitationPage />} />
          <Route path="/home" element={<p>home</p>} />
          <Route path="/familia/como-seguir" element={<p>como seguir</p>} />
          <Route path="/login" element={<p>login</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function session(signedIn: boolean, signOut = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useAuth).mockReturnValue({ isLoaded: true, isSignedIn: signedIn, getToken: async () => 'tok', signOut } as unknown as ReturnType<typeof useAuth>)
  return signOut
}

beforeEach(() => {
  sessionStorage.clear()
  session(true)
})
afterEach(() => {
  vi.unstubAllGlobals()
  window.location.hash = ''
  sessionStorage.clear()
})

describe('InvitationPage', () => {
  it('explains a link with no invitation in it', () => {
    renderPage('')
    expect(screen.getByRole('heading', { name: 'Esta liga no sirve' })).toBeInTheDocument()
  })

  it('waits for Clerk before deciding anything', () => {
    vi.mocked(useAuth).mockReturnValue({ isLoaded: false } as unknown as ReturnType<typeof useAuth>)
    renderPage()
    expect(screen.getByText('Cargando…')).toBeInTheDocument()
  })

  it('asks a visitor with no session to log in or sign up, and remembers the invitation for the way back', () => {
    session(false)
    renderPage()
    expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: 'Crear cuenta' })).toHaveAttribute('href', '/signup')
    expect(readPendingInvitation()).toBe('SECRET')
  })

  it('takes the token from the saved one when the address has none (back from logging in)', async () => {
    savePendingInvitation('SAVED')
    const calls = stubApi({ 'GET /accounts/me': { body: account }, 'POST /family/invitations/preview': { body: preview } })
    renderPage('')
    await screen.findByRole('button', { name: 'Aceptar' })
    expect(calls.find((c) => c.path === '/family/invitations/preview')?.body).toEqual({ token: 'SAVED' })
  })

  it('shows what the invitation offers, with the medical-data warning, and never sends the token in an address', async () => {
    const calls = stubApi({ 'GET /accounts/me': { body: account }, 'POST /family/invitations/preview': { body: preview } })
    renderPage()

    expect(await screen.findByRole('heading', { name: 'Ana te invita a su familia' })).toBeInTheDocument()
    expect(screen.getByText(/Tutor/)).toBeInTheDocument()
    expect(screen.getByText(/datos médicos de dos menores/)).toBeInTheDocument()
    expect(screen.getByText('papa@example.com')).toBeInTheDocument()
    expect(calls.every((c) => !c.url.includes('SECRET'))).toBe(true)
  })

  it('clears the way back once the person is in', async () => {
    savePendingInvitation('SECRET')
    stubApi({ 'GET /accounts/me': { body: account }, 'POST /family/invitations/preview': { body: preview } })
    renderPage()
    await screen.findByRole('button', { name: 'Aceptar' })
    expect(readPendingInvitation()).toBeNull()
  })

  it('accepts and goes to the home with the shared children', async () => {
    const calls = stubApi({
      'GET /accounts/me': { body: account },
      'POST /family/invitations/preview': { body: preview },
      'POST /family/invitations/accept': { body: { id: 'm1', role: 'tutor', name: 'Luis' } },
    })
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Aceptar' }))

    expect(await screen.findByText('home')).toBeInTheDocument()
    expect(calls.find((c) => c.path === '/family/invitations/accept')?.body).toEqual({ token: 'SECRET' })
  })

  it('declines and goes to the home', async () => {
    const calls = stubApi({ 'GET /accounts/me': { body: account }, 'POST /family/invitations/preview': { body: preview } })
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Rechazar' }))
    expect(await screen.findByText('home')).toBeInTheDocument()
    expect(calls.some((c) => c.path === '/family/invitations/decline')).toBe(true)
  })

  it.each([
    ['email_mismatch', 403, /otro correo/],
    ['email_not_verified', 403, /no está verificado/],
    ['already_in_family', 409, /familia de otra persona/],
    ['family_full', 422, /máximo de personas/],
    ['invitation_not_found', 404, /ya no sirve/],
    ['account_required', 409, /necesitas tu cuenta/],
    ['internal_error', 500, /No pudimos completar esto/],
  ])('explains a refusal of %s when accepting', async (error, status, text) => {
    stubApi({
      'GET /accounts/me': { body: account },
      'POST /family/invitations/preview': { body: preview },
      'POST /family/invitations/accept': { status, body: { error } },
    })
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Aceptar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(text)
    expect(screen.queryByText('home')).not.toBeInTheDocument()
  })

  it('says the plan is the reason when the family stopped paying before the person accepted', async () => {
    stubApi({
      'GET /accounts/me': { body: account },
      'POST /family/invitations/preview': { body: preview },
      'POST /family/invitations/accept': { status: 422, body: { error: 'freemium_consultation_limit_exceeded', reason: 'family' } },
    })
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Aceptar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/ya no tiene el plan completo/)
  })

  it('does not offer to accept to a session whose e-mail is not the invited one: it offers to log out', async () => {
    const signOut = session(true)
    stubApi({ 'GET /accounts/me': { body: account }, 'POST /family/invitations/preview': { body: { ...preview, emailMatches: false } } })
    const user = userEvent.setup()
    renderPage()

    expect(await screen.findByText(/Entraste como/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Aceptar' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    expect(signOut).toHaveBeenCalled()
  })

  it('does not offer to accept to the owner of a family with people in it: it points to Familia', async () => {
    stubApi({ 'GET /accounts/me': { body: account }, 'POST /family/invitations/preview': { body: { ...preview, ownerHasGuests: true } } })
    renderPage()

    expect(await screen.findByText(/Antes de unirte a otra familia/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir a Familia' })).toHaveAttribute('href', '/familia')
    expect(screen.queryByRole('button', { name: 'Aceptar' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Rechazar' })).toBeInTheDocument()
  })

  it('shows the same notice when the server refuses with owner_has_guests (another tab changed the family)', async () => {
    stubApi({
      'GET /accounts/me': { body: account },
      'POST /family/invitations/preview': { body: preview },
      'POST /family/invitations/accept': { status: 409, body: { error: 'owner_has_guests' } },
    })
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Aceptar' }))

    expect(await screen.findByText(/Antes de unirte a otra familia/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir a Familia' })).toHaveAttribute('href', '/familia')
    expect(screen.queryByRole('button', { name: 'Aceptar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('tells a link that was used, expired or canceled that it no longer works', async () => {
    savePendingInvitation('SECRET')
    stubApi({ 'GET /accounts/me': { body: account }, 'POST /family/invitations/preview': { status: 404, body: { error: 'invitation_not_found' } } })
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Esta liga ya no sirve' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir a PediTrack' })).toHaveAttribute('href', '/home')
  })

  it('offers to try again when the invitation cannot be read', async () => {
    let fail = true
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const path = new URL(String(input)).pathname
        if (path === '/accounts/me') return { ok: true, status: 200, json: async () => account } as Response
        if (fail) return { ok: false, status: 500, json: async () => ({}) } as Response
        return { ok: true, status: 200, json: async () => preview } as Response
      }),
    )
    const user = userEvent.setup()
    renderPage()
    const retry = await screen.findByRole('button', { name: 'Reintentar' })
    fail = false
    await user.click(retry)
    expect(await screen.findByRole('button', { name: 'Aceptar' })).toBeInTheDocument()
  })

  it('asks a person with no PediTrack account for their name and creates one with no children', async () => {
    let created = false
    const calls: { method: string; path: string; body?: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const path = new URL(String(input)).pathname
        const method = init?.method ?? 'GET'
        const legal = legalAnswer(input)
        if (legal) return legal
        calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined })
        if (path === '/accounts/me' && !created) return { ok: false, status: 404, json: async () => ({ error: 'account_not_found_for_session' }) } as Response
        if (path === '/accounts/me') return { ok: true, status: 200, json: async () => account } as Response
        if (method === 'POST' && path === '/accounts') {
          created = true
          return { ok: true, status: 201, json: async () => account } as Response
        }
        return { ok: true, status: 200, json: async () => preview } as Response
      }),
    )
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Continuar' }))
    expect(screen.getAllByText('Escribe tu nombre.')).toHaveLength(2)
    await user.type(screen.getByLabelText('Nombre'), 'Luis')
    await user.type(screen.getByLabelText('Apellido'), '1234')
    expect(screen.getByText(/Usa solo letras/)).toBeInTheDocument()
    await user.clear(screen.getByLabelText('Apellido'))
    await user.type(screen.getByLabelText('Apellido'), 'Pérez')
    await checkAllBoxes(user)
    await user.click(screen.getByRole('button', { name: 'Continuar' }))

    expect(await screen.findByRole('button', { name: 'Aceptar' })).toBeInTheDocument()
    expect(calls.find((c) => c.method === 'POST' && c.path === '/accounts')?.body).toEqual({ firstName: 'Luis', lastName: 'Pérez', children: [], legalAcceptance: sentAcceptance() })
  })

  it('says so when the account cannot be created', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const legal = legalAnswer(input)
        if (legal) return legal
        const path = new URL(String(input)).pathname
        if (path === '/accounts/me') return { ok: false, status: 404, json: async () => ({}) } as Response
        if (init?.method === 'POST' && path === '/accounts') return { ok: false, status: 500, json: async () => ({ message: 'boom' }) } as Response
        return { ok: true, status: 200, json: async () => preview } as Response
      }),
    )
    const user = userEvent.setup()
    renderPage()
    await user.type(await screen.findByLabelText('Nombre'), 'Luis')
    await user.type(screen.getByLabelText('Apellido'), 'Pérez')
    await checkAllBoxes(user)
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/No pudimos crear tu cuenta/)
  })

  /** A person with no account; `POST /accounts` answers `rejection`. */
  function newPerson(rejection: { status: number; error: string }) {
    const posts: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const legal = legalAnswer(input)
        if (legal) return legal
        const path = new URL(String(input)).pathname
        if (path === '/accounts/me') return { ok: false, status: 404, json: async () => ({}) } as Response
        if (init?.method === 'POST' && path === '/accounts') {
          posts.push(init.body)
          return { ok: false, status: rejection.status, json: async () => ({ error: rejection.error }) } as Response
        }
        return { ok: true, status: 200, json: async () => preview } as Response
      }),
    )
    return posts
  }

  it('asks for the three boxes between the last name and «Continuar»', async () => {
    const posts = newPerson({ status: 500, error: '' })
    const user = userEvent.setup()
    renderPage()
    const boxes = await screen.findAllByRole('checkbox')
    const after = (x: Node, y: Node) => Boolean(x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING)
    expect(after(screen.getByLabelText('Apellido'), boxes[0])).toBe(true)
    expect(after(boxes[2], screen.getByRole('button', { name: 'Continuar' }))).toBe(true)

    await user.type(screen.getByLabelText('Nombre'), 'Luis')
    await user.type(screen.getByLabelText('Apellido'), 'Pérez')
    await user.click(screen.getByRole('button', { name: 'Continuar' }))

    expect(boxes[0]).toHaveFocus()
    expect(screen.getAllByText('Marca esta casilla para continuar.')).toHaveLength(3)
    expect(posts).toHaveLength(0)
  })

  it('points at the names and the boxes at once, starting by the first name', async () => {
    newPerson({ status: 500, error: '' })
    const user = userEvent.setup()
    renderPage()
    await screen.findAllByRole('checkbox')

    await user.click(screen.getByRole('button', { name: 'Continuar' }))

    expect(screen.getAllByText('Escribe tu nombre.')).toHaveLength(2)
    expect(screen.getAllByText('Marca esta casilla para continuar.')).toHaveLength(3)
    expect(screen.getByLabelText('Nombre')).toHaveFocus()
  })

  it.each([
    [409, 'legal_version_outdated', /Los documentos cambiaron/],
    [400, 'legal_acceptance_incomplete', /No pudimos registrar tu aceptación/],
  ])('explains a %i %s and lets the person try again', async (status, error, message) => {
    newPerson({ status, error })
    const user = userEvent.setup()
    renderPage()
    await user.type(await screen.findByLabelText('Nombre'), 'Luis')
    await user.type(screen.getByLabelText('Apellido'), 'Pérez')
    await checkAllBoxes(user)

    await user.click(screen.getByRole('button', { name: 'Continuar' }))

    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(screen.queryByText(/Revisa tu conexión e inténtalo/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeEnabled()
  })

  it('offers to try again when the account cannot be read', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) =>
        new URL(String(input)).pathname === '/accounts/me'
          ? ({ ok: false, status: 500, json: async () => ({}) } as Response)
          : ({ ok: true, status: 200, json: async () => preview } as Response),
      ),
    )
    renderPage()
    expect(await screen.findByRole('heading', { name: 'No pudimos cargar tu cuenta' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
  })
})

// Specs/096: the person's own plan, before and after accepting.
describe('InvitationPage and the own plan', () => {
  const renewing = {
    available: true,
    price: { amount: 499, currency: 'MXN', period: 'year' },
    canSubscribe: false,
    blockedReason: 'already_paid',
    coveredBy: null,
    subscription: { status: 'active', paidThrough: '2027-03-12T12:00:00Z', renews: true, nextRenewalAt: '2027-03-12T12:00:00Z', graceUntil: null, endedAt: null, checkoutUrl: null },
  }
  const canceled = { ...renewing, subscription: { ...renewing.subscription, renews: false, status: 'canceled' } }
  const paidAccount = { ...account, plan: 'paid' }
  const base = { 'GET /accounts/me': { body: account }, 'POST /family/invitations/preview': { body: preview }, 'POST /family/invitations/accept': { body: { id: 'm1' } } }
  const cancelCalls = (calls: { method: string; path: string }[]) => calls.filter((c) => c.path === '/accounts/a1/subscription/cancel')
  const notFound = { status: 404, body: { error: 'not_found' } }

  async function acceptWithRenewal(user: ReturnType<typeof userEvent.setup>) {
    await screen.findByText(/Tu plan propio sigue activo/)
    await user.click(screen.getByRole('button', { name: 'Aceptar' }))
  }
  async function openCancelDialog(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole('button', { name: 'Cancelar mi renovación' }))
    return screen.findByRole('dialog')
  }

  it('says before accepting that the own plan keeps renewing, with the date, and still offers to accept', async () => {
    stubApi({ ...base, 'GET /accounts/a1/subscription': { body: renewing } })
    renderPage()
    expect(await screen.findByText(/Tu plan propio sigue activo/)).toBeInTheDocument()
    expect(screen.getByText(/Se renueva el 12 mar 2027/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Aceptar' })).toBeInTheDocument()
  })

  it('says the family includes the plan when it was given by hand (no subscription)', async () => {
    stubApi({ ...base, 'GET /accounts/me': { body: paidAccount }, 'GET /accounts/a1/subscription': notFound })
    renderPage()
    expect(await screen.findByText('La familia de Ana incluye el plan completo para ti.')).toBeInTheDocument()
    expect(screen.queryByText(/Tu plan propio sigue activo/)).not.toBeInTheDocument()
  })

  it('says nothing about the plan when the subscription is canceled, and never blocks Aceptar', async () => {
    stubApi({ ...base, 'GET /accounts/a1/subscription': { body: canceled } })
    renderPage()
    await screen.findByRole('button', { name: 'Aceptar' })
    expect(screen.queryByText(/plan propio/)).not.toBeInTheDocument()
    expect(screen.queryByText(/incluye el plan completo/)).not.toBeInTheDocument()
  })

  it('does not block Aceptar when reading the subscription fails', async () => {
    stubApi({ ...base, 'GET /accounts/a1/subscription': { status: 500, body: { error: 'internal_error' } } })
    renderPage()
    expect(await screen.findByRole('button', { name: 'Aceptar' })).toBeEnabled()
    expect(screen.queryByText(/plan propio/)).not.toBeInTheDocument()
  })

  it('shows no plan notice to a person who owns a family with guests', async () => {
    stubApi({ ...base, 'POST /family/invitations/preview': { body: { ...preview, ownerHasGuests: true } }, 'GET /accounts/a1/subscription': { body: renewing } })
    renderPage()
    await screen.findByText(/Antes de unirte a otra familia/)
    expect(screen.queryByText(/Tu plan propio sigue activo/)).not.toBeInTheDocument()
  })

  it('after accepting with a renewing plan stays on the card with the focus on «Ahora no», and cancels nothing by itself', async () => {
    const calls = stubApi({ ...base, 'GET /accounts/a1/subscription': { body: renewing } })
    const user = userEvent.setup()
    renderPage()
    await acceptWithRenewal(user)

    expect(await screen.findByText('Ya eres parte de la familia de Ana.')).toBeInTheDocument()
    expect(screen.getByText(/se renueva el 12 mar 2027/)).toBeInTheDocument()
    expect(screen.getByText(/No hay reembolso/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar mi renovación' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ahora no' })).toHaveFocus()
    expect(screen.queryByText('home')).not.toBeInTheDocument()
    expect(cancelCalls(calls)).toHaveLength(0)
  })

  it('«Ahora no» goes home and never cancels the renewal', async () => {
    const calls = stubApi({ ...base, 'GET /accounts/a1/subscription': { body: renewing } })
    const user = userEvent.setup()
    renderPage()
    await acceptWithRenewal(user)
    await user.click(await screen.findByRole('button', { name: 'Ahora no' }))

    expect(await screen.findByText('home')).toBeInTheDocument()
    expect(cancelCalls(calls)).toHaveLength(0)
  })

  it('«Ahora no» goes to the choice about own children when the person has them', async () => {
    const withChild = { ...account, children: [{ id: 'c1', firstName: 'Luis', lastName: 'Jr', birthDate: '2020-01-01', height: null, weight: null }] }
    stubApi({ ...base, 'GET /accounts/me': { body: withChild }, 'GET /accounts/a1/subscription': { body: renewing } })
    const user = userEvent.setup()
    renderPage()
    await acceptWithRenewal(user)
    await user.click(await screen.findByRole('button', { name: 'Ahora no' }))
    expect(await screen.findByText('como seguir')).toBeInTheDocument()
  })

  it('NEVER cancels the renewal without the confirmation: the button only opens the dialog and «Volver» closes it without a call', async () => {
    const calls = stubApi({ ...base, 'GET /accounts/a1/subscription': { body: renewing } })
    const user = userEvent.setup()
    renderPage()
    await acceptWithRenewal(user)
    const dialog = await openCancelDialog(user)

    expect(within(dialog).getByText('¿Cancelar la renovación?')).toBeInTheDocument()
    expect(cancelCalls(calls)).toHaveLength(0)
    await user.click(within(dialog).getByRole('button', { name: 'Volver' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(cancelCalls(calls)).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Cancelar mi renovación' })).toBeInTheDocument()
  })

  it('cancels only after the confirmation, says it is done and continues home', async () => {
    const calls = stubApi({ ...base, 'GET /accounts/a1/subscription': { body: renewing }, 'POST /accounts/a1/subscription/cancel': { body: canceled } })
    const user = userEvent.setup()
    renderPage()
    await acceptWithRenewal(user)
    const dialog = await openCancelDialog(user)
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar renovación' }))

    expect(await screen.findByText('Listo: tu renovación quedó cancelada. Conservas tu plan hasta el 12 mar 2027.')).toBeInTheDocument()
    expect(cancelCalls(calls)).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Ahora no' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(await screen.findByText('home')).toBeInTheDocument()
  })

  it('says the renewal was not changed when canceling fails, gives the note and lets the person retry', async () => {
    const calls = stubApi({
      ...base,
      'GET /accounts/a1/subscription': { body: renewing },
      'POST /accounts/a1/subscription/cancel': [{ status: 502, body: { error: 'provider_error' } }, { body: canceled }],
    })
    const user = userEvent.setup()
    renderPage()
    await acceptWithRenewal(user)
    const dialog = await openCancelDialog(user)
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar renovación' }))

    expect(await within(dialog).findByText(/No se pudo cancelar la renovación. No se cambió nada./)).toBeInTheDocument()
    expect(within(dialog).getByText(/También puedes hacerlo después en Planes./)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar renovación' }))
    expect(await screen.findByText(/Listo: tu renovación quedó cancelada/)).toBeInTheDocument()
    expect(cancelCalls(calls)).toHaveLength(2)
  })

  it('lets the person close the dialog after a failure and tap «Ahora no» with the renewal untouched', async () => {
    stubApi({
      ...base,
      'GET /accounts/a1/subscription': { body: renewing },
      'POST /accounts/a1/subscription/cancel': { status: 502, body: { error: 'provider_error' } },
    })
    const user = userEvent.setup()
    renderPage()
    await acceptWithRenewal(user)
    const dialog = await openCancelDialog(user)
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar renovación' }))
    await within(dialog).findByText(/No se cambió nada/)
    await user.click(within(dialog).getByRole('button', { name: 'Volver' }))
    await user.click(screen.getByRole('button', { name: 'Ahora no' }))
    expect(await screen.findByText('home')).toBeInTheDocument()
  })

  it('goes straight home after accepting with a plan given by hand', async () => {
    stubApi({ ...base, 'GET /accounts/me': { body: paidAccount }, 'GET /accounts/a1/subscription': notFound })
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Aceptar' }))
    expect(await screen.findByText('home')).toBeInTheDocument()
  })

  /** Same stub, but the subscription's answer is held until the test lets it go (or never). */
  function holdSubscription(routes: Routes): { release: (reply: Reply) => void } {
    stubApi(routes)
    const original = globalThis.fetch
    let release: (reply: Reply) => void = () => {}
    const held = new Promise<Reply>((resolve) => {
      release = resolve
    })
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (new URL(String(input)).pathname !== '/accounts/a1/subscription') return original(input, init)
        const reply = await held
        return { ok: true, status: 200, json: async () => reply.body ?? {} } as Response
      }),
    )
    return { release }
  }

  it('waits for a slow subscription after accepting: tapping Aceptar before it loads still shows the step to cancel', async () => {
    const { release } = holdSubscription(base)
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Aceptar' }))
    expect(await screen.findByRole('button', { name: 'Aceptando…' })).toBeInTheDocument()
    expect(screen.queryByText('home')).not.toBeInTheDocument()

    release({ body: renewing })
    expect(await screen.findByText('Ya eres parte de la familia de Ana.')).toBeInTheDocument()
    expect(screen.queryByText('home')).not.toBeInTheDocument()
  })

  it('does not wait forever: when the subscription never answers, it goes where it always went after the limit', async () => {
    holdSubscription(base)
    renderPage()
    await screen.findByRole('button', { name: 'Aceptar' })
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) })
      await user.click(screen.getByRole('button', { name: 'Aceptar' }))
      expect(screen.queryByText('home')).not.toBeInTheDocument()
      await vi.advanceTimersByTimeAsync(5000)
      expect(await screen.findByText('home')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not show the notice of a plan given by hand while the subscription loads, and shows the right one when it arrives', async () => {
    const { release } = holdSubscription({ ...base, 'GET /accounts/me': { body: paidAccount } })
    renderPage()
    await screen.findByRole('button', { name: 'Aceptar' })
    expect(screen.queryByText('La familia de Ana incluye el plan completo para ti.')).not.toBeInTheDocument()

    release({ body: renewing })
    expect(await screen.findByText(/Tu plan propio sigue activo/)).toBeInTheDocument()
    expect(screen.queryByText('La familia de Ana incluye el plan completo para ti.')).not.toBeInTheDocument()
  })

  it('does not show the error of a failed cancel again when the dialog is closed and opened', async () => {
    stubApi({
      ...base,
      'GET /accounts/a1/subscription': { body: renewing },
      'POST /accounts/a1/subscription/cancel': { status: 502, body: { error: 'provider_error' } },
    })
    const user = userEvent.setup()
    renderPage()
    await acceptWithRenewal(user)
    const dialog = await openCancelDialog(user)
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar renovación' }))
    await within(dialog).findByText(/No se cambió nada/)
    await user.click(within(dialog).getByRole('button', { name: 'Volver' }))

    const again = await openCancelDialog(user)
    expect(within(again).queryByText(/No se cambió nada/)).not.toBeInTheDocument()
  })

  it('moves the focus to «Continuar» after canceling', async () => {
    stubApi({ ...base, 'GET /accounts/a1/subscription': { body: renewing }, 'POST /accounts/a1/subscription/cancel': { body: canceled } })
    const user = userEvent.setup()
    renderPage()
    await acceptWithRenewal(user)
    const dialog = await openCancelDialog(user)
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar renovación' }))
    const next = await screen.findByRole('button', { name: 'Continuar' })
    expect(next).toHaveFocus()
  })

  it('says in the receipt the date the server returned after canceling, not the one read before', async () => {
    const returned = { ...canceled, subscription: { ...canceled.subscription, paidThrough: '2027-04-20T12:00:00Z' } }
    stubApi({ ...base, 'GET /accounts/a1/subscription': { body: renewing }, 'POST /accounts/a1/subscription/cancel': { body: returned } })
    const user = userEvent.setup()
    renderPage()
    await acceptWithRenewal(user)
    const dialog = await openCancelDialog(user)
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar renovación' }))
    expect(await screen.findByText('Listo: tu renovación quedó cancelada. Conservas tu plan hasta el 20 abr 2027.')).toBeInTheDocument()
  })

  it.each([false, true])('shows the notice, the step and the dialog in the layout with desktop=%s', async (desktop) => {
    stubMatchMedia(desktop)
    stubApi({ ...base, 'GET /accounts/a1/subscription': { body: renewing } })
    const user = userEvent.setup()
    renderPage()
    await acceptWithRenewal(user)
    expect(await screen.findByText('Ya eres parte de la familia de Ana.')).toBeInTheDocument()
    expect(await openCancelDialog(user)).toBeInTheDocument()
  })
})
