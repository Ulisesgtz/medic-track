import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import App from './App'

describe('App', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => [] }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('redirects "/" to the account signup page', async () => {
    render(<App />)

    expect(await screen.findByRole('heading', { level: 1, name: /La bitácora médica/ })).toBeInTheDocument()
  })

  it('shows a not-found page with a way back for an unknown route', async () => {
    window.history.pushState({}, '', '/no-existe')
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Esta página no existe' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver a mi home' })).toBeInTheDocument()
  })

  it.each([
    ['/terminos', 'Términos y condiciones'],
    ['/aviso-de-privacidad', 'Aviso de privacidad'],
  ])('opens the public document at %s', async (path, title) => {
    window.history.pushState({}, '', path)
    render(<App />)

    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument()
  })
})
