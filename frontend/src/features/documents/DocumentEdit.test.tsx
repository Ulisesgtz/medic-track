import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient } from '@tanstack/react-query'
import { DocumentDetailPage } from './DocumentDetailPage'
import { DocumentEditorPage } from './DocumentEditorPage'
import { DOCS } from './documentText'
import {
  bodyOf,
  callsOf,
  detail,
  freeOwner,
  list,
  owner,
  renderAt,
  stubApi,
  stubWeb,
} from './documents.test-utils'

vi.mock('../consultations/shrinkPhoto', () => ({ shrinkPhoto: async (f: File) => f }))

const EDIT_PATH = '/children/child-1/documentos/d1/editar'
const EDIT_ROUTE = '/children/:childId/documentos/:documentId/editar'
const GET = 'GET /children/child-1/documents/d1'
const PUT = 'PUT /children/child-1/documents/d1'
const DELETE = 'DELETE /children/child-1/documents/d1'

function editApi(
  save: { status?: number; body?: unknown } = { status: 200, body: detail({ version: 2 }) },
  account = owner,
) {
  return stubApi({
    'GET /accounts/me': { body: account },
    [GET]: { body: detail() },
    'GET /children/child-1/documents': { body: list([], { planAllowsAdd: account === owner }) },
    [PUT]: save,
  })
}

function lastPutVersion(mock: ReturnType<typeof vi.fn>): number {
  const calls = mock.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === 'PUT')
  return JSON.parse(String((calls[calls.length - 1][1] as RequestInit).body)).expectedVersion
}

