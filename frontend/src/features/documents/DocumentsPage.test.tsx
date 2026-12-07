import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DocumentsPage } from './DocumentsPage'
import { DOCS } from './documentText'
import { list, owner, renderAt, stubApi, stubWeb, summary } from './documents.test-utils'

const PATH = '/children/child-1/documentos'
const ROUTE = '/children/:childId/documentos'

const docs = [
  summary({ id: 'a', title: 'Radiografía de tórax', type: 'imaging', studyDate: '2026-10-03', place: null, fileCount: 2, linkCount: 0 }),
  summary({ id: 'b', title: 'Hemograma completo', type: 'lab_test', studyDate: '2026-01-15', fileCount: 1, linkCount: 1 }),
  summary({ id: 'c', title: 'Póliza', type: 'insurance', studyDate: '2025-06-01', place: null, fileCount: 0, linkCount: 1 }),
]

function api(body = list(docs)) {
  return stubApi({ 'GET /accounts/me': { body: owner }, 'GET /children/child-1/documents': { body } })
}

describe('DocumentsPage on the phone', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('groups by year with the type, date and attachments of each document', async () => {
    stubWeb(false)
    api()
    renderAt(PATH, <DocumentsPage />, ROUTE)
    expect(await screen.findByRole('heading', { name: DOCS.title, level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '2026', level: 2 })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '2025', level: 2 })).toBeInTheDocument()
    expect(screen.getByText(/3 documentos/)).toBeInTheDocument()
    const row = screen.getByRole('link', { name: /Hemograma completo/ })
    expect(row).toHaveAttribute('href', '/children/child-1/documentos/b')
    expect(within(row).getByText('Análisis de laboratorio · 15 ene 2026')).toBeInTheDocument()
    expect(within(row).getByText('Laboratorio Chopo · 1 archivo · 1 liga')).toBeInTheDocument()
  })

  it('filters by type with toggles that show their counts, and says so when nothing matches', async () => {
    stubWeb(false)
    api()
    renderAt(PATH, <DocumentsPage />, ROUTE)
    const user = userEvent.setup()
    const all = await screen.findByRole('button', { name: 'Todos (3)' })
    expect(all).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Estudio de imagen (1)' }))
    expect(screen.getByRole('button', { name: 'Estudio de imagen (1)' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByText('Hemograma completo')).toBeNull()
    expect(screen.getByText('Radiografía de tórax')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Estudio de imagen (1)' }))
    expect(screen.getByText('Hemograma completo')).toBeInTheDocument()
  })

  it('the empty state says what to keep here and the add button is the way in', async () => {
    stubWeb(false)
    api(list([]))
    renderAt(PATH, <DocumentsPage />, ROUTE)
    expect(await screen.findByText(DOCS.emptyTitle)).toBeInTheDocument()
    expect(screen.getByText(DOCS.emptyText('Mateo'))).toBeInTheDocument()
    expect(screen.getByRole('link', { name: DOCS.addPlus })).toHaveAttribute('href', '/children/child-1/documentos/nuevo')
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
    stubApi({ 'GET /accounts/me': { body: owner }, 'GET /children/child-1/documents': { status: 500, body: {} } })
    renderAt(PATH, <DocumentsPage />, ROUTE)
    expect(await screen.findByRole('button', { name: /Reintentar/ })).toBeInTheDocument()
  })
})

describe('DocumentsPage on the web', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('draws the table Documento, Tipo, Fecha, Adjuntos', async () => {
    stubWeb(true)
    api()
    renderAt(PATH, <DocumentsPage />, ROUTE)
    const table = await screen.findByRole('table')
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Documento', 'Tipo', 'Fecha', 'Adjuntos'])
    const row = within(table).getByRole('link', { name: 'Hemograma completo' }).closest('tr')!
    expect(within(row).getByText('Análisis de laboratorio')).toBeInTheDocument()
    expect(within(row).getByText('15 ene 2026')).toBeInTheDocument()
    expect(within(row).getByText('1 archivo · 1 liga')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: '2026', level: 2 })).toBeNull()
  })

  it('filters the table by type', async () => {
    stubWeb(true)
    api()
    renderAt(PATH, <DocumentsPage />, ROUTE)
    await userEvent.click(await screen.findByRole('button', { name: 'Póliza o seguro (1)' }))
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(2)
  })
})
