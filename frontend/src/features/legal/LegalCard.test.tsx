import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { LegalCard } from './LegalCard'

const WITHDRAW = 'Para retirar tu consentimiento, elimina tu cuenta o escríbenos a privacidad@pedi-track.com.'

const renderCard = (acceptedAt?: string | null) =>
  render(
    <MemoryRouter initialEntries={['/cuenta']}>
      <Routes>
        <Route path="/cuenta" element={<LegalCard acceptedAt={acceptedAt} />} />
        <Route path="/terminos" element={<div>TERMINOS</div>} />
        <Route path="/aviso-de-privacidad" element={<div>AVISO</div>} />
      </Routes>
    </MemoryRouter>,
  )

describe('LegalCard', () => {
  let previous: string | undefined
  beforeAll(() => {
    previous = process.env.TZ
    process.env.TZ = 'America/Mexico_City'
  })
  afterAll(() => {
    if (previous === undefined) delete process.env.TZ
    else process.env.TZ = previous
  })

  it('says the local day the documents were accepted: a night in Mexico is not the next day', () => {
    renderCard('2027-02-03T01:04:05Z')
    expect(screen.getByRole('heading', { level: 2, name: 'Términos y privacidad' })).toBeInTheDocument()
    expect(screen.getByText('Los aceptaste el 2 de febrero de 2027.')).toBeInTheDocument()
  })

  it('says the same day when the instant falls inside it', () => {
    renderCard('2027-02-03T18:04:05Z')
    expect(screen.getByText('Los aceptaste el 3 de febrero de 2027.')).toBeInTheDocument()
  })

  it.each([
    ['Términos y condiciones', 'TERMINOS'],
    ['Aviso de privacidad', 'AVISO'],
  ])('opens «%s» with one tap', async (name, page) => {
    renderCard('2027-02-03T18:04:05Z')
    await userEvent.click(screen.getByRole('link', { name }))
    expect(screen.getByText(page)).toBeInTheDocument()
  })

  it('says how to withdraw the consent, with the address as an e-mail link', () => {
    renderCard('2027-02-03T18:04:05Z')
    const link = screen.getByRole('link', { name: 'privacidad@pedi-track.com' })
    expect(link).toHaveAttribute('href', 'mailto:privacidad@pedi-track.com')
    expect(link.closest('p')).toHaveTextContent(WITHDRAW)
  })

  it.each([
    ['no acceptance', null],
    ['an account kept from before spec 111', undefined],
  ])('invents no date with %s, and the rest still works', (_, acceptedAt) => {
    renderCard(acceptedAt)
    expect(screen.queryByText(/aceptaste/)).not.toBeInTheDocument()
    expect(screen.getAllByRole('link')).toHaveLength(3)
  })
})
