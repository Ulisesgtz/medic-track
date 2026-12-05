import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DoctorPage } from './DoctorPage'
import { OfflineError } from '../../shared/offline/connectivity'
import { account, callsOf, doctor, newClient, renderAt, stubApi, stubWeb } from './doctors.test-utils'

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
    expect(screen.getByText('Revisión')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Jue 12 nov/ })).toHaveAttribute('href', '/children/child-1/citas')
    expect(screen.getByRole('link', { name: /12 oct 2026/ })).toHaveAttribute('href', '/consultations/c1')
    expect(screen.getByText('Tos · Fiebre')).toBeInTheDocument()
    expect(screen.getByText('Sin síntomas marcados')).toBeInTheDocument()
    expect(screen.getByText('Tuya')).toBeInTheDocument()
  })

  it('an empty section is one neutral line', async () => {
    api({ doctor: FULL, canEdit: false, upcomingAppointments: [], consultations: [] })
    renderAt('/doctores/d1', <DoctorPage />, '/doctores/:doctorId')
    expect(await screen.findByText('Sin citas por venir con este doctor.')).toBeInTheDocument()
    expect(screen.getByText('Aún no hay consultas ligadas a este doctor.')).toBeInTheDocument()
  })

  const LINKED = {
    doctor: FULL,
    canEdit: true,
    upcomingAppointments: [{ id: 'ap1', scheduledAt: new Date(2026, 10, 12, 16, 30).toISOString(), subject: { childId: 'child-1', name: 'Mateo' }, note: '' }],
    consultations: [{ id: 'c1', consultDate: '2026-10-12', subject: { childId: 'child-1', name: 'Mateo' }, symptoms: [] }],
  }
  const confirmButton = () => screen.getAllByRole('button', { name: 'Quitar del directorio' }).at(-1) as HTMLElement

  it('«Quitar del directorio» asks first with the numbers of the lists, then removes and goes back to the list', async () => {
    const mock = stubApi({ 'GET /accounts/me': { body: account() }, 'GET /doctors/d1': { body: LINKED }, 'DELETE /doctors/d1': { status: 204 } })
    renderAt('/doctores/d1', <DoctorPage />, '/doctores/:doctorId')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Quitar del directorio' }))
    expect(screen.getByRole('dialog', { name: '¿Quitar a Dra. Laura Méndez del directorio?' })).toBeInTheDocument()
    expect(screen.getByText(/^La consulta y la cita que ya tienen su nombre lo conservan tal como están\./)).toBeInTheDocument()
    expect(callsOf(mock)).not.toContain('DELETE /doctors/d1')
    expect(confirmButton()).toHaveClass('bg-confirmed')
    await user.click(confirmButton())
    expect(await screen.findByText('LISTA')).toBeInTheDocument()
    expect(callsOf(mock)).toContain('DELETE /doctors/d1')
  })

  it('«Cancelar» leaves the doctor where it is', async () => {
    const mock = stubApi({ 'GET /accounts/me': { body: account() }, 'GET /doctors/d1': { body: LINKED } })
    renderAt('/doctores/d1', <DoctorPage />, '/doctores/:doctorId')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Quitar del directorio' }))
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(callsOf(mock).some((c) => c.startsWith('DELETE'))).toBe(false)
  })

  it('with nothing linked it only says it can be added again', async () => {
    stubApi({ 'GET /accounts/me': { body: account() }, 'GET /doctors/d1': { body: { ...LINKED, upcomingAppointments: [], consultations: [] } } })
    renderAt('/doctores/d1', <DoctorPage />, '/doctores/:doctorId')
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Quitar del directorio' }))
    expect(screen.getByText('No se puede deshacer, pero puedes volver a agregarlo.')).toBeInTheDocument()
  })

  it('a failed removal says so without losing the doctor, and offline says it needs a connection', async () => {
    stubApi({ 'GET /accounts/me': { body: account() }, 'GET /doctors/d1': { body: LINKED }, 'DELETE /doctors/d1': { status: 500, body: { error: 'boom', message: 'secret' } } })
    renderAt('/doctores/d1', <DoctorPage />, '/doctores/:doctorId')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Quitar del directorio' }))
    await user.click(confirmButton())
    expect(await screen.findByText('No se pudo quitar. Intenta de nuevo.')).toBeInTheDocument()
    expect(screen.queryByText('secret')).not.toBeInTheDocument()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new OfflineError()))
    await user.click(confirmButton())
    expect(await screen.findByText('Quitar necesita conexión.')).toBeInTheDocument()
  })

  it('a Caregiver (nothing to edit) has neither «Editar» nor «Quitar del directorio»', async () => {
    api({ ...LINKED, canEdit: false })
    renderAt('/doctores/d1', <DoctorPage />, '/doctores/:doctorId')
    expect(await screen.findByRole('heading', { name: 'Dra. Laura Méndez', level: 1 })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Editar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Quitar del directorio' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Llamar a Dra. Laura Méndez' }).length).toBeGreaterThan(0)
  })

  it('a refusal from the server wins over the copy it has: the removed doctor is not shown', async () => {
    api({ error: 'doctor_not_found', message: 'x' }, 404)
    const client = newClient()
    client.setQueryData(['doctor', 'd1', 'a1'], { doctor: FULL, canEdit: true, upcomingAppointments: [], consultations: [] })
    renderAt('/doctores/d1', <DoctorPage />, '/doctores/:doctorId', client)
    expect(await screen.findByText('No se encontró este doctor.')).toBeInTheDocument()
    expect(screen.queryByText('Dra. Laura Méndez')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Editar' })).not.toBeInTheDocument()
  })

  it('a failure that is not a refusal keeps showing the copy', async () => {
    api({ error: 'boom', message: 'x' }, 500)
    const client = newClient()
    client.setQueryData(['doctor', 'd1', 'a1'], { doctor: FULL, canEdit: true, upcomingAppointments: [], consultations: [] })
    renderAt('/doctores/d1', <DoctorPage />, '/doctores/:doctorId', client)
    await waitFor(() => expect(client.getQueryState(['doctor', 'd1', 'a1'])?.status).toBe('error'))
    expect(screen.getByRole('heading', { name: 'Dra. Laura Méndez', level: 1 })).toBeInTheDocument()
  })
})
