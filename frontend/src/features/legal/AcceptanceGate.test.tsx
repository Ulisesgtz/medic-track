import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { useAuth } from '@clerk/react'
import { useRef, useState } from 'react'
import { account, callsOf, stubApi, type Reply } from '../account/account.test-utils'
import type { Account, AccountLegal } from '../home/types'
import { LEGAL_PENDING_EVENT } from '../../shared/accountPause'
import { reportNetworkFailure, reportReachable, resetConnectivity } from '../../shared/offline/connectivity'
import { useDialogKeyboard } from '../../shared/ui/useDialogKeyboard'
import { AcceptanceGate } from './AcceptanceGate'
// Loaded beforehand, so the first test doesn't wait for the lazy chunk to be transformed.
import './AcceptanceRequest'
import { checkAllBoxes, legalCurrent } from './legal.test-utils'

// specs/111 (research R5): the request over the routes, which stay mounted and inert underneath.

vi.mock('@clerk/react', () => ({ useAuth: vi.fn() }))

const outdated: AccountLegal = {
  status: 'outdated',
  acceptedAt: '2026-12-01T10:00:00Z',
  termsVersion: '2026-12-01',
  privacyVersion: '2026-12-01',
  changes: [],
}
const accepted: AccountLegal = { ...outdated, status: 'accepted' }
const ME = 'GET /accounts/me'
const TITLE = 'Actualizamos nuestros documentos'

const signedIn = (isSignedIn = true) =>
  vi.mocked(useAuth).mockReturnValue({ isSignedIn, getToken: async () => 'tok' } as unknown as ReturnType<typeof useAuth>)

const value = (legal?: AccountLegal, over: Record<string, unknown> = {}) => account({ plan: 'free', legal, ...over }) as unknown as Account

/** A window of the screen underneath, with the app's shared keyboard. */
function UnderDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDivElement>(null)
  const first = useRef<HTMLButtonElement>(null)
  useDialogKeyboard(dialog, first, first, false, onClose)
  return (
    <div ref={dialog} role="dialog" aria-label="De abajo">
      <button ref={first}>Uno</button>
    </div>
  )
}

const closedUnder = vi.fn()
const sectionFetch = vi.fn()

function Form() {
  const [window_, setWindow] = useState(false)
  useQuery({ queryKey: ['section'], queryFn: sectionFetch, retry: false })
  return (
    <>
      <input aria-label="Nota" />
      <button onClick={() => setWindow(true)}>Abrir ventana</button>
      <Link to="/cuenta/eliminar">ir a eliminar</Link>
      {window_ && <UnderDialog onClose={closedUnder} />}
    </>
  )
}

function setup({ cached, path = '/home', routes = {} }: { cached?: Account; path?: string; routes?: Record<string, Reply | (() => Reply)> } = {}) {
  const mock = stubApi({ 'GET /legal/current': { body: legalCurrent() }, 'POST /accounts/a1/legal-acceptance': { body: accepted }, ...routes })
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  if (cached) queryClient.setQueryData(['accounts', 'me'], cached)
  const tree = () => (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <AcceptanceGate>
          <Routes>
            <Route path="/cuenta/eliminar" element={<Link to="/home">volver</Link>} />
            <Route path="*" element={<Form />} />
          </Routes>
        </AcceptanceGate>
      </MemoryRouter>
    </QueryClientProvider>
  )
  const view = render(tree())
  return { ...view, mock, queryClient, user: userEvent.setup(), rerenderGate: () => view.rerender(tree()) }
}

const request = () => screen.queryByRole('dialog', { name: TITLE })
const appears = () => screen.findByRole('dialog', { name: TITLE })
const becomes = (queryClient: QueryClient, legal: AccountLegal) => act(() => void queryClient.setQueryData(['accounts', 'me'], value(legal)))
const serverSays409 = () => act(() => void window.dispatchEvent(new Event(LEGAL_PENDING_EVENT)))

beforeEach(() => {
  signedIn()
  closedUnder.mockClear()
  sectionFetch.mockReset().mockResolvedValue('ok')
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }))
})
afterEach(() => {
  vi.unstubAllGlobals()
  resetConnectivity()
})

