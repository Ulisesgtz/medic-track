import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DocumentEditorPage } from './DocumentEditorPage'
import { DOCS, TYPE_NAMES } from './documentText'
import { bodyOf, callsOf, detail, owner, renderAt, stubApi, stubWeb } from './documents.test-utils'

const uploadFile = vi.fn()
vi.mock('./upload', () => ({ uploadFile: (...args: unknown[]) => uploadFile(...args) }))
vi.mock('../consultations/shrinkPhoto', () => ({ shrinkPhoto: async (f: File) => f }))

const PATH = '/children/child-1/documentos/nuevo'
const ROUTE = '/children/:childId/documentos/nuevo'
const POST = 'POST /children/child-1/documents'

function api(save: { status?: number; body?: unknown } = { status: 201, body: detail() }) {
  return stubApi({ 'GET /accounts/me': { body: owner }, [POST]: save })
}

async function fillBasics(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText(/^Título/), '  Hemograma ')
  await user.click(screen.getByRole('radio', { name: TYPE_NAMES.lab_test }))
}

function attachLink() {
  return userEvent.setup().click(screen.getByRole('button', { name: 'Agregar liga' }))
}

describe('DocumentEditorPage when the window crosses 900 px', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    uploadFile.mockReset()
  })

  it('a file still going up when the layout changes keeps the form from saving without it', async () => {
    let wide = false
    const listeners = new Set<() => void>()
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation(() => ({
        get matches() {
          return wide
        },
        addEventListener: (_: string, cb: () => void) => listeners.add(cb),
        removeEventListener: (_: string, cb: () => void) => listeners.delete(cb),
      })),
    )
    const mock = api()
    let finish: (v: unknown) => void = () => undefined
    uploadFile.mockReturnValueOnce({
      promise: new Promise((resolve) => {
        finish = resolve
      }),
      abort: vi.fn(),
    })
    renderAt(PATH, <DocumentEditorPage />, ROUTE)
    const user = userEvent.setup()
    await fillBasics(user)
    fireEvent.change(screen.getByTestId('photo-input'), {
      target: { files: [new File(['x'], 'estudio.jpg', { type: 'image/jpeg' })] },
    })
    await screen.findByRole('progressbar')
    await act(async () => {
      wide = true
      listeners.forEach((cb) => cb())
    })
    // the other layout still shows the upload and does not let the form be saved without it
    expect(await screen.findByRole('progressbar')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: DOCS.save }))
    expect(await screen.findByText(DOCS.uploadsPending)).toBeInTheDocument()
    expect(callsOf(mock)).not.toContain(POST)
    await act(async () => finish({ uploadId: 'u1', kind: 'jpeg', size: 2048, name: 'estudio.jpg' }))
    await screen.findByText('Foto · 2 KB')
    await user.click(screen.getByRole('button', { name: DOCS.save }))
    await screen.findByText('DETALLE')
    expect(bodyOf(mock, POST).uploads).toEqual(['u1'])
  })
})