describe.each([false, true])('editing a document (web: %s)', (web) => {
  afterEach(() => vi.unstubAllGlobals())

  it('starts from what is saved and sends the final lists with the version it read', async () => {
    stubWeb(web)
    const mock = editApi()
    renderAt(EDIT_PATH, <DocumentEditorPage />, EDIT_ROUTE)
    expect(
      await screen.findByRole('heading', { name: DOCS.editTitle, level: 1 }),
    ).toBeInTheDocument()
    const title = await screen.findByLabelText(/^Título/)
    await waitFor(() => expect(title).toHaveValue('Hemograma completo'))
    expect(screen.getByText('Resultados en línea')).toBeInTheDocument()
    const user = userEvent.setup()
    await user.clear(title)
    await user.type(title, 'Biometría')
    await user.click(screen.getByRole('button', { name: DOCS.save }))
    expect(await screen.findByText('DETALLE')).toBeInTheDocument()
    expect(bodyOf(mock, PUT)).toMatchObject({
      title: 'Biometría',
      expectedVersion: 1,
      files: [{ id: 'f1' }],
      links: [{ id: 'l1', url: 'https://lab.example.com/r', name: 'Resultados en línea' }],
    })
  })

  it('drops a saved file from the list without asking the server to delete anything yet', async () => {
    stubWeb(web)
    const mock = editApi()
    renderAt(EDIT_PATH, <DocumentEditorPage />, EDIT_ROUTE)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Quitar resultado.pdf' }))
    await user.click(screen.getByRole('button', { name: DOCS.save }))
    await screen.findByText('DETALLE')
    expect(bodyOf(mock, PUT).files).toEqual([])
    expect(callsOf(mock).some((c) => c.startsWith('DELETE'))).toBe(false)
  })

  it('on a conflict keeps what was typed, names the saved version and the next save uses its version', async () => {
    stubWeb(web)
    let reads = 0
    const mock = stubApi({
      'GET /accounts/me': { body: owner },
      'GET /children/child-1/documents': { body: list() },
      [GET]: () => ({
        body: reads++ === 0 ? detail() : detail({ title: 'Cambiado por Ana', version: 5 }),
      }),
      [PUT]: () =>
        lastPutVersion(mock) === 1
          ? { status: 409, body: { error: 'document_conflict', currentVersion: 5 } }
          : { body: detail({ version: 6 }) },
    })
    renderAt(EDIT_PATH, <DocumentEditorPage />, EDIT_ROUTE)
    const user = userEvent.setup()
    const title = await screen.findByLabelText(/^Título/)
    await waitFor(() => expect(title).toHaveValue('Hemograma completo'))
    await user.type(title, ' B')
    await user.click(screen.getByRole('button', { name: DOCS.save }))
    const banner = await screen.findByText(DOCS.conflictTitle)
    expect(title).toHaveValue('Hemograma completo B')
    await user.click(
      within(banner.parentElement as HTMLElement).getByRole('button', {
        name: DOCS.conflictAction,
      }),
    )
    await waitFor(() => expect(screen.queryByText(DOCS.conflictTitle)).toBeNull())
    expect(title).toHaveValue('Hemograma completo B')
    // the saved revision is shown read-only in a window of its own
    const dialog = await screen.findByRole('dialog', { name: DOCS.conflictAction })
    expect(within(dialog).getByText('Cambiado por Ana')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: DOCS.close }))
    expect(screen.queryByRole('dialog')).toBeNull()
    // the button that opened it is gone with the banner: focus goes back to a control that stays (Guardar), never to the page
    expect(screen.getByRole('button', { name: DOCS.save })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: DOCS.save }))
    await screen.findByText('DETALLE')
    expect(lastPutVersion(mock)).toBe(5)
  })

  it('on a conflict the attachments follow the saved revision: what the other person added stays, what they removed goes', async () => {
    stubWeb(web)
    let reads = 0
    const mock = stubApi({
      'GET /accounts/me': { body: owner },
      'GET /children/child-1/documents': { body: list() },
      [GET]: () => ({
        body:
          reads++ === 0
            ? detail()
            : detail({
                version: 5,
                files: [{ id: 'f9', kind: 'pdf', name: 'nuevo-de-ana.pdf', size: 2048 }],
              }),
      }),
      [PUT]: () =>
        lastPutVersion(mock) === 1
          ? { status: 409, body: { error: 'document_conflict', currentVersion: 5 } }
          : { body: detail({ version: 6 }) },
    })
    renderAt(EDIT_PATH, <DocumentEditorPage />, EDIT_ROUTE)
    const user = userEvent.setup()
    const title = await screen.findByLabelText(/^Título/)
    await waitFor(() => expect(title).toHaveValue('Hemograma completo'))
    await user.type(title, ' B')
    await user.click(screen.getByRole('button', { name: DOCS.save }))
    await user.click(await screen.findByRole('button', { name: DOCS.conflictAction }))
    await user.click(await screen.findByRole('button', { name: DOCS.close }))
    expect(await screen.findByText('nuevo-de-ana.pdf')).toBeInTheDocument()
    expect(screen.queryByText('resultado.pdf')).toBeNull()
    await user.click(screen.getByRole('button', { name: DOCS.save }))
    await screen.findByText('DETALLE')
    const puts = mock.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === 'PUT')
    const last = JSON.parse(String((puts[puts.length - 1][1] as RequestInit).body))
    expect(last.files).toEqual([{ id: 'f9' }])
    expect(last.title).toBe('Hemograma completo B')
    expect(last.expectedVersion).toBe(5)
  })

  it('does not start the form from a copy kept on the phone (its links have no address) but from the server answer', async () => {
    stubWeb(web)
    const mock = stubApi({
      'GET /accounts/me': { body: owner },
      'GET /children/child-1/documents': { body: list() },
      [GET]: { body: detail() },
      [PUT]: { body: detail({ version: 2 }) },
    })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    client.setQueryData(['documents', 'child-1', 'one', 'd1'], detail({ links: [{ id: 'l1', url: '', host: 'lab.example.com', name: null }] }))
    renderAt(EDIT_PATH, <DocumentEditorPage />, EDIT_ROUTE, client)
    expect(await screen.findByText('Resultados en línea')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: DOCS.save }))
    await screen.findByText('DETALLE')
    const put = mock.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === 'PUT')!
    expect(JSON.parse(String((put[1] as RequestInit).body)).links[0].url).toBe('https://lab.example.com/r')
  })

  it('a failed read after a copy kept on the phone does not seed the form: the answer that comes later does', async () => {
    stubWeb(web)
    let reads = 0
    const mock = stubApi({
      'GET /accounts/me': { body: owner },
      'GET /children/child-1/documents': { body: list() },
      [GET]: () => (reads++ === 0 ? { status: 500, body: { error: 'x' } } : { body: detail() }),
      [PUT]: { body: detail({ version: 2 }) },
    })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    client.setQueryData(['documents', 'child-1', 'one', 'd1'], detail({ links: [{ id: 'l1', url: '', host: 'lab.example.com', name: null }] }))
    renderAt(EDIT_PATH, <DocumentEditorPage />, EDIT_ROUTE, client)
    await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('Resultados en línea')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: DOCS.save }))
    await screen.findByText('DETALLE')
    const put = mock.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === 'PUT')!
    expect(JSON.parse(String((put[1] as RequestInit).body)).links[0].url).toBe('https://lab.example.com/r')
  })

  it('without the plan, adding a link opens the notice and changes nothing', async () => {
    stubWeb(web)
    editApi(undefined, freeOwner)
    renderAt(EDIT_PATH, <DocumentEditorPage />, EDIT_ROUTE)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Agregar liga' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(screen.queryByLabelText(/^Liga \d$/)).toBeNull()
  })

  it('says a general failure in neutral words', async () => {
    stubWeb(web)
    editApi({ status: 500, body: { error: 'x' } })
    renderAt(EDIT_PATH, <DocumentEditorPage />, EDIT_ROUTE)
    const title = await screen.findByLabelText(/^Título/)
    await waitFor(() => expect(title).toHaveValue('Hemograma completo'))
    await userEvent.click(screen.getByRole('button', { name: DOCS.save }))
    expect(await screen.findByText(DOCS.saveFailed)).toBeInTheDocument()
  })
})

