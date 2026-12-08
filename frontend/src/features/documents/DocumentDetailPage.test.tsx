import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DocumentApiError } from './api'
import { DocumentDetailPage, openFailureText } from './DocumentDetailPage'
import { DOCS } from './documentText'
import { detail, owner, renderAt, stubApi, stubWeb } from './documents.test-utils'
import {
  OfflineError,
  resetConnectivity,
  setOfflineSession,
} from '../../shared/offline/connectivity'

const openDocumentFile = vi.fn()
vi.mock('./openDocumentFile', () => ({
  openDocumentFile: (...args: unknown[]) => openDocumentFile(...args),
}))

const PATH = '/children/child-1/documentos/d1'
const ROUTE = '/children/:childId/documentos/:documentId'

function api(doc = detail()) {
  return stubApi({
    'GET /accounts/me': { body: owner },
    'GET /children/child-1/documents/d1': { body: doc },
  })
}

describe.each([false, true])('DocumentDetailPage (web: %s)', (web) => {
  afterEach(() => {
    vi.unstubAllGlobals()
    openDocumentFile.mockReset()
    resetConnectivity()
  })

  it('offline: opening says it needs connection under the row, asks nothing, and Editar and Eliminar are off', async () => {
    stubWeb(web)
    api()
    setOfflineSession(true)
    renderAt(PATH, <DocumentDetailPage />, ROUTE)
    await userEvent.click(await screen.findByRole('button', { name: 'Abrir resultado.pdf' }))
    expect(screen.getByText(DOCS.offlineFile)).toBeInTheDocument()
    expect(openDocumentFile).not.toHaveBeenCalled()
    expect(screen.getByText(DOCS.offlineEdit)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: DOCS.edit })).toBeNull()
    expect(screen.getByRole('button', { name: DOCS.deleteDoc })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })

  it('shows the document as it was saved, the files first and the links with the notice', async () => {
    stubWeb(web)
    api(detail({ corrected: { at: '2026-12-08T10:00:00Z', by: 'Ana' } }))
    renderAt(PATH, <DocumentDetailPage />, ROUTE)
    expect(
      await screen.findByRole('heading', { name: 'Hemograma completo', level: 1 }),
    ).toBeInTheDocument()
    expect(screen.getByText('Análisis de laboratorio · 3 oct 2026')).toBeInTheDocument()
    expect(screen.getByText('Laboratorio Chopo')).toBeInTheDocument()
    expect(screen.getByText('En ayunas')).toBeInTheDocument()
    expect(screen.getByText('PDF · 612 KB')).toBeInTheDocument()
    expect(screen.getByText(/Agregado el 4 oct por Ana/)).toBeInTheDocument()
    expect(screen.getByText(/Corregido el 8 dic por Ana/)).toBeInTheDocument()
    expect(
      screen.getByText(
        (_: string, el: Element | null) =>
          el?.tagName === 'SPAN' && el.textContent === 'Se abre en: lab.example.com',
      ),
    ).toBeInTheDocument()
    expect(screen.getByText(DOCS.linkNotice)).toBeInTheDocument()
    const a = screen.getByRole('link', { name: DOCS.openLink })
    expect(a).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getByText(DOCS.filesDetail)).toBeInTheDocument()
  })

  it('opens a file with the session token and says nothing on success', async () => {
    stubWeb(web)
    api()
    openDocumentFile.mockResolvedValue(undefined)
    renderAt(PATH, <DocumentDetailPage />, ROUTE)
    await userEvent.click(await screen.findByRole('button', { name: 'Abrir resultado.pdf' }))
    await waitFor(() => expect(openDocumentFile).toHaveBeenCalled())
    const [subject, documentId, file] = openDocumentFile.mock.calls[0]
    expect(subject).toEqual({ kind: 'child', childId: 'child-1' })
    expect(documentId).toBe('d1')
    expect(file.id).toBe('f1')
    expect(screen.queryByText(DOCS.openFailed)).toBeNull()
  })

  it('says it could not load the file and lets the parent try again', async () => {
    stubWeb(web)
    api()
    openDocumentFile
      .mockRejectedValueOnce(new DocumentApiError('storage', 'x'))
      .mockResolvedValueOnce(undefined)
    renderAt(PATH, <DocumentDetailPage />, ROUTE)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Abrir resultado.pdf' }))
    expect(await screen.findByText(DOCS.openFailed)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Abrir resultado.pdf' }))
    await waitFor(() => expect(screen.queryByText(DOCS.openFailed)).toBeNull())
  })

  it('a document with only a link has no files section, and one with only files no links', async () => {
    stubWeb(web)
    api(detail({ files: [], note: null, place: null }))
    const { unmount } = renderAt(PATH, <DocumentDetailPage />, ROUTE)
    await screen.findByText(
      (_: string, el: Element | null) =>
        el?.tagName === 'SPAN' && el.textContent === 'Se abre en: lab.example.com',
    )
    expect(screen.queryByText(DOCS.filesDetail)).toBeNull()
    unmount()
    api(detail({ links: [] }))
    renderAt(PATH, <DocumentDetailPage />, ROUTE)
    await screen.findByText(DOCS.filesDetail)
    expect(screen.queryByText(DOCS.linkNotice)).toBeNull()
  })

  it('a person who only sees gets the note about writing', async () => {
    stubWeb(web)
    api(detail({ canWrite: false }))
    renderAt(PATH, <DocumentDetailPage />, ROUTE)
    expect(await screen.findByText(DOCS.caregiver)).toBeInTheDocument()
  })

  it('says the document is gone when the server does not know it', async () => {
    stubWeb(web)
    stubApi({
      'GET /accounts/me': { body: owner },
      'GET /children/child-1/documents/d1': { status: 404, body: { error: 'not_found' } },
    })
    renderAt(PATH, <DocumentDetailPage />, ROUTE)
    expect(await screen.findByText(DOCS.gone)).toBeInTheDocument()
  })
})

describe('openFailureText', () => {
  it('says it needs connection offline and the neutral sentence otherwise', () => {
    expect(openFailureText(new OfflineError())).toBe(DOCS.offlineFile)
    expect(openFailureText(new DocumentApiError('unknown', 'offline'))).toBe(DOCS.offlineFile)
    expect(openFailureText(new Error('x'))).toBe(DOCS.openFailed)
  })
})
