import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import './LegalDocumentDialog' // already loaded, so the lazy one answers at once even on a busy machine
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AcceptanceFields } from './AcceptanceFields'
import { useAcceptance } from './useAcceptance'
import { legalAnswer, legalCurrent, sentAcceptance } from './legal.test-utils'
import type { LegalAcceptance } from './api'

function Form({ error = { kind: 'legal_version_outdated' } }: { error?: unknown }) {
  const acceptance = useAcceptance()
  const [sent, setSent] = useState<LegalAcceptance | null>()
  const [handled, setHandled] = useState<boolean>()
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        setSent(acceptance.check())
      }}
    >
      <AcceptanceFields acceptance={acceptance} />
      <button type="submit">Enviar</button>
      <button type="button" onClick={() => setHandled(acceptance.rejected(error))}>
        rechazar
      </button>
      <output>{sent === undefined ? '' : JSON.stringify(sent)}</output>
      <p>handled: {String(handled)}</p>
    </form>
  )
}

function renderForm(error?: unknown) {
  const client = new QueryClient()
  const view = render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Form error={error} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { client, ...view }
}

const boxes = () => screen.getAllByRole('checkbox') as HTMLInputElement[]
const sent = () => screen.getByRole('status', { name: '' }).textContent
const loaded = () => screen.findAllByRole('checkbox')

describe('AcceptanceFields', () => {
  let current = legalCurrent()
  beforeEach(() => {
    current = legalCurrent()
    vi.stubGlobal('fetch', vi.fn(async (input) => legalAnswer(input, current)))
  })
  afterEach(() => {
    onlineManager.setOnline(true)
    vi.unstubAllGlobals()
  })

  it('draws three boxes with the server text, none ticked, after a placeholder', async () => {
    renderForm()

    expect(screen.getByRole('status', { name: 'Cargando los documentos' })).toBeInTheDocument()
    await loaded()
    expect(screen.getByRole('group', { name: 'Antes de crear tu cuenta' })).toBeInTheDocument()
    expect(boxes().map((box) => box.checked)).toEqual([false, false, false])
    expect(boxes()[0]).toHaveAccessibleName('Leí y acepto los Términos y condiciones y el Aviso de privacidad.')
    expect(screen.queryByText(/marcar todo/i)).not.toBeInTheDocument()
  })

  it('ticks by the whole row, and not by a link, which opens the document in a window', async () => {
    const user = userEvent.setup()
    renderForm()
    await loaded()

    await user.click(screen.getByText('Declaro que soy mayor de edad.'))
    expect(boxes()[2]).toBeChecked()
    await user.click(screen.getByText('Declaro que soy mayor de edad.'))
    expect(boxes()[2]).not.toBeChecked()

    const link = screen.getByRole('link', { name: 'Términos y condiciones' })
    await user.click(link)
    const dialog = await screen.findByRole('dialog', { name: 'Términos y condiciones' })
    expect(boxes()[0]).not.toBeChecked()
    await user.click(within(dialog).getByRole('button', { name: 'Cerrar' }))
    expect(link).toHaveFocus()
  })

  it('says which box is missing and focuses the first one; with all three it gives the acceptance', async () => {
    const user = userEvent.setup()
    renderForm()
    await loaded()
    await user.click(boxes()[0])
    await user.click(screen.getByRole('button', { name: 'Enviar' }))

    expect(sent()).toBe('null')
    expect(screen.getAllByText('Marca esta casilla para continuar.')).toHaveLength(2)
    expect(boxes()[1]).toHaveFocus()
    expect(boxes()[1]).toHaveAttribute('aria-invalid', 'true')
    expect(boxes()[1]).toHaveAccessibleDescription('Marca esta casilla para continuar.')
    expect(boxes()[0]).not.toHaveAttribute('aria-invalid')

    await user.click(boxes()[1])
    await user.click(boxes()[2])
    await user.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(JSON.parse(sent()!)).toEqual(sentAcceptance())
  })

  it('gives nothing while the texts have not loaded, and lets the person retry', async () => {
    const user = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) } as Response)
    renderForm()

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar los documentos.')
    await user.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(sent()).toBe('null')
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await loaded()).toHaveLength(3)
  })

  it('counts no connection as not loaded', () => {
    onlineManager.setOnline(false)
    renderForm()

    expect(screen.getByRole('alert')).toHaveTextContent('No pudimos cargar los documentos.')
  })

  it('unticks, warns and asks again when the server says the version changed', async () => {
    const user = userEvent.setup()
    renderForm()
    await loaded()
    for (const box of boxes()) await user.click(box)
    current = legalCurrent('2027-01-01')

    await user.click(screen.getByRole('button', { name: 'rechazar' }))

    expect(screen.getByText('handled: true')).toBeInTheDocument()
    expect(screen.getByText(/Los documentos cambiaron/)).toBeInTheDocument()
    await waitFor(() => expect(boxes().map((box) => box.checked)).toEqual([false, false, false]))
    for (const box of boxes()) await user.click(box)
    await user.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(JSON.parse(sent()!)).toEqual(sentAcceptance('2027-01-01'))
    expect(screen.queryByText(/Los documentos cambiaron/)).not.toBeInTheDocument()
  })

  it('unticks and warns when the versions change on their own (a refetch), so nothing unread is accepted', async () => {
    const user = userEvent.setup()
    const { client } = renderForm()
    await loaded()
    for (const box of boxes()) await user.click(box)
    current = legalCurrent('2027-01-01')

    await client.refetchQueries({ queryKey: ['legal'] })

    expect(await screen.findByText(/Los documentos cambiaron/)).toBeInTheDocument()
    expect(boxes().map((box) => box.checked)).toEqual([false, false, false])
  })

  it('leaves any other error to the form', async () => {
    const user = userEvent.setup()
    renderForm({ kind: 'unknown' })
    await loaded()
    await user.click(screen.getByRole('button', { name: 'rechazar' }))

    expect(screen.getByText('handled: false')).toBeInTheDocument()
    expect(screen.queryByText(/Los documentos cambiaron/)).not.toBeInTheDocument()
  })
})

describe('AcceptanceFields, what it says and when', () => {
  const changed = () => screen.queryByText(/Los documentos cambiaron/)
  const missing = () => screen.queryAllByText('Marca esta casilla para continuar.')

  beforeEach(() => vi.stubGlobal('fetch', vi.fn(async (input) => legalAnswer(input))))
  afterEach(() => vi.unstubAllGlobals())

  it('nothing is pointed out at the start; after a change it warns without blaming the boxes, until the next send', async () => {
    const user = userEvent.setup()
    renderForm()
    await loaded()
    expect(changed()).not.toBeInTheDocument()
    expect(missing()).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(missing()).toHaveLength(3)
    await user.click(screen.getByRole('button', { name: 'rechazar' }))
    expect(changed()).toBeInTheDocument()
    expect(missing()).toHaveLength(0)

    for (const box of await loaded()) await user.click(box)
    await user.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(changed()).not.toBeInTheDocument()
  })
})
