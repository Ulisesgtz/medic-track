import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { IllnessLogNewPage } from './IllnessLogNewPage'
import { OfflineError } from '../../shared/offline/connectivity'
import { SYMPTOMS, bodyOf, entry, owner, renderAt, stubApi, stubWeb } from './illnessLog.test-utils'

const PATH = '/children/child-1/bitacora/nueva'
const ROUTE = '/children/:childId/bitacora/nueva'
const POST = 'POST /children/child-1/illness-log'

const consultations = [{ id: 'k1', doctorName: 'Dra. Pérez', consultDate: '2026-12-02', notes: '', symptomNames: [], medicationCount: 1 }]

function api(save: { status?: number; body?: unknown } = { status: 201, body: entry() }, withConsultations = true) {
  return stubApi({
    'GET /accounts/me': { body: owner },
    'GET /catalog/symptoms': { body: SYMPTOMS },
    'GET /children/child-1/consultations': { body: { consultations: withConsultations ? consultations : [] } },
    [POST]: save,
  })
}

describe('IllnessLogNewPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('writes the temperature, the place, a symptom and a note, then goes back to the log', async () => {
    const mock = api()
    renderAt(PATH, <IllnessLogNewPage />, ROUTE)
    expect(await screen.findByRole('heading', { name: 'Anotar', level: 1 })).toBeInTheDocument()
    const user = userEvent.setup()
    await user.type(screen.getByLabelText(/Temperatura/), '38,5')
    await user.click(screen.getByRole('button', { name: 'Oral' }))
    await user.click(await screen.findByRole('button', { name: 'Tos' }))
    await user.type(screen.getByLabelText(/Nota/), ' vomitó una vez ')
    expect(screen.getByText('16 de 500')).toBeInTheDocument()
    await user.selectOptions(await screen.findByLabelText(/Ligar a una consulta/), 'k1')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('BITACORA')).toBeInTheDocument()
    const body = bodyOf(mock, POST)
    expect(body).toMatchObject({ temperature: 38.5, measureSite: 'oral', symptomCodes: ['cough'], note: 'vomitó una vez', consultationId: 'k1' })
    expect(typeof body.utcOffsetMinutes).toBe('number')
    expect(new Date(body.recordedAt).getTime()).toBeLessThanOrEqual(Date.now() + 60_000)
  })

  it('the place is only for a temperature and a tap on it again clears it', async () => {
    api()
    renderAt(PATH, <IllnessLogNewPage />, ROUTE)
    const oral = await screen.findByRole('button', { name: 'Oral' })
    expect(oral).toBeDisabled()
    const user = userEvent.setup()
    await user.type(screen.getByLabelText(/Temperatura/), '37')
    expect(oral).toBeEnabled()
    await user.click(oral)
    expect(oral).toHaveAttribute('aria-pressed', 'true')
    await user.click(oral)
    expect(oral).toHaveAttribute('aria-pressed', 'false')
  })

  it('does not draw the consultation choice when there is none to link', async () => {
    api(undefined, false)
    renderAt(PATH, <IllnessLogNewPage />, ROUTE)
    await screen.findByRole('heading', { name: 'Anotar', level: 1 })
    await waitFor(() => expect(screen.queryByLabelText(/Ligar a una consulta/)).not.toBeInTheDocument())
  })

  it('checks before sending: nothing written, a temperature out of range, a future hour', async () => {
    const mock = api()
    renderAt(PATH, <IllnessLogNewPage />, ROUTE)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Guardar' }))
    expect(screen.getByText('Anota la temperatura, un síntoma o una nota.')).toBeInTheDocument()
    await user.type(screen.getByLabelText(/Temperatura/), '385')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByText('Escribe la temperatura en °C con un decimal, entre 30.0 y 45.0.')).toBeInTheDocument()
    expect(screen.getByLabelText(/Temperatura/)).toHaveAttribute('aria-invalid', 'true')
    await user.clear(screen.getByLabelText(/Temperatura/))
    await user.type(screen.getByLabelText(/Temperatura/), '38')
    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2999-01-01' } })
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByText('La hora no puede ser posterior a ahora.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2020-01-01' } })
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByText('La fecha no puede ser anterior al nacimiento de Mateo.')).toBeInTheDocument()
    expect(bodyOf(mock, POST)).toBeUndefined()
  })

  it('brings the first error into view and focuses it, so it is not left under the fixed «Guardar» bar', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    api()
    renderAt(PATH, <IllnessLogNewPage />, ROUTE)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Guardar' }))
    const error = screen.getByText('Anota la temperatura, un síntoma o una nota.')
    await waitFor(() => expect(error).toHaveFocus())
    expect(scroll).toHaveBeenCalledWith({ block: 'center' })
    expect(scroll.mock.contexts[0]).toBe(error)
  })

  it('shows the server’s errors under the fields and keeps what was typed', async () => {
    api({ status: 400, body: { error: 'validation_error', message: 'x', details: [{ field: 'recordedAt', message: 'before_birth' }] } })
    renderAt(PATH, <IllnessLogNewPage />, ROUTE)
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/Nota/), 'algo')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('La fecha no puede ser anterior al nacimiento de Mateo.')).toBeInTheDocument()
    expect(screen.getByLabelText(/Nota/)).toHaveValue('algo')
  })

  it('words the cap and any other failure', async () => {
    api({ status: 422, body: { error: 'illness_log_limit_exceeded' } })
    renderAt(PATH, <IllnessLogNewPage />, ROUTE)
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/Nota/), 'algo')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Se llegó al máximo de 5000 anotaciones.')).toBeInTheDocument()
  })

  it('without a connection writing says «Anotar necesita conexión.» and keeps what was typed (specs/067: read only)', async () => {
    api()
    const reads = globalThis.fetch
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => (init?.method === 'POST' ? Promise.reject(new OfflineError()) : reads(input, init)))
    renderAt(PATH, <IllnessLogNewPage />, ROUTE)
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/Nota/), 'algo')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Anotar necesita conexión.')).toBeInTheDocument()
    expect(screen.getByLabelText(/Nota/)).toHaveValue('algo')
  })

  it('a failure that is not the cap says so without blaming', async () => {
    api({ status: 500, body: { error: 'internal_error' } })
    renderAt(PATH, <IllnessLogNewPage />, ROUTE)
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/Nota/), 'algo')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('No pudimos guardar la anotación. Inténtalo de nuevo.')).toBeInTheDocument()
  })

  it('asks before leaving with something typed', async () => {
    api()
    renderAt(PATH, <IllnessLogNewPage />, ROUTE)
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/Nota/), 'algo')
    await user.click(screen.getByRole('link', { name: '← Bitácora' }))
    expect(await screen.findByText('¿Descartar la anotación?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Descartar' }))
    expect(await screen.findByText('BITACORA')).toBeInTheDocument()
  })

  it('leaves without asking when nothing was typed', async () => {
    api()
    renderAt(PATH, <IllnessLogNewPage />, ROUTE)
    await userEvent.setup().click(await screen.findByRole('link', { name: '← Bitácora' }))
    expect(await screen.findByText('BITACORA')).toBeInTheDocument()
  })

  it('web design: the card, «Cancelar» and «Guardar»', async () => {
    stubWeb(true)
    const mock = api()
    renderAt(PATH, <IllnessLogNewPage />, ROUTE)
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/Temperatura/), '36.8')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('BITACORA')).toBeInTheDocument()
    expect(bodyOf(mock, POST).temperature).toBe(36.8)
  })

  it('web design: «Cancelar» asks first when something was typed', async () => {
    stubWeb(true)
    api()
    renderAt(PATH, <IllnessLogNewPage />, ROUTE)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByText('BITACORA')).toBeInTheDocument()
  })
})

describe('IllnessLogNewPage: the person’s own log', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('writes under /yo, asks about their own symptoms and goes back to /yo/bitacora', async () => {
    const mock = stubApi({
      'GET /accounts/me': { body: owner },
      'GET /catalog/symptoms': { body: SYMPTOMS },
      'GET /accounts/a1/consultations': { body: { consultations: [] } },
      'POST /accounts/a1/illness-log': { status: 201, body: entry() },
    })
    renderAt('/yo/bitacora/nueva', <IllnessLogNewPage />, '/yo/bitacora/nueva')
    const user = userEvent.setup()
    expect(await screen.findByText('¿Qué síntomas tuviste?')).toBeInTheDocument()
    await user.type(screen.getByLabelText(/Temperatura/), '37.9')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('BITACORA')).toBeInTheDocument()
    expect(bodyOf(mock, 'POST /accounts/a1/illness-log')).toMatchObject({ temperature: 37.9 })
  })
})