describe.each([false, true])('adding without the plan (web: %s)', (web) => {
  afterEach(() => vi.unstubAllGlobals())

  it('opens the plan notice instead of the form and goes back to the list on «Ahora no»', async () => {
    stubWeb(web)
    stubApi({
      'GET /accounts/me': { body: freeOwner },
      'GET /children/child-1/documents': { body: list([], { planAllowsAdd: false }) },
    })
    renderAt(
      '/children/child-1/documentos/nuevo',
      <DocumentEditorPage />,
      '/children/:childId/documentos/nuevo',
    )
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Ahora no/ }))
    expect(await screen.findByText('LISTA')).toBeInTheDocument()
  })
})

describe.each([false, true])('deleting a document (web: %s)', (web) => {
  afterEach(() => vi.unstubAllGlobals())
  const PATH = '/children/child-1/documentos/d1'
  const ROUTE = '/children/:childId/documentos/:documentId'

  function api(doc = detail(), del: { status?: number; body?: unknown } = { status: 204 }) {
    return stubApi({ 'GET /accounts/me': { body: owner }, [GET]: { body: doc }, [DELETE]: del })
  }

  it('offers Editar and Eliminar to who can write, asks first and goes back to the list', async () => {
    stubWeb(web)
    const mock = api()
    renderAt(PATH, <DocumentDetailPage />, ROUTE)
    expect(await screen.findByRole('link', { name: DOCS.edit })).toHaveAttribute(
      'href',
      '/children/child-1/documentos/d1/editar',
    )
    await userEvent.click(screen.getByRole('button', { name: DOCS.deleteDoc }))
    expect(await screen.findByText(DOCS.deleteTitle)).toBeInTheDocument()
    expect(callsOf(mock)).not.toContain(DELETE)
    await userEvent.click(screen.getByRole('button', { name: DOCS.deleteConfirm }))
    expect(await screen.findByText('LISTA')).toBeInTheDocument()
    expect(callsOf(mock)).toContain(DELETE)
  })

  it('«Cancelar» closes the dialog and deletes nothing', async () => {
    stubWeb(web)
    const mock = api()
    renderAt(PATH, <DocumentDetailPage />, ROUTE)
    await userEvent.click(await screen.findByRole('button', { name: DOCS.deleteDoc }))
    await userEvent.click(screen.getByRole('button', { name: DOCS.deleteCancel }))
    expect(screen.queryByText(DOCS.deleteTitle)).toBeNull()
    expect(callsOf(mock)).not.toContain(DELETE)
  })

  it('says it could not delete, in neutral words, and keeps the dialog', async () => {
    stubWeb(web)
    api(detail(), { status: 500, body: { error: 'x' } })
    renderAt(PATH, <DocumentDetailPage />, ROUTE)
    await userEvent.click(await screen.findByRole('button', { name: DOCS.deleteDoc }))
    await userEvent.click(screen.getByRole('button', { name: DOCS.deleteConfirm }))
    expect(await screen.findByText(DOCS.deleteFailed)).toBeInTheDocument()
  })

  it('offers neither to who can only see', async () => {
    stubWeb(web)
    api(detail({ canWrite: false }))
    renderAt(PATH, <DocumentDetailPage />, ROUTE)
    await screen.findByText(DOCS.caregiver)
    expect(screen.queryByRole('link', { name: DOCS.edit })).toBeNull()
    expect(screen.queryByRole('button', { name: DOCS.deleteDoc })).toBeNull()
  })
})
