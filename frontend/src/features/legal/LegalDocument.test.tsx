import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { useAuth } from '@clerk/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LegalDocumentDialog } from './LegalDocumentDialog'
import { LegalDocumentPage } from './LegalDocumentPage'
import { legalDocument } from './legal.test-utils'
import type { LegalDocumentName } from './api'

vi.mock('@clerk/react', () => ({ useAuth: vi.fn() }))
const connectivity = vi.hoisted(() => ({ value: 'online' as 'online' | 'offline' }))
vi.mock('../../shared/offline/connectivity', async (original) => ({
  ...(await original<object>()),
  useConnectivity: () => connectivity.value,
}))

const answer = (body: unknown, ok = true) => ({ ok, json: async () => body }) as Response
const documents = async (input: unknown) => {
  const name = String(input).split('/').pop() as LegalDocumentName
  return answer(legalDocument(name, name === 'terms' ? '## 1. Uno\n\nVer el [aviso](/aviso-de-privacidad).' : '## 1. Privacidad\n\nDatos.'))
}

function signedIn(value: boolean) {
  vi.mocked(useAuth).mockReturnValue({ isSignedIn: value } as unknown as ReturnType<typeof useAuth>)
}

function renderIn(node: React.ReactNode) {
  const client = new QueryClient()
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  )
}

function Opener() {
  const [open, setOpen] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button type="button" ref={opener} onClick={() => setOpen(true)}>
        abrir
      </button>
      {open && <LegalDocumentDialog initial="terms" opener={opener} onClose={() => setOpen(false)} />}
    </>
  )
}

describe('legal documents', () => {
  beforeEach(() => {
    connectivity.value = 'online'
    signedIn(false)
    vi.stubGlobal('fetch', vi.fn(documents))
  })
  afterEach(() => {
    onlineManager.setOnline(true)
    vi.unstubAllGlobals()
  })

  describe.each([
    ['phone', false],
    ['web', true],
  ])('page, %s design', (_name, desktop) => {
    beforeEach(() => {
      vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: desktop, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
    })

    it('shows the title, the version date, the draft warning and the text', async () => {
      renderIn(<LegalDocumentPage document="terms" />)

      expect(screen.getByRole('heading', { level: 1, name: 'Términos y condiciones' })).toBeInTheDocument()
      expect(screen.getByRole('status', { name: 'Cargando el documento' })).toBeInTheDocument()
      expect(await screen.findByRole('heading', { level: 2, name: '1. Uno' })).toBeInTheDocument()
      expect(screen.getByText('Versión del 28 de diciembre de 2026')).toBeInTheDocument()
      expect(screen.getByText(/Borrador para revisión legal/)).toBeInTheDocument()
      expect(screen.getByRole('link', { name: '← Iniciar sesión' })).toHaveAttribute('href', '/login')
      expect(screen.getByRole('main').className.includes('max-w-[760px]')).toBe(desktop)
    })
  })

  it('goes back to «Mi cuenta» with a session, and hides the draft warning of a final version', async () => {
    signedIn(true)
    vi.mocked(fetch).mockResolvedValue(answer({ ...legalDocument('privacy'), draft: false }))
    renderIn(<LegalDocumentPage document="privacy" />)

    expect(await screen.findByRole('heading', { level: 2 })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← Mi cuenta' })).toHaveAttribute('href', '/cuenta')
    expect(screen.queryByText(/Borrador/)).not.toBeInTheDocument()
  })

  it('lets the person retry a document that did not load', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(answer({}, false))
    renderIn(<LegalDocumentPage document="terms" />)

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar el documento.')
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('heading', { level: 2, name: '1. Uno' })).toBeInTheDocument()
  })

  it('says it needs a connection without one and without a copy', () => {
    connectivity.value = 'offline'
    onlineManager.setOnline(false)
    renderIn(<LegalDocumentPage document="terms" />)

    expect(screen.getByText('Esta pantalla necesita conexión.')).toBeInTheDocument()
  })

  it('opens as a window, follows a link to the other document and closes with Escape, giving the focus back', async () => {
    const user = userEvent.setup()
    renderIn(<Opener />)
    await user.click(screen.getByRole('button', { name: 'abrir' }))

    const dialog = screen.getByRole('dialog', { name: 'Términos y condiciones' })
    expect(screen.getByRole('button', { name: 'Cerrar' })).toHaveFocus()
    await user.click(await screen.findByRole('link', { name: 'aviso' }))
    expect(dialog).toHaveAccessibleName('Aviso de privacidad')
    expect(await screen.findByRole('heading', { level: 3, name: '1. Privacidad' })).toBeInTheDocument()
    expect(screen.getByText('Versión del 28 de diciembre de 2026')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'abrir' })).toHaveFocus()
  })

  it.each([false, true])('closes with «Cerrar» (web: %s)', async (desktop) => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: desktop, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
    const user = userEvent.setup()
    renderIn(<Opener />)
    await user.click(screen.getByRole('button', { name: 'abrir' }))

    await user.click(screen.getByRole('button', { name: 'Cerrar' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
