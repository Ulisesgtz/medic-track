import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import './LegalDocumentDialog' // already loaded, so the lazy one answers at once even on a busy machine
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LegalLinks } from './LegalLinks'
import { legalAnswer } from './legal.test-utils'

function renderLinks(asPage?: boolean) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<LegalLinks asPage={asPage} />} />
          <Route path="/terminos" element={<p>PÁGINA DE TÉRMINOS</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('LegalLinks', () => {
  beforeEach(() => vi.stubGlobal('fetch', vi.fn(async (input) => legalAnswer(input))))
  afterEach(() => vi.unstubAllGlobals())

  it('says what Google sign-up will ask and opens each document over the form', async () => {
    const user = userEvent.setup()
    const { container } = renderLinks()

    expect(container).toHaveTextContent('Antes de crear tu cuenta con Google te pediremos aceptar los Términos y el Aviso de privacidad.')
    await user.click(screen.getByRole('link', { name: 'Aviso de privacidad' }))
    expect(await screen.findByRole('dialog', { name: 'Aviso de privacidad' })).toBeInTheDocument()
  })

  it('goes to the page from «Iniciar sesión»', async () => {
    const user = userEvent.setup()
    renderLinks(true)

    await user.click(screen.getByRole('link', { name: 'Términos' }))
    expect(screen.getByText('PÁGINA DE TÉRMINOS')).toBeInTheDocument()
  })
})
