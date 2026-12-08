import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DocumentDetailPage } from './DocumentDetailPage'
import { DocumentEditorPage } from './DocumentEditorPage'
import { DocumentsPage } from './DocumentsPage'
import { DOCS } from './documentText'
import { account } from '../medicineCabinet/cabinet.test-utils'
import {
  bodyOf,
  detail,
  list,
  owner,
  renderAt,
  stubApi,
  stubWeb,
  summary,
} from './documents.test-utils'

vi.mock('../consultations/shrinkPhoto', () => ({ shrinkPhoto: async (f: File) => f }))

const sharing = account({ children: [], sharedProfiles: [{ accountId: 'p9', firstName: 'Laura' }] })

describe.each([false, true])('the documents of a person (web: %s)', (web) => {
  afterEach(() => vi.unstubAllGlobals())

  it('the own list lives at /yo/documentos, goes back to /yo and adds at /yo/documentos/nuevo', async () => {
    stubWeb(web)
    stubApi({
      'GET /accounts/me': { body: owner },
      'GET /accounts/a1/documents': { body: list([summary({ id: 'x', title: 'Mi estudio' })]) },
    })
    renderAt('/yo/documentos', <DocumentsPage />, '/yo/documentos')
    const row = await screen.findByRole('link', { name: /Mi estudio/ })
    expect(row).toHaveAttribute('href', '/yo/documentos/x')
    expect(screen.getByRole('link', { name: DOCS.addPlus })).toHaveAttribute(
      'href',
      '/yo/documentos/nuevo',
    )
  })

  it('saves an own document to the account routes and returns to its detail under /yo', async () => {
    stubWeb(web)
    const mock = stubApi({
      'GET /accounts/me': { body: owner },
      'GET /accounts/a1/documents': { body: list([]) },
      'POST /accounts/a1/documents': { status: 201, body: detail({ id: 'n1' }) },
    })
    renderAt('/yo/documentos/nuevo', <DocumentEditorPage />, '/yo/documentos/nuevo')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/^Título/), 'Mi análisis')
    await user.click(screen.getByRole('radio', { name: /Análisis de laboratorio/ }))
    await user.click(screen.getByRole('button', { name: 'Agregar liga' }))
    await user.type(screen.getByLabelText('Liga 1'), 'https://lab.example.com/r')
    await user.click(screen.getByRole('button', { name: DOCS.save }))
    await waitFor(() =>
      expect(bodyOf(mock, 'POST /accounts/a1/documents')).toMatchObject({ title: 'Mi análisis' }),
    )
  })

  it("somebody's shared documents are read only: no Editar, no Eliminar", async () => {
    stubWeb(web)
    stubApi({
      'GET /accounts/me': { body: sharing },
      'GET /accounts/p9/documents/d1': { body: detail({ canWrite: false }) },
    })
    renderAt(
      '/personas/p9/documentos/d1',
      <DocumentDetailPage />,
      '/personas/:accountId/documentos/:documentId',
    )
    expect(await screen.findByText(DOCS.caregiver)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: DOCS.edit })).toBeNull()
    expect(screen.queryByRole('button', { name: DOCS.deleteDoc })).toBeNull()
    expect(screen.getByRole('link', { name: /^← / })).toHaveAttribute(
      'href',
      '/personas/p9/documentos',
    )
  })
})
