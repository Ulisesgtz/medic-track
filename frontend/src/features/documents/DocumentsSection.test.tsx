import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DocumentsSection } from './DocumentsSection'
import { DOCS } from './documentText'
import { list, owner, renderAt, stubApi, summary } from './documents.test-utils'

const GET = 'GET /children/child-1/documents'
const show = () => renderAt('/x', <DocumentsSection childId="child-1" variant="phone" />, '/x')

describe.each(['phone', 'desktop'] as const)('DocumentsSection (%s)', (variant) => {
  afterEach(() => vi.unstubAllGlobals())
  const render = () =>
    renderAt('/x', <DocumentsSection childId="child-1" variant={variant} />, '/x')

  it('lists the three most recent, with «Ver todos» and «Agregar documento» as links', async () => {
    const docs = ['a', 'b', 'c', 'd'].map((id) => summary({ id, title: `Estudio ${id}` }))
    stubApi({ [GET]: { body: list(docs) } })
    render()
    expect(await screen.findByText('Estudio a')).toBeInTheDocument()
    expect(screen.queryByText('Estudio d')).toBeNull()
    expect(screen.getByRole('link', { name: /Estudio b/ })).toHaveAttribute(
      'href',
      '/children/child-1/documentos/b',
    )
    expect(screen.getByRole('link', { name: DOCS.seeAll(4) })).toHaveAttribute(
      'href',
      '/children/child-1/documentos',
    )
    expect(screen.getByRole('link', { name: DOCS.add })).toHaveAttribute(
      'href',
      '/children/child-1/documentos/nuevo',
    )
  })

  it('says there are none and still offers to add', async () => {
    stubApi({ [GET]: { body: list([]) } })
    render()
    expect(await screen.findByText(DOCS.emptyTitle)).toBeInTheDocument()
    expect(screen.queryByText(/Ver todos/)).toBeNull()
    expect(screen.getByRole('link', { name: DOCS.add })).toBeInTheDocument()
  })

  it('on a plan that cannot add, the button opens the plan notice', async () => {
    stubApi({ [GET]: { body: list([summary()], { planAllowsAdd: false }) } })
    render()
    await userEvent.click(await screen.findByRole('button', { name: new RegExp(DOCS.add) }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Ahora no/ }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a person who only sees has no add and still sees the list', async () => {
    stubApi({ [GET]: { body: list([summary()], { canWrite: false }) } })
    render()
    await screen.findByText('Hemograma completo')
    expect(screen.queryByText(DOCS.add)).toBeNull()
  })

  it('keeps the section (and the anchor of its pill) with a neutral sentence when the list cannot be read', async () => {
    stubApi({ [GET]: { status: 500, body: {} } })
    const { container } = render()
    expect(await screen.findByText(DOCS.sectionFailed)).toBeInTheDocument()
    expect(container.querySelector('section#documentos')).not.toBeNull()
    expect(screen.queryByText(DOCS.add)).toBeNull()
  })
})

describe('DocumentsSection anchor', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('is the target of the «Documentos» pill', async () => {
    stubApi({ [GET]: { body: list([]) } })
    show()
    expect((await screen.findByRole('region', { name: DOCS.title })).id).toBe('documentos')
  })
})

describe('DocumentsSection of a person', () => {
  afterEach(() => vi.unstubAllGlobals())
  const OWN = 'GET /accounts/a1/documents'
  const SHARED = 'GET /accounts/p9/documents'

  it('the own one links to /yo, carries the privacy note and offers to add', async () => {
    stubApi({
      'GET /accounts/me': { body: owner },
      [OWN]: { body: list([summary({ id: 'x', title: 'Mi estudio' })]) },
    })
    renderAt(
      '/x',
      <DocumentsSection
        subject={{ kind: 'person', accountId: 'a1' }}
        note={DOCS.mine}
        variant="phone"
      />,
      '/x',
    )
    expect(await screen.findByRole('link', { name: /Mi estudio/ })).toHaveAttribute(
      'href',
      '/yo/documentos/x',
    )
    expect(screen.getByText(DOCS.mine)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: DOCS.add })).toHaveAttribute(
      'href',
      '/yo/documentos/nuevo',
    )
  })

  it('somebody sharing links to /personas and offers no add when the server says they cannot write', async () => {
    stubApi({
      'GET /accounts/me': { body: owner },
      [SHARED]: {
        body: list([summary({ id: 'y', title: 'Estudio de Laura' })], { canWrite: false }),
      },
    })
    renderAt(
      '/x',
      <DocumentsSection subject={{ kind: 'person', accountId: 'p9' }} variant="desktop" />,
      '/x',
    )
    expect(await screen.findByRole('link', { name: /Estudio de Laura/ })).toHaveAttribute(
      'href',
      '/personas/p9/documentos/y',
    )
    expect(screen.queryByRole('link', { name: DOCS.add })).toBeNull()
    expect(screen.queryByText(DOCS.mine)).toBeNull()
  })
})
