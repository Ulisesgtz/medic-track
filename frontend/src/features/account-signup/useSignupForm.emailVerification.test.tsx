import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useAuth, useSignIn, useSignUp } from '@clerk/react'
import { AccountSignupForm } from './AccountSignupForm'
import { checkAllBoxes, legalAnswer, legalCurrent, sentAcceptance } from '../legal/legal.test-utils'

// This file exercises the branch the global setupTests.ts mock skips by
// default (status: 'complete', no code step) — Clerk's own email
// verification step (specs/008-autenticacion-cuenta, Historia 1, T028).
vi.mock('@clerk/react', () => ({
  useAuth: vi.fn(),
  useSignUp: vi.fn(),
  useSignIn: vi.fn(),
}))

const logout = vi.hoisted(() => vi.fn(async () => undefined))
vi.mock('../auth/useLogout', () => ({ useLogout: () => logout }))

function stubMatchMedia(matches: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation(() => ({ matches, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  )
}

function renderForm() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/signup']}>
        <Routes>
          <Route path="/signup" element={<AccountSignupForm />} />
          <Route path="/home" element={<div>HOME PAGE</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const byId = (id: string) => document.getElementById(id) as HTMLInputElement

async function fillRequired(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Tu nombre'), 'Ana')
  await user.type(screen.getByLabelText('Tu apellido'), 'Gómez')
  await user.type(screen.getByLabelText('Correo'), 'ana@example.com')
  await user.type(screen.getByLabelText('Contraseña'), 'Secreto123!')
  await user.type(byId('children.0.firstName'), 'Luis')
  await user.type(byId('children.0.lastName'), 'Gómez')
  await user.type(byId('children.0.birthDate'), '2020-01-15')
  await checkAllBoxes(user)
}

function mockSignUp(overrides: Record<string, unknown> = {}) {
  const signUp = {
    status: 'missing_requirements',
    password: vi.fn().mockResolvedValue({ error: null }),
    finalize: vi.fn().mockResolvedValue({ error: null }),
    verifications: {
      sendEmailCode: vi.fn().mockResolvedValue({ error: null }),
      verifyEmailCode: vi.fn().mockResolvedValue({ error: null }),
    },
    ...overrides,
  }
  vi.mocked(useSignUp).mockReturnValue({ signUp } as unknown as ReturnType<typeof useSignUp>)
  return signUp
}

describe('useSignupForm — email verification step', () => {
  beforeEach(() => {
    stubMatchMedia(false)
    vi.stubGlobal('fetch', vi.fn(async (input) => legalAnswer(input) ?? ({ ok: true, json: async () => [] } as Response)))
    vi.mocked(useAuth).mockReturnValue({ getToken: async () => 'test-token' } as unknown as ReturnType<typeof useAuth>)
    vi.mocked(useSignIn).mockReturnValue({ signIn: { sso: vi.fn() } } as unknown as ReturnType<typeof useSignIn>)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('asks for the emailed code when Clerk has not verified the email yet', async () => {
    const user = userEvent.setup()
    const signUp = mockSignUp()
    renderForm()

    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByLabelText('Código de verificación')).toBeInTheDocument()
    expect(signUp.password).toHaveBeenCalledWith({ emailAddress: 'ana@example.com', password: 'Secreto123!' })
    expect(signUp.verifications.sendEmailCode).toHaveBeenCalledOnce()
    expect(signUp.finalize).not.toHaveBeenCalled()
  })

  it('creates the account once the code is verified', async () => {
    const user = userEvent.setup()
    const signUp = mockSignUp()
    signUp.verifications.verifyEmailCode.mockImplementation(async () => {
      signUp.status = 'complete'
      return { error: null }
    })
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const legal = legalAnswer(input)
      if (legal) return legal
      if (init?.method === 'POST') {
        return {
          ok: true,
          json: async () => ({ id: 'a1', firstName: 'Ana', lastName: 'Gómez', email: 'ana@example.com', countryCode: null, stateCode: null, plan: 'free', children: [] }),
        } as Response
      }
      return { ok: true, json: async () => [] } as Response
    })
    renderForm()

    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))
    await screen.findByLabelText('Código de verificación')

    await user.type(screen.getByLabelText('Código de verificación'), '123456')
    await user.click(screen.getByRole('button', { name: 'Verificar código' }))

    expect(await screen.findByText('HOME PAGE')).toBeInTheDocument()
    expect(signUp.verifications.verifyEmailCode).toHaveBeenCalledWith({ code: '123456' })
    expect(signUp.finalize).toHaveBeenCalledOnce()
  })

  it('shows an error and stays on the code step when the code is wrong', async () => {
    const user = userEvent.setup()
    mockSignUp({
      verifications: {
        sendEmailCode: vi.fn().mockResolvedValue({ error: null }),
        verifyEmailCode: vi.fn().mockResolvedValue({ error: { message: 'wrong code' } }),
      },
    })
    renderForm()

    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))
    await screen.findByLabelText('Código de verificación')

    await user.type(screen.getByLabelText('Código de verificación'), '000000')
    await user.click(screen.getByRole('button', { name: 'Verificar código' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('El código no es correcto')
    expect(screen.getByLabelText('Código de verificación')).toBeInTheDocument()
  })

  it('shows a Spanish error and does not send the code when signUp.password() fails', async () => {
    const user = userEvent.setup()
    mockSignUp({
      password: vi.fn().mockResolvedValue({ error: { code: 'form_identifier_exists', message: 'That email address is taken.' } }),
    })
    renderForm()

    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Ya existe una cuenta con este correo')
    expect(alert).not.toHaveTextContent('That email address is taken')
    expect(screen.queryByLabelText('Código de verificación')).not.toBeInTheDocument()
  })

  it('tells the tutor, as an info message with a way out, when a session is already open', async () => {
    const user = userEvent.setup()
    mockSignUp({
      password: vi.fn().mockResolvedValue({ error: { code: 'session_exists', message: "You're already signed in." } }),
    })
    renderForm()

    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    const notice = await screen.findByRole('status')
    expect(notice).toHaveTextContent('Ya tienes una sesión iniciada')
    expect(screen.getByRole('link', { name: 'Ir a mi inicio' })).toHaveAttribute('href', '/home')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('falls back to a generic Spanish message for a Clerk error it does not know', async () => {
    const user = userEvent.setup()
    mockSignUp({ password: vi.fn().mockResolvedValue({ error: { code: 'something_new', message: 'Something odd happened.' } }) })
    renderForm()

    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo crear tu cuenta. Intenta de nuevo.')
  })

  it('reacts to the status Clerk reports after signUp.password(): complete means no code step', async () => {
    const user = userEvent.setup()
    const signUp = mockSignUp()
    signUp.password.mockImplementation(async () => {
      signUp.status = 'complete'
      return { error: null }
    })
    vi.mocked(fetch).mockImplementation(async (input, init) =>
      legalAnswer(input) ??
      (init?.method === 'POST'
        ? ({ ok: true, json: async () => ({ id: 'a1', firstName: 'Ana', lastName: 'Gómez', email: 'ana@example.com', countryCode: null, stateCode: null, plan: 'free', children: [] }) } as Response)
        : ({ ok: true, json: async () => [] } as Response)),
    )
    renderForm()

    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByText('HOME PAGE')).toBeInTheDocument()
    expect(signUp.verifications.sendEmailCode).not.toHaveBeenCalled()
    expect(signUp.finalize).toHaveBeenCalledOnce()
  })

  it('retries only POST /accounts, never Clerk, when the account could not be saved after Clerk finished', async () => {
    const user = userEvent.setup()
    const signUp = mockSignUp({ status: 'complete' })
    let posts = 0
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const legal = legalAnswer(input)
      if (legal) return legal
      if (init?.method !== 'POST') return { ok: true, json: async () => [] } as Response
      posts += 1
      return posts === 1
        ? ({ ok: false, status: 500, json: async () => ({ message: 'boom' }) } as Response)
        : ({ ok: true, json: async () => ({ id: 'a1', firstName: 'Ana', lastName: 'Gómez', email: 'ana@example.com', countryCode: null, stateCode: null, plan: 'free', children: [] }) } as Response)
    })
    renderForm()

    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByText('HOME PAGE')).toBeInTheDocument()
    expect(posts).toBe(2)
    expect(signUp.password).toHaveBeenCalledOnce()
    expect(signUp.finalize).toHaveBeenCalledOnce()
  })

  it('does not call Clerk while a box is missing, and shows the other errors too', async () => {
    const user = userEvent.setup()
    const signUp = mockSignUp()
    renderForm()
    await screen.findAllByRole('checkbox')

    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByText('El nombre es obligatorio')).toBeInTheDocument()
    expect(screen.getAllByText('Marca esta casilla para continuar.')).toHaveLength(3)
    expect(signUp.password).not.toHaveBeenCalled()
  })

  it('focuses the first box when the boxes are the only thing missing', async () => {
    const user = userEvent.setup()
    const signUp = mockSignUp()
    renderForm()
    await fillRequired(user)
    for (const box of screen.getAllByRole('checkbox')) await user.click(box)

    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(screen.getAllByRole('checkbox')[0]).toHaveFocus()
    expect(signUp.password).not.toHaveBeenCalled()
  })

  const created = () => ({ ok: true, json: async () => ({ id: 'a1', children: [] }) }) as Response
  const refusal = (status: number, body: unknown) => () => ({ ok: false, status, json: async () => body }) as Response

  /** Clerk asks for the code; after it, the first `POST /accounts` does `firstPost` and the next ones create the account. */
  async function failedAfterTheCode(firstPost: () => Response, { version = (): string => '2026-12-28' } = {}) {
    const user = userEvent.setup()
    const sent: Array<Record<string, unknown>> = []
    const signUp = mockSignUp()
    signUp.verifications.verifyEmailCode.mockImplementation(async () => {
      signUp.status = 'complete'
      return { error: null }
    })
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const legal = legalAnswer(input, legalCurrent(version()))
      if (legal) return legal
      if (init?.method !== 'POST') return { ok: true, json: async () => [] } as Response
      sent.push(JSON.parse(init.body as string))
      return sent.length > 1 ? created() : firstPost()
    })
    renderForm()
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))
    await user.type(await screen.findByLabelText('Código de verificación'), '123456')
    await user.click(screen.getByRole('button', { name: 'Verificar código' }))
    return { user, signUp, sent }
  }

  function expectClerkRanOnce(signUp: ReturnType<typeof mockSignUp>) {
    expect(signUp.password).toHaveBeenCalledOnce()
    expect(signUp.verifications.sendEmailCode).toHaveBeenCalledOnce()
    expect(signUp.verifications.verifyEmailCode).toHaveBeenCalledOnce()
    expect(signUp.finalize).toHaveBeenCalledOnce()
  }

  it.each([
    ['the server fails', refusal(500, { error: 'internal_error', message: 'boom' })],
    [
      'there is no connection',
      (): Response => {
        throw new TypeError('Failed to fetch')
      },
    ],
  ])('saves the account on a second tap when %s after the code, without going back to Clerk', async (_case, firstPost) => {
    const { user, signUp, sent } = await failedAfterTheCode(firstPost)
    expect(await screen.findByRole('alert')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Verificar código' }))

    expect(await screen.findByText('HOME PAGE')).toBeInTheDocument()
    expect(sent).toHaveLength(2)
    expect(sent[1]).toEqual(sent[0])
    expectClerkRanOnce(signUp)
  })

  it('does not stay on "Verificando…" when Clerk cannot give the token, and saves on a second tap', async () => {
    const getToken = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue('test-token')
    vi.mocked(useAuth).mockReturnValue({ getToken } as unknown as ReturnType<typeof useAuth>)
    // The token fails before anything is sent, so the first POST that goes out is the good one.
    const { user, signUp, sent } = await failedAfterTheCode(created)

    expect(await screen.findByRole('alert')).toHaveTextContent('Ocurrió un error al guardar la cuenta. Intenta de nuevo.')
    await user.click(screen.getByRole('button', { name: 'Verificar código' }))

    expect(await screen.findByText('HOME PAGE')).toBeInTheDocument()
    expect(sent).toHaveLength(1)
    expectClerkRanOnce(signUp)
  })

  it('offers to close the session when the email already has an account, and stays on the code step', async () => {
    const { user } = await failedAfterTheCode(refusal(409, { error: 'email_already_exists' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Este correo ya está en uso. Cierra sesión para entrar con otra cuenta o registrarte con otro correo.',
    )
    expect(screen.getByLabelText('Código de verificación')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    expect(logout).toHaveBeenCalledOnce()
  })

  it('returns to the form for a validation error, and the corrected data is all that is sent again', async () => {
    const { user, signUp, sent } = await failedAfterTheCode(refusal(400, { error: 'validation_error', message: 'Revisa la fecha' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Revisa la fecha')
    expect(screen.queryByLabelText('Código de verificación')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Tu nombre')).toHaveValue('Ana')
    await user.clear(byId('children.0.birthDate'))
    await user.type(byId('children.0.birthDate'), '2019-03-02')
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByText('HOME PAGE')).toBeInTheDocument()
    expect(sent).toHaveLength(2)
    expect(sent[1].children).toEqual([expect.objectContaining({ birthDate: '2019-03-02' })])
    expectClerkRanOnce(signUp)
  })

  it('returns to the form when the plan limit refuses the account', async () => {
    await failedAfterTheCode(refusal(422, { error: 'freemium_child_limit_exceeded', message: 'Límite del plan' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Límite del plan')
    expect(screen.queryByLabelText('Código de verificación')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Tu nombre')).toHaveValue('Ana')
  })

  it('returns to the form when the version changed, keeps what was typed and does not sign up twice', async () => {
    let version = '2026-12-28'
    const { user, signUp, sent } = await failedAfterTheCode(
      () => {
        version = '2027-01-01'
        return refusal(409, { error: 'legal_version_outdated' })()
      },
      { version: () => version },
    )

    expect(await screen.findByText(/Los documentos cambiaron/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Código de verificación')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Tu nombre')).toHaveValue('Ana')
    expect(screen.getByLabelText('Correo')).toHaveValue('ana@example.com')
    expect(byId('children.0.birthDate')).toHaveValue('2020-01-15')
    expect((await screen.findAllByRole('checkbox')).map((box) => (box as HTMLInputElement).checked)).toEqual([false, false, false])

    await checkAllBoxes(user)
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByText('HOME PAGE')).toBeInTheDocument()
    expect(sent.map((body) => body.legalAcceptance)).toEqual([sentAcceptance(), sentAcceptance('2027-01-01')])
    expect(signUp.password).toHaveBeenCalledOnce()
    expect(signUp.finalize).toHaveBeenCalledOnce()
  })

  it('returns to the form with a clear message when the server refuses the acceptance', async () => {
    const { user, signUp } = await failedAfterTheCode(refusal(400, { error: 'legal_acceptance_incomplete' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos registrar tu aceptación.')
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByText('HOME PAGE')).toBeInTheDocument()
    expect(signUp.password).toHaveBeenCalledOnce()
  })
})
