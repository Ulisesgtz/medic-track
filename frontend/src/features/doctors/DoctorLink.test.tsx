import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { DoctorLink } from './DoctorLink'
import { account, bodyOf, caregiver, stubApi, stubWeb } from './doctors.test-utils'

const REF = { id: 'd1', specialty: 'Pediatra', phone: '33 1234 5678' }

function open(who: unknown, props: Partial<Parameters<typeof DoctorLink>[0]> = {}, routes: Parameters<typeof stubApi>[0] = {}) {
  const mock = stubApi(routes)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(['accounts', 'me'], who)
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <DoctorLink name="Dra. Laura Méndez" target={{ kind: 'consultation', id: 'c1' }} canSave {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return mock
}

describe('DoctorLink (specs/099, mock E, E1 and E2)', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('a directory doctor: the name opens the detail, with the specialty and «Llamar»', () => {
    open(account(), { doctor: REF, labeled: true })
    expect(screen.getByText('Doctor')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Dra. Laura Méndez' })).toHaveAttribute('href', '/doctores/d1')
    expect(screen.getByText('Pediatra')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Llamar a Dra. Laura Méndez' })).toHaveAttribute('href', 'tel:3312345678')
    expect(screen.queryByRole('button', { name: 'Guardar en el directorio' })).not.toBeInTheDocument()
  })

  it('without a phone there is only the link', () => {
    open(account(), { doctor: { ...REF, phone: null } })
    expect(screen.getByRole('link', { name: 'Dra. Laura Méndez' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Llamar/ })).not.toBeInTheDocument()
  })

  it('a person who cannot open the directory sees the name and «Llamar», not the link', () => {
    open(account({ family: { role: 'child', ownerAccountId: 'owner', ownerName: 'Ana', plan: 'paid', readOnly: false } }), { doctor: REF })
    expect(screen.queryByRole('link', { name: 'Dra. Laura Méndez' })).not.toBeInTheDocument()
    expect(screen.getByText('Dra. Laura Méndez')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Llamar/ })).toBeInTheDocument()
  })

  it('a name written by hand is text, with «Guardar en el directorio» for who can add', () => {
    open(account())
    expect(screen.queryByRole('link', { name: 'Dra. Laura Méndez' })).not.toBeInTheDocument()
    expect(screen.getByText('Dra. Laura Méndez')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar en el directorio' })).toBeInTheDocument()
  })

  it.each([
    ['the screen does not allow changing it', account(), { canSave: false }],
    ['a Caregiver', caregiver, {}],
    ['no name', account(), { name: '  ' }],
  ])('no «Guardar en el directorio» for %s', (_who, who, props) => {
    open(who, props)
    expect(screen.queryByRole('button', { name: 'Guardar en el directorio' })).not.toBeInTheDocument()
  })

  it('saving creates the doctor already linked to this appointment', async () => {
    stubWeb(false)
    const mock = open(account(), { target: { kind: 'appointment', id: 'ap1' } }, { 'POST /accounts/a1/doctors': { status: 201, body: { id: 'd9', name: 'Dra. Laura Méndez', specialty: null, phones: [], linked: { consultations: 0, appointments: 1 } } } })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Guardar en el directorio' }))
    await user.click(await screen.findByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(bodyOf(mock, 'POST /accounts/a1/doctors')).toMatchObject({ name: 'Dra. Laura Méndez', linkAppointmentIds: ['ap1'] })
    expect(bodyOf(mock, 'POST /accounts/a1/doctors').linkConsultationIds).toBeUndefined()
  })

  it('for a consultation it sends linkConsultationIds', async () => {
    const mock = open(account(), {}, { 'POST /accounts/a1/doctors': { status: 201, body: { id: 'd9', name: 'x', linked: { consultations: 1, appointments: 0 } } } })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Guardar en el directorio' }))
    await user.click(await screen.findByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(bodyOf(mock, 'POST /accounts/a1/doctors')).toMatchObject({ linkConsultationIds: ['c1'] }))
  })
})
