import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRef } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { OfflineError } from '../../shared/offline/connectivity'
import { RecordGivenDialog } from './RecordGivenDialog'
import { failureText } from './failureText'
import { AsNeededApiError } from './api'
import type { AsNeededInfo, GivenDose } from './types'

const dose = (over: Partial<GivenDose> = {}): GivenDose => ({
  id: 'g1', givenAt: new Date().toISOString(), note: 'medio sobre', recordedByName: 'Luis', canEdit: true, mine: true, updatedAt: null, ...over,
})

function renderDialog(props: Partial<Parameters<typeof RecordGivenDialog>[0]> = {}) {
  const onClose = vi.fn()
  const opener = createRef<HTMLButtonElement>()
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <button ref={opener} type="button">opener</button>
      <RecordGivenDialog consultationId="c1" medicationId="m1" onClose={onClose} opener={opener} {...props} />
    </QueryClientProvider>,
  )
  return { onClose, queryClient }
}

function stub(status: number, body: unknown = dose()) {
  const fetchMock = vi.fn().mockResolvedValue({ ok: status < 300, status, json: async () => body })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const bodyOf = (fetchMock: ReturnType<typeof vi.fn>) => JSON.parse(String(fetchMock.mock.calls[0][1].body))

afterEach(() => vi.unstubAllGlobals())

describe('RecordGivenDialog, focus (specs/095)', () => {
  it('keeps Tab inside the dialog, both ways', async () => {
    const user = userEvent.setup()
    renderDialog()
    const dialog = screen.getByRole('dialog', { name: 'Registrar toma' })
    const items = Array.from(dialog.querySelectorAll<HTMLElement>('input, textarea, button:not([disabled])'))
    items[items.length - 1].focus()

    await user.tab()
    expect(document.activeElement).toBe(items[0])

    await user.tab({ shift: true })
    expect(document.activeElement).toBe(items[items.length - 1])
  })

  it('does not take the focus back to the first field when the parent re-renders with a new onClose', async () => {
    const user = userEvent.setup()
    const opener = createRef<HTMLButtonElement>()
    const client = new QueryClient()
    const tree = (onClose: () => void) => (
      <QueryClientProvider client={client}>
        <button ref={opener} type="button">opener</button>
        <RecordGivenDialog consultationId="c1" medicationId="m1" onClose={onClose} opener={opener} />
      </QueryClientProvider>
    )
    const { rerender } = render(tree(() => {}))
    await user.click(screen.getByLabelText(/Nota/))
    expect(screen.getByLabelText(/Nota/)).toHaveFocus()

    rerender(tree(() => {}))

    expect(screen.getByLabelText(/Nota/)).toHaveFocus()
  })
})

describe('RecordGivenDialog, registering (specs/095)', () => {
  it('starts with now, saves what was written and closes', async () => {
    const user = userEvent.setup()
    const fetchMock = stub(201)
    const { onClose, queryClient } = renderDialog()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    expect(screen.getByRole('heading', { name: 'Registrar toma' })).toBeInTheDocument()

    await user.type(screen.getByLabelText(/Nota/), '  medio sobre ')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    const body = bodyOf(fetchMock)
    expect(body.note).toBe('medio sobre')
    expect(typeof body.utcOffsetMinutes).toBe('number')
    expect(new Date(body.givenAt).getTime()).toBeLessThanOrEqual(Date.now())
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['consultation', 'c1'] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['as-needed'] })
  })

  it('an empty note is sent as no note', async () => {
    const user = userEvent.setup()
    const fetchMock = stub(201)
    renderDialog()

    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(bodyOf(fetchMock).note).toBeNull()
  })

  it('an empty date is refused without asking the server', async () => {
    const user = userEvent.setup()
    const fetchMock = stub(201)
    renderDialog()
    await user.clear(screen.getByLabelText('Fecha'))

    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Escribe la fecha y la hora.')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('shows the refusal of the server in its own words and keeps what was written', async () => {
    const user = userEvent.setup()
    stub(400, { details: [{ field: 'givenAt', message: 'before_consultation' }] })
    const { onClose } = renderDialog()
    await user.type(screen.getByLabelText(/Nota/), 'algo')

    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('La fecha no puede ser anterior a la de la consulta.')
    expect(screen.getByLabelText(/Nota/)).toHaveValue('algo')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('without a connection it says registering needs one', async () => {
    const user = userEvent.setup()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new OfflineError()))
    renderDialog()

    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Registrar una toma necesita conexión.')
  })

  it('the × and Escape close it', async () => {
    const user = userEvent.setup()
    const { onClose } = renderDialog()

    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    await user.keyboard('{Escape}')

    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

describe('RecordGivenDialog, «¿Registrar otra?»', () => {
  const recent = (mine: boolean): AsNeededInfo => {
    const last = dose({ givenAt: new Date(Date.now() - 2 * 60_000).toISOString(), mine, canEdit: false })
    return { count: 1, last, doses: [last] }
  }

  it('asks before saving when somebody else registered one a moment ago, and saves on «Registrar otra»', async () => {
    const user = userEvent.setup()
    const fetchMock = stub(201)
    renderDialog({ info: recent(false) })

    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(screen.getByRole('heading', { name: /^Luis registró una toma a las \d\d:\d\d\. ¿Registrar otra\?$/ })).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Registrar otra' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
  })

  it('«Cancelar» goes back to the form with what was written', async () => {
    const user = userEvent.setup()
    renderDialog({ info: recent(false) })
    await user.type(screen.getByLabelText(/Nota/), 'algo')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    await user.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(screen.getByLabelText(/Nota/)).toHaveValue('algo')
  })

  it('does not ask for one that the same person registered', async () => {
    const user = userEvent.setup()
    const fetchMock = stub(201)
    renderDialog({ info: recent(true) })

    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
  })
})

describe('RecordGivenDialog, correcting', () => {
  it('starts with the saved note and saves with a PATCH', async () => {
    const user = userEvent.setup()
    const fetchMock = stub(200)
    const { onClose } = renderDialog({ editing: dose() })
    expect(screen.getByRole('heading', { name: 'Corregir toma' })).toBeInTheDocument()
    expect(screen.getByLabelText(/Nota/)).toHaveValue('medio sobre')

    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(fetchMock.mock.calls[0][1].method).toBe('PATCH')
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/given\/g1$/)
  })

  it('«Borrar toma» asks first, in neutral words, and deletes', async () => {
    const user = userEvent.setup()
    const fetchMock = stub(204)
    const { onClose } = renderDialog({ editing: dose() })

    await user.click(screen.getByRole('button', { name: 'Borrar toma' }))
    expect(screen.getByText('Se borrará esta toma registrada. No se puede deshacer.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Borrar' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(fetchMock.mock.calls[0][1].method).toBe('DELETE')
  })

  it('a failed deletion says so and «Cancelar» goes back to the form', async () => {
    const user = userEvent.setup()
    stub(500, {})
    renderDialog({ editing: dose() })
    await user.click(screen.getByRole('button', { name: 'Borrar toma' }))

    await user.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(await screen.findByText('No pudimos borrar la toma. Inténtalo de nuevo.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.getByRole('heading', { name: 'Corregir toma' })).toBeInTheDocument()
  })

  it('a forbidden correction says only who registered it can', async () => {
    const user = userEvent.setup()
    stub(403, {})
    renderDialog({ editing: dose({ mine: false }) })

    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Esta toma solo la puede corregir quien la registró.')
  })
})

describe('failureText', () => {
  it.each([
    ['future', 'La hora no puede ser posterior a ahora.'],
    ['note_too_long', 'La nota puede tener hasta 200 caracteres.'],
    ['invalid_date', 'Escribe la fecha y la hora.'],
    ['medication_ended', 'Este medicamento ya no se usa; no se pueden registrar más tomas.'],
    ['limit', 'Se llegó al máximo de 500 tomas registradas.'],
    ['record_only', 'Esta consulta es solo un registro.'],
    ['not_found', 'fallback'],
  ] as const)('%s', (kind, text) => {
    expect(failureText(new AsNeededApiError(kind, 'x'), 'fallback')).toBe(text)
  })

  it('anything else is the fallback', () => {
    expect(failureText(new Error('boom'), 'fallback')).toBe('fallback')
  })
})
