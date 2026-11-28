import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { IllnessLogEditPage } from './IllnessLogEditPage'
import { SYMPTOMS, account, bodyOf, callsOf, entry as baseEntry, list, owner, renderAt, stubApi, stubWeb } from './illnessLog.test-utils'
import type { IllnessEntry } from './types'

// specs/082 US3: correct and delete an entry. The page finds the entry in the log's list (there is no route for one entry).
const PATH = '/children/child-1/bitacora/e1/editar'
const ROUTE = '/children/:childId/bitacora/:entryId/editar'
const LIST = 'GET /children/child-1/illness-log'
const PUT = 'PUT /children/child-1/illness-log/e1'
const DELETE = 'DELETE /children/child-1/illness-log/e1'

// an entry already written (the form refuses an hour that has not come)
const entry = (over: Partial<IllnessEntry> = {}) => baseEntry({ recordedAt: '2026-11-20T09:10:00Z', ...over })

const base = {
  'GET /accounts/me': { body: owner },
  'GET /catalog/symptoms': { body: SYMPTOMS },
  'GET /children/child-1/consultations': { body: { consultations: [] } },
}

describe('IllnessLogEditPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('opens with what was saved and sends the corrected entry with its version', async () => {
    const mock = stubApi({ ...base, [LIST]: { body: list([entry({ version: 3 })]) }, [PUT]: { body: entry({ version: 4, temperature: 38.1 }) } })
    renderAt(PATH, <IllnessLogEditPage />, ROUTE)
    const field = (await screen.findByLabelText(/Temperatura/)) as HTMLInputElement
    expect(field.value).toBe('38.5')
    expect(screen.getByRole('heading', { name: 'Corregir anotación', level: 1 })).toBeInTheDocument()
    expect((screen.getByLabelText(/Nota/) as HTMLTextAreaElement).value).toBe('vomitó una vez')
    const user = userEvent.setup()
    await user.clear(field)
    await user.type(field, '38,1')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('BITACORA')).toBeInTheDocument()
    expect(bodyOf(mock, PUT)).toMatchObject({ temperature: 38.1, expectedVersion: 3, measureSite: 'axillary', symptomCodes: ['cough'], note: 'vomitó una vez' })
  })

  it('finds an entry that is not on the first page', async () => {
    stubApi({
      ...base,
      [LIST]: (url) =>
        url.searchParams.get('before') ? { body: list([entry({ id: 'e1', note: 'la vieja' })]) } : { body: list([entry({ id: 'e9' })], { nextCursor: 'cur' }) },
    })
    renderAt(PATH, <IllnessLogEditPage />, ROUTE)
    expect(await screen.findByDisplayValue('la vieja')).toBeInTheDocument()
  })

  it('says so when the entry no longer exists', async () => {
    stubApi({ ...base, [LIST]: { body: list([entry({ id: 'e9' })]) } })
    renderAt(PATH, <IllnessLogEditPage />, ROUTE)
    expect(await screen.findByText('No encontramos esta anotación.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument()
  })

  it('offers no correction to who did not write it and cannot do everything', async () => {
    stubApi({ ...base, [LIST]: { body: list([entry({ canEdit: false })]) } })
    renderAt(PATH, <IllnessLogEditPage />, ROUTE)
    expect(await screen.findByText('Esta anotación solo la puede corregir quien la escribió.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Eliminar anotación' })).not.toBeInTheDocument()
  })

  it('keeps what was typed and offers the new version when another person corrected it first', async () => {
    stubApi({
      ...base,
      [LIST]: { body: list([entry({ version: 1 })]) },
      [PUT]: { status: 409, body: { error: 'illness_log_conflict', currentVersion: 2 } },
    })
    renderAt(PATH, <IllnessLogEditPage />, ROUTE)
    const user = userEvent.setup()
    const field = await screen.findByLabelText(/Temperatura/)
    await user.clear(field)
    await user.type(field, '39')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Otra persona cambió esta anotación.')).toBeInTheDocument()
    expect(screen.getByLabelText(/Temperatura/)).toHaveValue('39')

    // «Ver la versión nueva» shows what is saved now, apart, and the next save is made on top of it
    const mock = stubApi({
      ...base,
      [LIST]: { body: list([entry({ version: 2, temperature: 38.8, correctedByName: 'Luis', correctedAt: '2026-12-03T10:00:00Z' })]) },
      [PUT]: { body: entry({ version: 3 }) },
    })
    await user.click(screen.getByRole('button', { name: 'Ver la versión nueva' }))
    const panel = await screen.findByRole('region', { name: 'Versión nueva' })
    expect(await within(panel).findByText('38.8 °C')).toBeInTheDocument()
    expect(screen.getByLabelText(/Temperatura/)).toHaveValue('39')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('BITACORA')).toBeInTheDocument()
    expect(bodyOf(mock, PUT)).toMatchObject({ temperature: 39, expectedVersion: 2 })
  })

  it('deletes after the neutral confirmation, with the version', async () => {
    const mock = stubApi({ ...base, [LIST]: { body: list([entry({ version: 2 })]) }, [DELETE]: { status: 204, body: undefined } })
    renderAt(PATH, <IllnessLogEditPage />, ROUTE)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Eliminar anotación' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Se eliminará esta anotación. No se puede deshacer.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveFocus()
    expect(callsOf(mock)).not.toContain(DELETE)
    await user.click(within(dialog).getByRole('button', { name: 'Eliminar' }))
    expect(await screen.findByText('BITACORA')).toBeInTheDocument()
    expect(bodyOf(mock, DELETE)).toEqual({ expectedVersion: 2 })
  })

  it('does not delete when the parent cancels', async () => {
    const mock = stubApi({ ...base, [LIST]: { body: list([entry()]) } })
    renderAt(PATH, <IllnessLogEditPage />, ROUTE)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Eliminar anotación' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(callsOf(mock)).not.toContain(DELETE)
  })

  it('says why a delete failed, in neutral words', async () => {
    stubApi({ ...base, [LIST]: { body: list([entry()]) }, [DELETE]: { status: 403, body: { error: 'illness_log_forbidden' } } })
    renderAt(PATH, <IllnessLogEditPage />, ROUTE)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Eliminar anotación' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Eliminar' }))
    expect(await screen.findByText('No pudimos eliminar la anotación. Inténtalo de nuevo.')).toBeInTheDocument()
  })

  it('shows the server field errors and keeps what was typed', async () => {
    stubApi({
      ...base,
      [LIST]: { body: list([entry()]) },
      [PUT]: { status: 400, body: { error: 'validation_error', details: [{ field: 'temperature', message: 'out_of_range' }] } },
    })
    renderAt(PATH, <IllnessLogEditPage />, ROUTE)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Escribe la temperatura en °C con un decimal, entre 30.0 y 45.0.')).toBeInTheDocument()
  })

  it('works under /yo and in the web design', async () => {
    stubWeb(true)
    const mock = stubApi({
      'GET /accounts/me': { body: account() },
      'GET /catalog/symptoms': { body: SYMPTOMS },
      'GET /accounts/a1/consultations': { body: { consultations: [] } },
      'GET /accounts/a1/illness-log': { body: list([entry()]) },
      'PUT /accounts/a1/illness-log/e1': { body: entry() },
    })
    renderAt('/yo/bitacora/e1/editar', <IllnessLogEditPage />, '/yo/bitacora/:entryId/editar')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('BITACORA')).toBeInTheDocument()
    expect(callsOf(mock)).toContain('PUT /accounts/a1/illness-log/e1')
  })
})
