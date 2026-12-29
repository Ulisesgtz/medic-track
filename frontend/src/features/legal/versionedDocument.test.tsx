import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AcceptanceFields } from './AcceptanceFields'
import { LegalDocumentDialog } from './LegalDocumentDialog'
import { legalCurrent, legalDocument } from './legal.test-utils'
import { useAcceptance } from './useAcceptance'

// specs/111, FR-012 and D2: what is read from the boxes is the version that will be accepted.

const OLD = '2026-12-28'
const NEW = '2027-01-01'

const answer = (body: unknown, ok = true) => ({ ok, json: async () => body }) as Response
const versioned = (version: string) => ({ ...legalDocument('terms', `## Texto ${version}`), version })

/** A phone that kept the text of `version` from an earlier visit. */
function clientWithCopy(version: string) {
  const client = new QueryClient()
  client.setQueryData(['legal', 'document', 'terms'], versioned(version), { updatedAt: 1 })
  return client
}

function renderDialog(client: QueryClient, expected?: string) {
  const versions = expected ? { terms: expected, privacy: expected } : undefined
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <LegalDocumentDialog initial="terms" opener={{ current: null }} onClose={() => {}} expected={versions} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const text = (version: string) => screen.queryByRole('heading', { name: `Texto ${version}` })

describe('a document opened from the acceptance boxes', () => {
  beforeEach(() => vi.stubGlobal('fetch', vi.fn()))
  afterEach(() => vi.unstubAllGlobals())

  it('does not show an older copy: it loads until the expected version arrives', async () => {
    let arrive: (res: Response) => void = () => {}
    vi.mocked(fetch).mockReturnValue(new Promise<Response>((resolve) => (arrive = resolve)))
    renderDialog(clientWithCopy(OLD), NEW)

    expect(screen.getByRole('status', { name: 'Cargando el documento' })).toBeInTheDocument()
    expect(text(OLD)).not.toBeInTheDocument()
    expect(screen.queryByText(/Versión del/)).not.toBeInTheDocument()

    arrive(answer(versioned(NEW)))
    expect(await screen.findByRole('heading', { name: `Texto ${NEW}` })).toBeInTheDocument()
  })

  it('says it could not load, with «Reintentar», when the request for it fails', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(answer({}, false)).mockResolvedValueOnce(answer(versioned(NEW)))
    renderDialog(clientWithCopy(OLD), NEW)

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar el documento.')
    expect(text(OLD)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('heading', { name: `Texto ${NEW}` })).toBeInTheDocument()
  })

  it('asks for the current versions again, once, when a fresh document is of another one', async () => {
    vi.mocked(fetch).mockResolvedValue(answer(versioned(NEW)))
    const client = clientWithCopy(OLD)
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    renderDialog(client, OLD)

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(invalidate.mock.calls).toEqual([[{ queryKey: ['legal', 'current'] }]])
  })

  it('outside the boxes, the kept copy serves even if the request fails', async () => {
    vi.mocked(fetch).mockResolvedValue(answer({}, false))
    renderDialog(clientWithCopy(OLD))

    await vi.waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(text(OLD)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('unticks the boxes and warns when the document read is newer than what was ticked', async () => {
    let current = OLD
    vi.mocked(fetch).mockImplementation(async (input) => {
      if (String(input).endsWith('/legal/current')) return answer(legalCurrent(current))
      current = NEW
      return answer(versioned(NEW))
    })
    function Form() {
      return <AcceptanceFields acceptance={useAcceptance()} />
    }
    const user = userEvent.setup()
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <Form />
        </MemoryRouter>
      </QueryClientProvider>,
    )
    const boxes = await screen.findAllByRole('checkbox')
    for (const box of boxes) await user.click(box)

    await user.click(screen.getByRole('link', { name: 'Términos y condiciones' }))

    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByRole('heading', { name: `Texto ${NEW}` })).toBeInTheDocument()
    expect(screen.getByText(/Los documentos cambiaron/)).toBeInTheDocument()
    expect(screen.getAllByRole('checkbox').map((box) => (box as HTMLInputElement).checked)).toEqual([false, false, false])
  })
})

describe('when the current versions are not asked again', () => {
  beforeEach(() => vi.stubGlobal('fetch', vi.fn()))
  afterEach(() => {
    vi.unstubAllGlobals()
    onlineManager.setOnline(true)
  })

  function open(client: QueryClient, expected?: string) {
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    renderDialog(client, expected)
    return invalidate
  }

  it('a document opened on its own, whatever version it brings', async () => {
    vi.mocked(fetch).mockResolvedValue(answer(versioned(NEW)))
    const invalidate = open(new QueryClient())
    expect(await screen.findByRole('heading', { name: `Texto ${NEW}` })).toBeInTheDocument()
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('the read of the expected version failed: there is nothing fresh to compare', async () => {
    vi.mocked(fetch).mockResolvedValue(answer({}, false))
    const invalidate = open(clientWithCopy(OLD), NEW)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('the read is waiting for a connection, with an older copy here', async () => {
    onlineManager.setOnline(false)
    const invalidate = open(clientWithCopy(OLD), NEW)
    await act(async () => {})
    expect(invalidate).not.toHaveBeenCalled()
  })
})
