import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { hasUnsavedWork } from '../../shared/appVersion/unsavedWork'
import { InviteForm } from './InviteForm'

const props = { onInvite: vi.fn(async () => {}), pending: false, full: false, names: 'Mateo', plural: false, max: 4, variant: 'phone' as const }

describe('InviteForm unsaved work (specs/101)', () => {
  it('counts a typed e-mail as work a reload would lose, and stops when it is cleared or the form goes away', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<InviteForm {...props} />)
    expect(hasUnsavedWork()).toBe(false)

    await user.type(screen.getByLabelText('Correo'), 'ana@correo.mx')
    expect(hasUnsavedWork()).toBe(true)

    await user.clear(screen.getByLabelText('Correo'))
    expect(hasUnsavedWork()).toBe(false)

    await user.type(screen.getByLabelText('Correo'), 'ana@correo.mx')
    expect(hasUnsavedWork()).toBe(true)
    unmount()
    expect(hasUnsavedWork()).toBe(false)
  })

  it('a form that sent its invitation holds nothing', async () => {
    const user = userEvent.setup()
    render(<InviteForm {...props} />)

    await user.type(screen.getByLabelText('Correo'), 'ana@correo.mx')
    await user.click(screen.getByRole('button', { name: 'Crear liga' }))

    expect(await screen.findByLabelText('Correo')).toHaveValue('')
    expect(hasUnsavedWork()).toBe(false)
  })

  it('a role changed from its default counts as work even with no e-mail, and goes back when chosen again', async () => {
    const user = userEvent.setup()
    render(<InviteForm {...props} />)

    await user.click(screen.getByRole('radio', { name: /Cuidador/ }))
    expect(hasUnsavedWork()).toBe(true)

    await user.click(screen.getByRole('radio', { name: /Tutor/ }))
    expect(hasUnsavedWork()).toBe(false)
  })

  it('after a successful invitation the role goes back to its default and the form is clean', async () => {
    const user = userEvent.setup()
    render(<InviteForm {...props} />)

    await user.click(screen.getByRole('radio', { name: /Cuidador/ }))
    await user.type(screen.getByLabelText('Correo'), 'ana@correo.mx')
    await user.click(screen.getByRole('button', { name: 'Crear liga' }))

    expect(await screen.findByLabelText('Correo')).toHaveValue('')
    expect(screen.getByRole('radio', { name: /Tutor/ })).toBeChecked()
    expect(hasUnsavedWork()).toBe(false)
  })
})

describe('InviteForm text', () => {
  it('does not promise that no e-mail is sent', () => {
    render(<InviteForm {...props} />)
    expect(
      screen.getByText('Al crear la invitación verás su liga, para copiarla y enviarla por mensaje. Sirve una vez, vence en 7 días y solo la acepta quien entre con este correo.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/No mandamos correo/)).not.toBeInTheDocument()
  })
})
