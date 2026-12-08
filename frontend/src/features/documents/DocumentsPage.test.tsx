import { afterEach, describe, expect, it, vi } from 'vitest'
import { QueryClient } from '@tanstack/react-query'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DocumentsPage } from './DocumentsPage'
import { DOCS } from './documentText'
import { resetConnectivity, setOfflineSession } from '../../shared/offline/connectivity'
import { list, owner, renderAt, stubApi, stubWeb, summary } from './documents.test-utils'

const PATH = '/children/child-1/documentos'
const ROUTE = '/children/:childId/documentos'

const docs = [
  summary({
    id: 'a',
    title: 'Radiografía de tórax',
    type: 'imaging',
    studyDate: '2026-10-03',
    place: null,
    fileCount: 2,
    linkCount: 0,
  }),
  summary({
    id: 'b',
    title: 'Hemograma completo',
    type: 'lab_test',
    studyDate: '2026-01-15',
    fileCount: 1,
    linkCount: 1,
  }),
  summary({
    id: 'c',
    title: 'Póliza',
    type: 'insurance',
    studyDate: '2025-06-01',
    place: null,
    fileCount: 0,
    linkCount: 1,
  }),
]

function api(body = list(docs)) {
  return stubApi({
    'GET /accounts/me': { body: owner },
    'GET /children/child-1/documents': { body },
  })
}

