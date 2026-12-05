import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import * as persistence from '../../shared/offline/persistence'
import { FamilyPage } from './FamilyPage'
import type { FamilyView } from './types'

const family = (extra: Partial<FamilyView> = {}): FamilyView => ({
  role: 'owner',
  plan: 'paid',
  readOnly: false,
  owner: { id: 'o1', name: 'Ana' },
  members: [],
  invitations: [],
  capacity: { max: 4, used: 1 },
  ...extra,
})

type Reply = { status?: number; body?: unknown }

/** The children `/accounts/me` answers with (reset after each test). */
let meChildren: unknown[] = []

/** One stub for the whole API: `/family` reads, and each write is answered from `writes`. */
function stubApi(read: () => FamilyView, writes: Record<string, Reply> = {}) {
  const calls: { method: string; path: string; body?: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input)).pathname
      const method = init?.method ?? 'GET'
      calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined })
      if (method === 'GET' && path === '/family') {
        try {
          const data = read()
          return { ok: true, status: 200, json: async () => data } as Response
        } catch {
          return { ok: false, status: 500, json: async () => ({}) } as Response
        }
      }
      if (path.startsWith('/accounts/me')) return { ok: true, status: 200, json: async () => ({ id: 'a', firstName: 'Ana', lastName: 'G', plan: 'paid', children: meChildren }) } as Response
      const reply = writes[`${method} ${path}`] ?? { status: 204 }
      const status = reply.status ?? 200
      return { ok: status < 300, status, json: async () => reply.body ?? {} } as Response
    }),
  )
  return calls
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/familia']}>
        <Routes>
          <Route path="/familia" element={<FamilyPage />} />
          <Route path="/planes" element={<p>pantalla de planes</p>} />
          <Route path="/home" element={<p>home</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  meChildren = []
})