describe('AcceptanceGate', () => {
  it('never asks for the account on its own, and `legal` absent is not pending', async () => {
    const first = setup()
    await act(async () => {})
    expect(callsOf(first.mock)).not.toContain(ME)
    first.unmount()
    const second = setup({ cached: value(undefined) })
    expect(request()).not.toBeInTheDocument()
    expect(callsOf(second.mock)).not.toContain(ME)
  })

  it('many 409s at once read the account once, and it appears', async () => {
    const { mock } = setup({ routes: { [ME]: { body: value(outdated) } } })
    await act(async () => {
      for (let i = 0; i < 5; i++) window.dispatchEvent(new Event(LEGAL_PENDING_EVENT))
    })
    expect(await appears()).toBeInTheDocument()
    expect(callsOf(mock).filter((call) => call === ME)).toHaveLength(1)
  })

  it('409s that arrive while it is reading the account don’t start the read again', async () => {
    let answer: () => void = () => {}
    const { mock } = setup({ cached: value(accepted), routes: { [ME]: { body: value(outdated) } } })
    const reply = mock.getMockImplementation()!
    mock.mockImplementation(async (input: string, init?: RequestInit) => {
      if (String(input).endsWith('/accounts/me')) await new Promise<void>((resolve) => (answer = resolve))
      return reply(input, init)
    })
    for (let i = 0; i < 3; i++) await serverSays409()
    expect(callsOf(mock).filter((call) => call === ME)).toHaveLength(1)
    await act(async () => answer())
    expect(await appears()).toBeInTheDocument()
  })

  it('a read of the account that fails is not repeated on its own', async () => {
    const { mock } = setup({ routes: { [ME]: { status: 500, body: {} } } })
    await serverSays409()
    // Longer than the first retry would wait (1 s).
    await act(() => new Promise((resolve) => setTimeout(resolve, 1200)))
    expect(callsOf(mock).filter((call) => call === ME)).toHaveLength(1)
  })

  it('does not ask for the account of whoever signs in after logging out', async () => {
    const { mock, queryClient, rerenderGate } = setup({ routes: { [ME]: { body: value(outdated) } } })
    await serverSays409()
    await appears()
    signedIn(false)
    act(() => queryClient.clear())
    rerenderGate()
    expect(request()).not.toBeInTheDocument()
    const before = callsOf(mock).filter((call) => call === ME).length
    signedIn()
    rerenderGate()
    await act(async () => {})
    expect(callsOf(mock).filter((call) => call === ME)).toHaveLength(before)
  })

  it('keeps what was typed: the screen stays mounted and inert, and comes back usable', async () => {
    const { container, queryClient, user } = setup({ cached: value(accepted) })
    const field = screen.getByRole('textbox', { name: 'Nota' })
    await user.type(field, 'fiebre')
    await becomes(queryClient, outdated)
    const dialog = await appears()
    expect(container).toHaveAttribute('inert')
    expect(dialog.closest('[inert]')).toBeNull()
    await checkAllBoxes(user)
    await user.click(screen.getByRole('button', { name: 'Aceptar y continuar' }))
    await waitFor(() => expect(request()).not.toBeInTheDocument())
    expect(container).not.toHaveAttribute('inert')
    expect(screen.getByRole('textbox', { name: 'Nota' })).toBe(field)
    expect(field).toHaveValue('fiebre')
    expect(field).toHaveFocus()
    expect(document.documentElement.style.overflow).not.toBe('hidden')
  })

  it('asks again, once accepted, for what had been refused', async () => {
    sectionFetch.mockRejectedValueOnce(new Error('409'))
    const { user } = setup({ cached: value(outdated) })
    await appears()
    await checkAllBoxes(user)
    await user.click(screen.getByRole('button', { name: 'Aceptar y continuar' }))
    await waitFor(() => expect(sectionFetch).toHaveBeenCalledTimes(2))
  })

  it('a window already open underneath gets neither Escape nor Tab nor the focus', async () => {
    const { queryClient, user } = setup({ cached: value(accepted) })
    await user.click(screen.getByRole('button', { name: 'Abrir ventana' }))
    await becomes(queryClient, outdated)
    const dialog = await appears()
    const boxes = await screen.findAllByRole('checkbox')
    await user.keyboard('{Escape}')
    expect(closedUnder).not.toHaveBeenCalled()
    for (let i = 0; i < 20; i++) {
      await user.tab({ shift: i > 9 })
      expect(dialog).toContainElement(document.activeElement as HTMLElement)
    }
    boxes[0].focus()
    expect(request()).toBeInTheDocument()
    expect(document.documentElement.style.overflow).toBe('hidden')
  })

  it('a window added underneath later is inert too', async () => {
    const { queryClient } = setup({ cached: value(outdated) })
    await appears()
    const late = document.createElement('div')
    act(() => void document.body.appendChild(late))
    await waitFor(() => expect(late).toHaveAttribute('inert'))
    await becomes(queryClient, accepted)
    await waitFor(() => expect(late).not.toHaveAttribute('inert'))
    late.remove()
  })

  it('its own windows work: the document and the cancellation, closed with Escape without closing the request', async () => {
    const { user } = setup({
      cached: value(outdated, { plan: 'paid' }),
      routes: {
        'GET /legal/documents/terms': { body: { document: 'terms', version: '2026-12-28', publishedOn: '2026-12-28', draft: false, markdown: 'Texto.' } },
        'GET /accounts/a1/subscription': {
          body: { available: true, subscription: { status: 'active', paidThrough: '2027-10-15T12:00:00', nextRenewalAt: null } },
        },
      },
    })
    await appears()
    const link = await screen.findByRole('link', { name: 'Términos y condiciones' })
    await user.click(link)
    const document_ = await screen.findByRole('dialog', { name: 'Términos y condiciones' })
    expect(document_.closest('[inert]')).toBeNull()
    await user.tab()
    expect(document_).toContainElement(document.activeElement as HTMLElement)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Términos y condiciones' })).not.toBeInTheDocument()
    expect(link).toHaveFocus()

    const button = await screen.findByRole('button', { name: 'Cancelar renovación' })
    await user.click(button)
    const confirm = screen.getByRole('dialog', { name: '¿Cancelar la renovación?' })
    expect(confirm.closest('[inert]')).toBeNull()
    for (let i = 0; i < 5; i++) {
      await user.tab()
      expect(confirm).toContainElement(document.activeElement as HTMLElement)
    }
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: '¿Cancelar la renovación?' })).not.toBeInTheDocument()
    expect(button).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(within(document.body).getByRole('dialog', { name: TITLE })).toBeInTheDocument()
  })

  it.each([
    '/terminos',
    '/aviso-de-privacidad',
    '/cuenta/eliminar',
    '/signup',
    '/registro/completar',
    '/sso-callback',
    '/login',
    '/recuperar-contrasena',
    '/toma',
    '/hijo',
    '/hijo/hoy',
    '/medico',
  ])('does not appear on %s', (path) => {
    setup({ cached: value(outdated), path })
    expect(request()).not.toBeInTheDocument()
  })

  it('comes back after leaving «Eliminar mi cuenta» without deleting', async () => {
    const { user } = setup({ cached: value(outdated) })
    await appears()
    await user.click(screen.getByRole('link', { name: 'Eliminar mi cuenta' }))
    expect(request()).not.toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'volver' }))
    expect(await appears()).toBeInTheDocument()
  })

  it('does not appear without a connection and comes by itself with it', async () => {
    act(() => reportNetworkFailure())
    setup({ cached: value(outdated) })
    expect(request()).not.toBeInTheDocument()
    act(() => reportReachable())
    expect(await appears()).toBeInTheDocument()
  })

  it('once on screen, losing the connection keeps it and what was ticked', async () => {
    const { user } = setup({ cached: value(outdated) })
    await appears()
    await checkAllBoxes(user)
    act(() => reportNetworkFailure())
    for (const box of screen.getAllByRole('checkbox')) expect(box).toBeChecked()
  })

  it('leaves a paused account and a signed-out visitor alone', () => {
    setup({ cached: value(outdated, { deletion: { scheduledFor: '2027-01-01T00:00:00Z' } }) })
    expect(request()).not.toBeInTheDocument()
    signedIn(false)
    setup({ cached: value(outdated) })
    expect(request()).not.toBeInTheDocument()
  })
})