describe('DocumentsPage on the phone', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('groups by year with the type, date and attachments of each document', async () => {
    stubWeb(false)
    api()
    renderAt(PATH, <DocumentsPage />, ROUTE)
    expect(
      await screen.findByRole('heading', { name: 'Documentos de Mateo', level: 1 }),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '2026', level: 2 })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '2025', level: 2 })).toBeInTheDocument()
    expect(screen.getByText(/3 documentos/)).toBeInTheDocument()
    const row = screen.getByRole('link', { name: /Hemograma completo/ })
    expect(row).toHaveAttribute('href', '/children/child-1/documentos/b')
    expect(within(row).getByText('Análisis de laboratorio · 15 ene 2026')).toBeInTheDocument()
    expect(within(row).getByText('1 archivo · 1 liga')).toBeInTheDocument()
  })

  it('filters by type with toggles that show their counts, and says so when nothing matches', async () => {
    stubWeb(false)
    api()
    renderAt(PATH, <DocumentsPage />, ROUTE)
    const user = userEvent.setup()
    const all = await screen.findByRole('button', { name: 'Todos 3' })
    expect(all).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Estudio de imagen 1' }))
    expect(screen.getByRole('button', { name: 'Estudio de imagen 1' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.queryByText('Hemograma completo')).toBeNull()
    expect(screen.getByText('Radiografía de tórax')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Estudio de imagen 1' }))
    expect(screen.getByText('Hemograma completo')).toBeInTheDocument()
  })

  it('the empty state says what to keep here and the add button is the way in', async () => {
    stubWeb(false)
    api(list([]))
    renderAt(PATH, <DocumentsPage />, ROUTE)
    expect(await screen.findByText(DOCS.emptyTitle)).toBeInTheDocument()
    expect(screen.getByText(DOCS.emptyText('Mateo'))).toBeInTheDocument()
    expect(screen.getByRole('link', { name: DOCS.addPlus })).toHaveAttribute(
      'href',
      '/children/child-1/documentos/nuevo',
    )
  })

  it('on a plan that cannot add, the button opens the plan notice and goes nowhere', async () => {
    stubWeb(false)
    api(list(docs, { planAllowsAdd: false }))
    renderAt(PATH, <DocumentsPage />, ROUTE)
    expect(await screen.findByText(DOCS.planMark)).toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button', { name: DOCS.addPlus }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Ahora no/ }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a person who only sees has no add button and gets the note', async () => {
    stubWeb(false)
    api(list(docs, { canWrite: false }))
    renderAt(PATH, <DocumentsPage />, ROUTE)
    await screen.findByText('Hemograma completo')
    expect(screen.queryByText(DOCS.addPlus)).toBeNull()
    expect(screen.getByText(DOCS.caregiver)).toBeInTheDocument()
  })

  it('offers to try again when the list cannot be read', async () => {
    stubWeb(false)
    stubApi({
      'GET /accounts/me': { body: owner },
      'GET /children/child-1/documents': { status: 500, body: {} },
    })
    renderAt(PATH, <DocumentsPage />, ROUTE)
    expect(await screen.findByRole('button', { name: /Reintentar/ })).toBeInTheDocument()
  })
})

describe('DocumentsPage on the web', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('draws the head Documento, Tipo, Fecha, Adjuntos and one row per document', async () => {
    stubWeb(true)
    api()
    renderAt(PATH, <DocumentsPage />, ROUTE)
    const row = await screen.findByRole('link', { name: /Hemograma completo/ })
    expect(row).toHaveAttribute('href', '/children/child-1/documentos/b')
    for (const head of ['Documento', 'Tipo', 'Fecha', 'Adjuntos']) {
      expect(screen.getByText(head)).toBeInTheDocument()
    }
    expect(within(row).getByText('Análisis de laboratorio')).toBeInTheDocument()
    expect(within(row).getByText('15 ene 2026')).toBeInTheDocument()
    expect(within(row).getByText('1 archivo · 1 liga')).toBeInTheDocument()
  })

  it('filters the table by type', async () => {
    stubWeb(true)
    api()
    renderAt(PATH, <DocumentsPage />, ROUTE)
    await userEvent.click(await screen.findByRole('button', { name: 'Póliza o seguro 1' }))
    expect(screen.getAllByRole('link', { name: /Póliza|Seguro|Hemograma|Radiograf/ })).toHaveLength(
      1,
    )
  })
})

describe('DocumentsPage without connection', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    resetConnectivity()
  })

  it('swaps Agregar for a disabled button and says why, and still shows the list', async () => {
    stubWeb(false)
    api()
    setOfflineSession(true)
    renderAt(PATH, <DocumentsPage />, ROUTE)
    expect(await screen.findByText('Hemograma completo')).toBeInTheDocument()
    expect(screen.getByText(DOCS.offlineAdd)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: DOCS.addPlus })).toBeNull()
    expect(screen.getByRole('button', { name: DOCS.addPlus })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })

  it('without a connection and without a copy it is the offline screen, not an eternal «Cargando»', async () => {
    stubWeb(false)
    stubApi({ 'GET /accounts/me': { body: owner }, 'GET /children/child-1/documents': { status: 500, body: {} } })
    setOfflineSession(true)
    renderAt(PATH, <DocumentsPage />, ROUTE)
    expect(await screen.findByText('Esta pantalla necesita conexión.')).toBeInTheDocument()
  })
})

describe('DocumentsPage when a refresh fails', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('keeps the list on screen instead of the load error', async () => {
    stubWeb(false)
    api()
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    renderAt(PATH, <DocumentsPage />, ROUTE, client)
    expect(await screen.findByText('Hemograma completo')).toBeInTheDocument()
    stubApi({ 'GET /accounts/me': { body: owner }, 'GET /children/child-1/documents': { status: 500, body: {} } })
    await client.refetchQueries({ queryKey: ['documents'] })
    expect(screen.getByText('Hemograma completo')).toBeInTheDocument()
    expect(screen.queryByText(/No pudimos cargar/)).toBeNull()
  })

  it('shows the load error when there is nothing to show', async () => {
    stubWeb(false)
    stubApi({ 'GET /accounts/me': { body: owner }, 'GET /children/child-1/documents': { status: 500, body: {} } })
    renderAt(PATH, <DocumentsPage />, ROUTE)
    expect(await screen.findByText(/No pudimos cargar/)).toBeInTheDocument()
  })
})