describe('FamilyPage', () => {
  it('lists the family: the owner first, then each person with their role, and the places used', async () => {
    stubApi(() =>
      family({
        members: [{ id: 'm1', name: 'Luis', role: 'tutor', childId: null, since: '2026-10-01T10:00:00Z', canRemove: false, you: false }],
        capacity: { max: 4, used: 2 },
      }),
    )
    renderPage()

    const people = within(await screen.findByRole('list', { name: 'Personas de la familia' }))
    expect(people.getAllByRole('listitem')).toHaveLength(2)
    expect(people.getByText('Ana (tú)')).toBeInTheDocument()
    expect(people.getByText('Tutor')).toBeInTheDocument()
    expect(people.getByText(/desde el/)).toBeInTheDocument()
    expect(screen.getByText('2 de 4')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← Inicio' })).toHaveAttribute('href', '/home')
  })

  it('says the places include pending invitations when some are waiting', async () => {
    stubApi(() =>
      family({
        invitations: [{ id: 'i1', email: 'p@x.com', role: 'caregiver', status: 'pending', expiresAt: '2026-10-13T10:00:00Z', childId: null, emailStatus: 'none', emailStatusAt: null }],
        capacity: { max: 4, used: 2 },
      }),
    )
    renderPage()
    expect(await screen.findByText('2 de 4')).toBeInTheDocument()
    expect(screen.getByText('contando invitaciones pendientes')).toBeInTheDocument()
  })

  it('shows the compact plan notice instead of the invite form on the free plan, with the way to the plans', async () => {
    stubApi(() => family({ plan: 'free' }))
    const user = userEvent.setup()
    renderPage()

    expect(await screen.findByRole('heading', { name: 'Compartir con tu familia' })).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Invitar a alguien' })).not.toBeInTheDocument()
    expect(screen.getByText(/MX\$499 al año/)).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Ver el plan completo →' }))
    expect(await screen.findByText('pantalla de planes')).toBeInTheDocument()
  })

  it('tells an invited person whose family stopped paying why they can only view and mark', async () => {
    stubApi(() => family({ role: 'tutor', plan: 'free', readOnly: true }))
    renderPage()
    expect(await screen.findByText(/La familia está en el plan gratuito/)).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Invitar a alguien' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Compartir con tu familia' })).not.toBeInTheDocument()
  })

  it('points the people who manage a child to the child access (specs/047), and nobody else', async () => {
    meChildren = [
      { id: 'c1', firstName: 'Mateo', lastName: 'G', birthDate: '2021-03-14' },
      { id: 'c2', firstName: 'Sofía', lastName: 'G', birthDate: '2020-01-01', role: 'caregiver' },
      { id: 'c3', firstName: 'Leo', lastName: 'G', birthDate: '2020-01-01', role: 'tutor', readOnly: true },
    ]
    stubApi(() => family())
    renderPage()
    const section = await screen.findByRole('region', { name: 'Acceso del hijo en su teléfono' })
    expect(within(section).getByRole('link', { name: 'Acceso de Mateo' })).toHaveAttribute('href', '/children/c1')
    expect(within(section).queryByRole('link', { name: 'Acceso de Sofía' })).not.toBeInTheDocument()
    expect(within(section).queryByRole('link', { name: 'Acceso de Leo' })).not.toBeInTheDocument()
  })

  it('shows no child access summary without children, on the free plan or for a Caregiver', async () => {
    stubApi(() => family())
    const { unmount } = renderPage()
    await screen.findByRole('list', { name: 'Personas de la familia' })
    expect(screen.queryByRole('region', { name: 'Acceso del hijo en su teléfono' })).not.toBeInTheDocument()
    unmount()
    meChildren = [{ id: 'c1', firstName: 'Mateo', lastName: 'G', birthDate: '2021-03-14' }]
    stubApi(() => family({ role: 'caregiver' }))
    renderPage()
    await screen.findByRole('list', { name: 'Personas de la familia' })
    expect(screen.queryByRole('region', { name: 'Acceso del hijo en su teléfono' })).not.toBeInTheDocument()
  })

  it('does not offer a Caregiver the form nor the invitations', async () => {
    stubApi(() => family({ role: 'caregiver' }))
    renderPage()
    await screen.findByRole('list', { name: 'Personas de la familia' })
    expect(screen.queryByRole('form', { name: 'Invitar a alguien' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Invitaciones pendientes' })).not.toBeInTheDocument()
  })

  it('shows an error with Reintentar when the family cannot be read', async () => {
    let fail = true
    stubApi(() => {
      if (fail) throw new Error('boom')
      return family()
    })
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByText(/No pudimos cargar tu familia/)).toBeInTheDocument()
    fail = false
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('list', { name: 'Personas de la familia' })).toBeInTheDocument()
  })

  it('invites somebody, shows the one-time link in the fragment and lets the tutor copy it', async () => {
    const calls = stubApi(() => family(), {
      'POST /family/invitations': {
        status: 201,
        body: { id: 'i1', email: 'papa@example.com', role: 'tutor', status: 'pending', expiresAt: '2026-10-13T10:00:00Z', token: 'TOKEN123' },
      },
    })
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    // After setup(): user-event installs its own clipboard stub, and this one has to win.
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    renderPage()

    await user.type(await screen.findByLabelText('Correo'), 'papa@example.com')
    await user.click(screen.getByRole('button', { name: 'Crear liga' }))

    const link = (await screen.findByLabelText('Liga de invitación')) as HTMLInputElement
    expect(link.value).toBe(`${window.location.origin}/familia/invitacion#TOKEN123`)
    expect(calls.find((c) => c.method === 'POST' && c.path === '/family/invitations')?.body).toEqual({ email: 'papa@example.com', role: 'tutor' })

    await user.click(screen.getByRole('button', { name: 'Copiar liga' }))
    expect(writeText).toHaveBeenCalledWith(link.value)
    expect(await screen.findByText('Liga copiada. Pégala en tu chat.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Listo' }))
    expect(screen.queryByLabelText('Liga de invitación')).not.toBeInTheDocument()
  })

  it('says so when the link cannot be copied', async () => {
    stubApi(() => family(), {
      'POST /family/invitations': { status: 201, body: { id: 'i1', email: 'a@b.com', role: 'caregiver', status: 'pending', expiresAt: '2026-10-13T10:00:00Z', token: 'T' } },
    })
    const user = userEvent.setup()
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('no')) }, configurable: true })
    renderPage()

    await user.type(await screen.findByLabelText('Correo'), 'a@b.com')
    await user.click(screen.getByLabelText(/Cuidador/))
    await user.click(screen.getByRole('button', { name: 'Crear liga' }))
    await user.click(await screen.findByRole('button', { name: 'Copiar liga' }))
    expect(await screen.findByText(/No pudimos copiarla/)).toBeInTheDocument()
  })

  it('validates the e-mail before sending anything', async () => {
    const calls = stubApi(() => family())
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Crear liga' }))
    expect(screen.getByText('Escribe el correo de la persona.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Correo'), 'no-es-correo')
    expect(screen.getByText(/Escribe un correo válido/)).toBeInTheDocument()
    expect(calls.some((c) => c.method === 'POST')).toBe(false)
  })

  it.each([
    ['already_member', 409, /ya tiene acceso/],
    ['invitation_pending', 409, /invitación pendiente/],
    ['family_full', 422, /ya está completa/],
    ['validation_error', 400, /no parece válido/],
    ['internal_error', 500, /No pudimos crear la liga/],
  ])('explains a refusal of %s', async (error, status, text) => {
    stubApi(() => family(), { 'POST /family/invitations': { status, body: { error, message: 'x' } } })
    const user = userEvent.setup()
    renderPage()
    await user.type(await screen.findByLabelText('Correo'), 'a@b.com')
    await user.click(screen.getByRole('button', { name: 'Crear liga' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(text)
  })

  it('opens the plan notice when the server says the plan is no longer paid', async () => {
    stubApi(() => family(), {
      'POST /family/invitations': { status: 422, body: { error: 'freemium_consultation_limit_exceeded', reason: 'family', message: 'x' } },
    })
    const user = userEvent.setup()
    renderPage()
    await user.type(await screen.findByLabelText('Correo'), 'a@b.com')
    await user.click(screen.getByRole('button', { name: 'Crear liga' }))
    expect(await screen.findByRole('dialog')).toHaveTextContent('Compartir con tu familia')
  })

  it('disables inviting when the family is full', async () => {
    stubApi(() => family({ capacity: { max: 4, used: 4 } }))
    renderPage()
    expect(await screen.findByRole('button', { name: 'Crear liga' })).toBeDisabled()
    expect(screen.getByText('Tu familia está completa')).toBeInTheDocument()
  })

  describe('invitations waiting', () => {
    const pending = family({
      invitations: [
        { id: 'i1', email: 'p@x.com', role: 'caregiver', status: 'pending', expiresAt: '2026-10-13T10:00:00Z', childId: null, emailStatus: 'none', emailStatusAt: null },
        { id: 'i2', email: 'old@x.com', role: 'tutor', status: 'expired', expiresAt: '2026-09-01T10:00:00Z', childId: null, emailStatus: 'none', emailStatusAt: null },
      ],
      capacity: { max: 4, used: 2 },
    })

    it('shows each one with its state and expiry', async () => {
      stubApi(() => pending)
      renderPage()
      const list = within(await screen.findByRole('heading', { name: 'Invitaciones pendientes' }).then((h) => h.closest('section')!))
      expect(list.getByText('p@x.com')).toBeInTheDocument()
      expect(list.getByText('Pendiente')).toBeInTheDocument()
      expect(list.getByText('Vencida')).toBeInTheDocument()
    })

    it('sends one again and shows its new link', async () => {
      stubApi(() => pending, {
        'POST /family/invitations/i2/resend': {
          status: 200,
          body: { id: 'i2', email: 'old@x.com', role: 'tutor', status: 'pending', expiresAt: '2026-10-13T10:00:00Z', token: 'NEW' },
        },
      })
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('button', { name: /Enviar de nuevo a old@x.com/ }))
      expect(((await screen.findByLabelText('Liga de invitación')) as HTMLInputElement).value).toMatch(/#NEW$/)
    })

    it.each([
      [422, { error: 'family_full' }, /ya está completa/],
      [500, { error: 'internal_error' }, /No pudimos enviar la invitación de nuevo/],
    ])('explains why it could not be sent again (%i)', async (status, body, text) => {
      stubApi(() => pending, { 'POST /family/invitations/i1/resend': { status, body } })
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('button', { name: /Enviar de nuevo a p@x.com/ }))
      expect(await screen.findByRole('alert')).toHaveTextContent(text)
    })

    it('opens the plan notice when resending finds the plan no longer paid', async () => {
      stubApi(() => pending, {
        'POST /family/invitations/i1/resend': { status: 422, body: { error: 'freemium_consultation_limit_exceeded', reason: 'family' } },
      })
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('button', { name: /Enviar de nuevo a p@x.com/ }))
      expect(await screen.findByRole('dialog')).toBeInTheDocument()
    })

    it('cancels one and refreshes the list; a failure is explained', async () => {
      let canceled = false
      const calls = stubApi(() => (canceled ? family() : pending), { 'POST /family/invitations/i1/cancel': { status: 204 } })
      const user = userEvent.setup()
      renderPage()
      const cancel = await screen.findByRole('button', { name: /Cancelar la invitación de p@x.com/ })
      canceled = true
      await user.click(cancel)
      await waitFor(() => expect(screen.queryByText('p@x.com')).not.toBeInTheDocument())
      expect(calls.some((c) => c.path === '/family/invitations/i1/cancel')).toBe(true)
    })

    it('explains when canceling fails', async () => {
      stubApi(() => pending, { 'POST /family/invitations/i1/cancel': { status: 404, body: { error: 'invitation_not_found' } } })
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('button', { name: /Cancelar la invitación de p@x.com/ }))
      expect(await screen.findByRole('alert')).toHaveTextContent(/No pudimos cancelar/)
    })

    it('hides the link of an invitation once it is canceled', async () => {
      stubApi(() => pending, {
        'POST /family/invitations/i1/resend': { status: 200, body: { id: 'i1', email: 'p@x.com', role: 'caregiver', status: 'pending', expiresAt: '2026-10-13T10:00:00Z', token: 'L' } },
        'POST /family/invitations/i1/cancel': { status: 204 },
      })
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('button', { name: /Enviar de nuevo a p@x.com/ }))
      await screen.findByLabelText('Liga de invitación')
      await user.click(screen.getByRole('button', { name: /Cancelar la invitación de p@x.com/ }))
      await waitFor(() => expect(screen.queryByLabelText('Liga de invitación')).not.toBeInTheDocument())
    })
  })

  describe('leaving and removing (specs/032)', () => {
    const withCaregiver = () =>
      family({
        members: [{ id: 'm1', name: 'Rosa', role: 'caregiver', childId: null, since: '2026-10-01T10:00:00Z', canRemove: true, you: false }],
        capacity: { max: 4, used: 2 },
      })

    it('offers «Quitar» only where the server says the person can be removed, and asks first', async () => {
      let removed = false
      const calls = stubApi(
        () => (removed ? family() : { ...withCaregiver(), members: [...withCaregiver().members, { id: 'm2', name: 'Luis', role: 'tutor', childId: null, since: '2026-10-01T10:00:00Z', canRemove: false, you: false }] }),
        { 'POST /family/members/m1/remove': { status: 204 } },
      )
      const user = userEvent.setup()
      renderPage()

      expect(await screen.findByRole('button', { name: 'Quitar a Rosa' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Quitar a Luis' })).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Quitar a Rosa' }))

      const dialog = screen.getByRole('dialog', { name: '¿Quitar a Rosa de la familia?' })
      expect(dialog).toHaveTextContent('Las tomas que marcó')
      expect(calls.some((c) => c.path === '/family/members/m1/remove')).toBe(false)

      removed = true
      await user.click(within(dialog).getByRole('button', { name: 'Quitar a Rosa' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(calls.some((c) => c.path === '/family/members/m1/remove')).toBe(true)
      await waitFor(() => expect(screen.queryByText('Rosa')).not.toBeInTheDocument())
    })

    it('cancelling the removal changes nothing', async () => {
      const calls = stubApi(withCaregiver)
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('button', { name: 'Quitar a Rosa' }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(calls.some((c) => c.method === 'POST')).toBe(false)
    })

    it('explains a removal that failed and keeps the dialog open', async () => {
      stubApi(withCaregiver, { 'POST /family/members/m1/remove': { status: 500, body: { error: 'internal_error' } } })
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('button', { name: 'Quitar a Rosa' }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Quitar a Rosa' }))
      expect(await screen.findByRole('alert')).toHaveTextContent(/No pudimos quitar el acceso/)
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    })

    it('says so when somebody is a Tutor (they cannot be removed by another person)', async () => {
      stubApi(withCaregiver, { 'POST /family/members/m1/remove': { status: 403, body: { error: 'cannot_remove_tutor' } } })
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('button', { name: 'Quitar a Rosa' }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Quitar a Rosa' }))
      expect(await screen.findByRole('alert')).toHaveTextContent(/Un Tutor no puede ser quitado/)
    })

    it('closes quietly when the person was already gone (another device)', async () => {
      stubApi(withCaregiver, { 'POST /family/members/m1/remove': { status: 404, body: { error: 'member_not_found' } } })
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('button', { name: 'Quitar a Rosa' }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Quitar a Rosa' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('lets an invited person leave: it asks, says what they keep, and takes them to their home', async () => {
      const calls = stubApi(() => family({ role: 'caregiver' }), { 'POST /family/leave': { status: 204 } })
      const user = userEvent.setup()
      renderPage()

      await user.click(await screen.findByRole('button', { name: 'Salir de esta familia' }))
      const dialog = screen.getByRole('dialog', { name: '¿Salir de la familia de Ana?' })
      expect(dialog).toHaveTextContent('Ninguna copia')
      await user.click(within(dialog).getByRole('button', { name: 'Salir de la familia' }))

      expect(await screen.findByText('home')).toBeInTheDocument()
      expect(calls.some((c) => c.path === '/family/leave')).toBe(true)
    })

    it('forgets the family directory of doctors, also the copy kept on the phone, when the person leaves', async () => {
      const forget = vi.spyOn(persistence, 'forgetDirectories').mockResolvedValue()
      stubApi(() => family({ role: 'caregiver' }), { 'POST /family/leave': { status: 204 } })
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('button', { name: 'Salir de esta familia' }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Salir de la familia' }))
      expect(await screen.findByText('home')).toBeInTheDocument()
      expect(forget).toHaveBeenCalledOnce()
      forget.mockRestore()
    })

    it('does not offer the owner to leave their own family', async () => {
      stubApi(() => family())
      renderPage()
      await screen.findByRole('list', { name: 'Personas de la familia' })
      expect(screen.queryByRole('button', { name: 'Salir de esta familia' })).not.toBeInTheDocument()
    })

    it('explains a failed exit and stays', async () => {
      stubApi(() => family({ role: 'tutor' }), { 'POST /family/leave': { status: 500, body: { error: 'internal_error' } } })
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('button', { name: 'Salir de esta familia' }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Salir de la familia' }))
      expect(await screen.findByRole('alert')).toHaveTextContent(/No pudimos completar la salida/)
    })

    it('offers the read-only person the exit with the neutral notice', async () => {
      stubApi(() => family({ role: 'tutor', plan: 'free', readOnly: true }))
      renderPage()
      expect(await screen.findByText(/La familia está en el plan gratuito/)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Salir de esta familia' })).toBeInTheDocument()
    })

    it('Escape closes the dialog', async () => {
      stubApi(withCaregiver)
      const user = userEvent.setup()
      renderPage()
      await user.click(await screen.findByRole('button', { name: 'Quitar a Rosa' }))
      await user.keyboard('{Escape}')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })
})

// specs/040: the e-mail of an invitation, on the card and in the list.
describe('the e-mail of an invitation', () => {
  afterEach(() => vi.unstubAllGlobals())

  const created = (emailStatus: string) => ({
    status: 201,
    body: { id: 'i1', email: 'papa@example.com', role: 'tutor', status: 'pending', expiresAt: '2026-10-13T10:00:00Z', token: 'TOK', emailStatus, emailStatusAt: '2026-10-12T14:00:00Z' },
  })
  const waiting = (emailStatus: 'none' | 'sending' | 'sent' | 'failed') =>
    family({
      invitations: [
        { id: 'i1', email: 'papa@example.com', role: 'tutor', status: 'pending', expiresAt: '2026-10-13T10:00:00Z', childId: null, emailStatus, emailStatusAt: emailStatus === 'none' ? null : '2026-10-12T14:00:00Z' },
      ],
    })

  async function invite() {
    const user = userEvent.setup()
    renderPage()
    await user.type(await screen.findByLabelText('Correo'), 'papa@example.com')
    await user.click(screen.getByRole('button', { name: 'Crear liga' }))
    return user
  }

  it('says it is sending, then that it was sent, without reloading, and keeps «Copiar liga»', async () => {
    let state: 'sending' | 'sent' = 'sending'
    stubApi(() => waiting(state), { 'POST /family/invitations': created('sending') })
    await invite()

    expect(await screen.findByText('Enviamos la invitación a papa@example.com · enviándose…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copiar liga' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Enviamos la invitación por correo' })).toBeInTheDocument()

    state = 'sent'
    await waitFor(() => expect(screen.getByText('Enviamos la invitación a papa@example.com · enviada ✓')).toBeInTheDocument(), { timeout: 6000 })
    expect(screen.getByRole('button', { name: 'Copiar liga' })).toBeInTheDocument()
  }, 15000)

  it('says it could not be sent and offers the link, without blaming', async () => {
    stubApi(() => waiting('failed'), { 'POST /family/invitations': created('failed') })
    await invite()
    expect(await screen.findByText('No se pudo enviar el correo a papa@example.com. Copia la liga y mándala tú.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Envíale esta liga por mensaje' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copiar liga' })).toBeInTheDocument()
  })

  it('says nothing about e-mail when none was asked', async () => {
    stubApi(() => waiting('none'), { 'POST /family/invitations': created('none') })
    await invite()
    expect(await screen.findByLabelText('Liga de invitación')).toBeInTheDocument()
    expect(screen.queryByText(/Enviamos la invitación/)).not.toBeInTheDocument()
    expect(screen.queryByText(/No se pudo enviar el correo/)).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Envíale esta liga por mensaje' })).toBeInTheDocument()
  })

  it('works with an answer from before the e-mail existed (no field at all)', async () => {
    stubApi(() => family(), { 'POST /family/invitations': { status: 201, body: { id: 'i1', email: 'a@b.com', role: 'tutor', status: 'pending', expiresAt: '2026-10-13T10:00:00Z', token: 'T' } } })
    await invite()
    expect(await screen.findByLabelText('Liga de invitación')).toBeInTheDocument()
    expect(screen.queryByText(/Enviamos la invitación/)).not.toBeInTheDocument()
  })

  it.each([
    ['sending', 'Correo: enviándose…'],
    ['sent', 'Correo enviado'],
    ['failed', 'Correo no enviado'],
  ] as const)('shows the state of the e-mail of each pending invitation: %s', async (status, text) => {
    stubApi(() => waiting(status))
    renderPage()
    expect(await screen.findByTestId('invitation-email-state')).toHaveTextContent(text)
  })

  it('shows no line for an invitation whose e-mail was never asked, nor for an expired one', async () => {
    stubApi(() =>
      family({
        invitations: [
          { id: 'i1', email: 'a@x.com', role: 'tutor', status: 'pending', expiresAt: '2026-10-13T10:00:00Z', childId: null, emailStatus: 'none', emailStatusAt: null },
          { id: 'i2', email: 'b@x.com', role: 'tutor', status: 'expired', expiresAt: '2026-09-01T10:00:00Z', childId: null, emailStatus: 'sent', emailStatusAt: '2026-09-01T10:00:00Z' },
        ],
      }),
    )
    renderPage()
    await screen.findByText('a@x.com')
    expect(screen.queryByTestId('invitation-email-state')).not.toBeInTheDocument()
  })
})