describe.each([false, true])('DocumentEditorPage (web: %s)', (web) => {
  afterEach(() => {
    vi.unstubAllGlobals()
    uploadFile.mockReset()
  })

  it('saves with a title, a type and a link, then goes to the detail', async () => {
    stubWeb(web)
    const mock = api()
    renderAt(PATH, <DocumentEditorPage />, ROUTE)
    expect(
      await screen.findByRole('heading', { name: DOCS.addTitle, level: 1 }),
    ).toBeInTheDocument()
    const user = userEvent.setup()
    await fillBasics(user)
    await attachLink()
    await user.type(screen.getByLabelText('Liga 1'), 'https://lab.example.com/r')
    await user.click(screen.getByRole('button', { name: DOCS.save }))
    expect(await screen.findByText('DETALLE')).toBeInTheDocument()
    expect(bodyOf(mock, POST)).toMatchObject({
      title: 'Hemograma',
      type: 'lab_test',
      uploads: [],
      links: [{ url: 'https://lab.example.com/r', name: null }],
      place: null,
      note: null,
    })
  })

  it('asks for what is missing, in red under each field, and sends nothing', async () => {
    stubWeb(web)
    const mock = api()
    renderAt(PATH, <DocumentEditorPage />, ROUTE)
    await screen.findByLabelText(/^Título/)
    await userEvent.click(screen.getByRole('button', { name: DOCS.save }))
    expect(await screen.findByText(DOCS.titleRequired)).toBeInTheDocument()
    expect(screen.getByText(DOCS.typeRequired)).toBeInTheDocument()
    expect(screen.getByText(DOCS.noAttachments)).toBeInTheDocument()
    expect(screen.getByLabelText(/^Título/).className).toContain('border-error')
    expect(callsOf(mock)).not.toContain(POST)
  })

  it('sends the files already uploaded to the waiting zone by their id', async () => {
    stubWeb(web)
    const mock = api()
    uploadFile.mockReturnValueOnce({
      promise: Promise.resolve({ uploadId: 'u1', kind: 'jpeg', size: 2048, name: 'estudio.jpg' }),
      abort: vi.fn(),
    })
    renderAt(PATH, <DocumentEditorPage />, ROUTE)
    const user = userEvent.setup()
    await fillBasics(user)
    fireEvent.change(screen.getByTestId('photo-input'), {
      target: { files: [new File(['x'], 'estudio.jpg', { type: 'image/jpeg' })] },
    })
    expect(await screen.findByText('Foto · 2 KB')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: DOCS.save }))
    await screen.findByText('DETALLE')
    expect(bodyOf(mock, POST).uploads).toEqual(['u1'])
  })

  it('does not save while a chosen file is still going up, and saves once it is there', async () => {
    stubWeb(web)
    const mock = api()
    let finish: (v: unknown) => void = () => undefined
    uploadFile.mockReturnValueOnce({
      promise: new Promise((resolve) => {
        finish = resolve
      }),
      abort: vi.fn(),
    })
    renderAt(PATH, <DocumentEditorPage />, ROUTE)
    const user = userEvent.setup()
    await fillBasics(user)
    await attachLink()
    await user.type(screen.getByLabelText('Liga 1'), 'https://lab.example.com/r')
    fireEvent.change(screen.getByTestId('photo-input'), {
      target: { files: [new File(['x'], 'estudio.jpg', { type: 'image/jpeg' })] },
    })
    await screen.findByRole('progressbar')
    await user.click(screen.getByRole('button', { name: DOCS.save }))
    expect(await screen.findByText(DOCS.uploadsPending)).toBeInTheDocument()
    expect(callsOf(mock)).not.toContain(POST)
    await act(async () => finish({ uploadId: 'u1', kind: 'jpeg', size: 2048, name: 'estudio.jpg' }))
    await screen.findByText('Foto · 2 KB')
    await user.click(screen.getByRole('button', { name: DOCS.save }))
    await screen.findByText('DETALLE')
    expect(bodyOf(mock, POST).uploads).toEqual(['u1'])
  })

  it('locks the fields, the files and the links while saving, and frees them when the save fails', async () => {
    stubWeb(web)
    const mock = api({ status: 503, body: { error: 'photo_storage_unavailable' } })
    const inner = mock.getMockImplementation()!
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    mock.mockImplementation(async (input: string, init?: RequestInit) => {
      if (init?.method === 'POST') await gate
      return inner(input, init)
    })
    renderAt(PATH, <DocumentEditorPage />, ROUTE)
    const user = userEvent.setup()
    await fillBasics(user)
    await attachLink()
    await user.type(screen.getByLabelText('Liga 1'), 'https://lab.example.com/r')
    await user.click(screen.getByRole('button', { name: DOCS.save }))
    expect(await screen.findByRole('button', { name: DOCS.saving })).toBeDisabled()
    expect(screen.getByLabelText(/^Título/)).toBeDisabled()
    expect(screen.getByLabelText('Liga 1')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Agregar liga' })).toBeDisabled()
    expect(screen.getByRole('radio', { name: TYPE_NAMES.lab_test })).toBeDisabled()
    expect(screen.getByTestId('photo-input')).toBeDisabled()
    await act(async () => release())
    expect(await screen.findByText(DOCS.saveFailed)).toBeInTheDocument()
    expect(screen.getByLabelText(/^Título/)).toBeEnabled()
    expect(screen.getByLabelText('Liga 1')).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Agregar liga' })).toBeEnabled()
  })

  it('opens the plan notice on a 422 and keeps what was captured', async () => {
    stubWeb(web)
    api({
      status: 422,
      body: { error: 'freemium_consultation_limit_exceeded', reason: 'documents' },
    })
    renderAt(PATH, <DocumentEditorPage />, ROUTE)
    const user = userEvent.setup()
    await fillBasics(user)
    await attachLink()
    await user.type(screen.getByLabelText('Liga 1'), 'https://lab.example.com/r')
    await user.click(screen.getByRole('button', { name: DOCS.save }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(screen.getByLabelText('Liga 1')).toHaveValue('https://lab.example.com/r')
    await user.click(screen.getByRole('button', { name: /Ahora no/ }))
    expect(screen.getByLabelText(/^Título/)).toHaveValue('  Hemograma ')
  })

  it('puts the server field errors under their fields and a failure in a neutral sentence', async () => {
    stubWeb(web)
    api({
      status: 400,
      body: {
        error: 'validation_error',
        details: [{ field: 'studyDate', message: 'before_birth' }],
      },
    })
    renderAt(PATH, <DocumentEditorPage />, ROUTE)
    const user = userEvent.setup()
    await fillBasics(user)
    await attachLink()
    await user.type(screen.getByLabelText('Liga 1'), 'https://lab.example.com/r')
    await user.click(screen.getByRole('button', { name: DOCS.save }))
    expect(await screen.findByText(DOCS.dateBeforeBirth('Mateo', '2021-03-14'))).toBeInTheDocument()
  })

  it('says it could not save on a storage failure and keeps the form', async () => {
    stubWeb(web)
    api({ status: 503, body: { error: 'photo_storage_unavailable' } })
    renderAt(PATH, <DocumentEditorPage />, ROUTE)
    const user = userEvent.setup()
    await fillBasics(user)
    await attachLink()
    await user.type(screen.getByLabelText('Liga 1'), 'https://lab.example.com/r')
    await user.click(screen.getByRole('button', { name: DOCS.save }))
    expect(await screen.findByText(DOCS.saveFailed)).toBeInTheDocument()
    expect(screen.getByLabelText(/^Título/)).toHaveValue('  Hemograma ')
  })

  it('asks before leaving with something captured and leaves freely with nothing', async () => {
    stubWeb(web)
    api()
    renderAt(PATH, <DocumentEditorPage />, ROUTE)
    const user = userEvent.setup()
    await screen.findByLabelText(/^Título/)
    await user.type(screen.getByLabelText(/^Título/), 'x')
    await user.click(screen.getByRole('link', { name: /^← / }))
    expect(await screen.findByText(DOCS.leaveTitle)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Descartar' }))
    expect(await screen.findByText('LISTA')).toBeInTheDocument()
  })

  it('leaves without asking when nothing was captured', async () => {
    stubWeb(web)
    api()
    renderAt(PATH, <DocumentEditorPage />, ROUTE)
    await screen.findByLabelText(/^Título/)
    await userEvent.click(screen.getByRole('link', { name: /^← / }))
    await waitFor(() => expect(screen.getByText('LISTA')).toBeInTheDocument())
  })
})

describe('DocumentEditorPage web footer', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('Cancelar goes back to the list', async () => {
    stubWeb(true)
    api()
    renderAt(PATH, <DocumentEditorPage />, ROUTE)
    await userEvent.click(await screen.findByRole('button', { name: DOCS.cancel }))
    expect(await screen.findByText('LISTA')).toBeInTheDocument()
  })
})
