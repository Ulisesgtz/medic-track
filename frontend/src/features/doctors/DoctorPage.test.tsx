import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { DoctorPage } from './DoctorPage'
import { account, doctor, renderAt, stubApi, stubWeb } from './doctors.test-utils'

const FULL = doctor({
  phones: [
    { number: '33 1234 5678', label: 'Consultorio' },
    { number: '33 9876 5432', label: 'Celular' },
  ],
  address: 'Av. Patria 1555, Zapopan, Jal.',
  note: 'Atiende por la tarde.',
})

function api(detail: unknown, status = 200, acc: unknown = account()) {
  return stubApi({ 'GET /accounts/me': { body: acc }, 'GET /doctors/d1': { status, body: detail } })
}

describe('DoctorPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows each phone with its label and its own «Llamar», the place, the address with «Abrir en Maps» and the note', async () => {
    api({ doctor: FULL, canEdit: true, upcomingAppointments: [], consultations: [] })
    renderAt('/doctores/d1', <DoctorPage />, '/doctores/:doctorId')
    expect(await screen.findByRole('heading', { name: 'Dra. Laura Méndez', level: 1 })).toBeInTheDocument()
    expect(screen.getByText('Pediatra · Hospital Ángeles')).toBeInTheDocument()
    expect(screen.getByText('Teléfono · Consultorio')).toBeInTheDocument()
    expect(screen.getByText('Teléfono · Celular')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '33 1234 5678' })).toHaveAttribute('href', 'tel:3312345678')
    expect(screen.getAllByRole('link', { name: 'Llamar a Dra. Laura Méndez' }).map((a) => a.getAttribute('href'))).toEqual(['tel:3312345678', 'tel:3398765432'])
    expect(screen.getByText('Consultorio u hospital')).toBeInTheDocument()
    expect(screen.getByText('Av. Patria 1555, Zapopan, Jal.')).toBeInTheDocument()
    expect(screen.getByText('Atiende por la tarde.')).toBeInTheDocument()
    const maps = screen.getByRole('link', { name: 'Abrir en Maps' })
    expect(maps).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=Hospital%20%C3%81ngeles%2C%20Av.%20Patria%201555%2C%20Zapopan%2C%20Jal.')
    expect(maps).toHaveAttribute('target', '_blank')
    expect(maps).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getByRole('link', { name: 'Editar' })).toHaveAttribute('href', '/doctores/d1/editar')
  })

  it('opens the saved Maps link instead of a search, and shows a bare number without a label', async () => {
    api({ doctor: doctor({ mapsUrl: 'https://maps.app.goo.gl/abc', phones: [{ number: '1234567', label: null }] }), canEdit: false, upcomingAppointments: [], consultations: [] })
    renderAt('/doctores/d1', <DoctorPage />, '/doctores/:doctorId')
    expect(await screen.findByRole('link', { name: 'Abrir en Maps' })).toHaveAttribute('href', 'https://maps.app.goo.gl/abc')
    expect(screen.getByText('Teléfono')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Editar' })).not.toBeInTheDocument()
  })

  it('has the web design with the same content', async () => {
    stubWeb(true)
    api({ doctor: FULL, canEdit: true, upcomingAppointments: [], consultations: [] })
    renderAt('/doctores/d1', <DoctorPage />, '/doctores/:doctorId')
    expect(await screen.findByText('Teléfono · Celular')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Editar' })).toBeInTheDocument()
  })

  it('a doctor with only a name shows no card at all', async () => {
    api({ doctor: doctor({ specialty: null, place: null, phones: [] }), canEdit: true, upcomingAppointments: [], consultations: [] })
    renderAt('/doctores/d1', <DoctorPage />, '/doctores/:doctorId')
    expect(await screen.findByRole('heading', { name: 'Dra. Laura Méndez' })).toBeInTheDocument()
    expect(screen.queryByText('Teléfono')).not.toBeInTheDocument()
  })

  it.each([404, 403])('a removed or foreign doctor (%i) says so and offers the way back', async (status) => {
    api({ error: 'x' }, status)
    renderAt('/doctores/d1', <DoctorPage />, '/doctores/:doctorId')
    expect(await screen.findByText('No se encontró este doctor.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver a Doctores' })).toHaveAttribute('href', '/doctores')
  })

  it('offers to retry on any other failure', async () => {
    api({ error: 'boom' }, 500)
    renderAt('/doctores/d1', <DoctorPage />, '/doctores/:doctorId')
    expect(await screen.findByText(/No pudimos cargar los doctores/)).toBeInTheDocument()
  })

  it('lists the upcoming appointments and the consultations with this doctor, with whose they are', async () => {
    api({
      doctor: FULL,
      canEdit: true,
      upcomingAppointments: [{ id: 'ap1', scheduledAt: new Date(2026, 10, 12, 16, 30).toISOString(), subject: { childId: 'child-1', name: 'Mateo' }, note: 'Revisión' }],
      consultations: [
        { id: 'c1', consultDate: '2026-10-12', subject: { childId: 'child-1', name: 'Mateo' }, symptoms: ['Tos', 'Fiebre'] },
        { id: 'c2', consultDate: '2026-03-18', subject: { name: 'Ana', own: true, mine: true }, symptoms: [] },
      ],
    })
    renderAt('/doctores/d1', <DoctorPage />, '/doctores/:doctorId')
    expect(await screen.findByRole('heading', { name: /Próximas citas/ })).toBeInTheDocument()
    expect(screen.getByText('Jue 12 nov · 16:30')).toBeInTheDocument()
    expect(screen.getByText('Mateo · Revisión')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Jue 12 nov/ })).toHaveAttribute('href', '/children/child-1/citas')
    expect(screen.getByRole('link', { name: /12 oct 2026/ })).toHaveAttribute('href', '/consultations/c1')
    expect(screen.getByText('Mateo · Tos · Fiebre')).toBeInTheDocument()
    expect(screen.getByText('Tuya · Sin síntomas marcados')).toBeInTheDocument()
  })

  it('an empty section is one neutral line', async () => {
    api({ doctor: FULL, canEdit: false, upcomingAppointments: [], consultations: [] })
    renderAt('/doctores/d1', <DoctorPage />, '/doctores/:doctorId')
    expect(await screen.findByText('Sin citas por venir con este doctor.')).toBeInTheDocument()
    expect(screen.getByText('Aún no hay consultas ligadas a este doctor.')).toBeInTheDocument()
  })
})
