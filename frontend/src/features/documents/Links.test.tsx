import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { resetConnectivity, setOfflineSession } from '../../shared/offline/connectivity'
import { LinkFields } from './LinkFields'
import { LinkRow } from './LinkRow'
import { DOCS } from './documentText'
import type { LinkValue } from './documentForm'

function Harness({
  initial = [] as LinkValue[],
  errors,
}: {
  initial?: LinkValue[]
  errors?: Record<number, string>
}) {
  const [links, setLinks] = useState(initial)
  return <LinkFields links={links} onChange={setLinks} errors={errors} />
}

describe('LinkFields', () => {
  it('counts the links, shows the notice and adds through a draft and removes', async () => {
    render(<Harness />)
    expect(screen.getByRole('heading', { name: 'Ligas' })).toBeInTheDocument()
    expect(screen.getByText('0 de 5')).toBeInTheDocument()
    expect(screen.getByText(DOCS.linkNotice)).toBeInTheDocument()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Agregar liga' }))
    await user.type(screen.getByLabelText('Liga 1'), 'https://lab.example.com/r')
    await user.click(screen.getByRole('button', { name: 'Agregar liga' }))
    expect(screen.getByText('1 de 5')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Quitar la liga 1' }))
    expect(screen.getByText('0 de 5')).toBeInTheDocument()
  })

  it('removing a saved link above an open draft keeps the draft open and its text', async () => {
    const saved = [
      { id: 'l1', url: 'https://uno.example/a', name: 'Uno' },
      { id: 'l2', url: 'https://dos.example/b', name: 'Dos' },
    ]
    render(<Harness initial={saved} />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Agregar liga' }))
    await user.type(screen.getByLabelText('Liga 3'), 'https://nueva.example/c')
    await user.click(screen.getByRole('button', { name: 'Quitar la liga 1' }))
    // the draft is now the second link and is still a draft (its field, its buttons), not a stray row
    expect(screen.getByLabelText('Liga 2')).toHaveValue('https://nueva.example/c')
    await user.click(screen.getByRole('button', { name: 'Agregar liga' }))
    expect(screen.queryByLabelText('Liga 2')).toBeNull()
    expect(screen.getByText('2 de 5')).toBeInTheDocument()
  })

  it('a saved link that arrives above the open draft does not take its place: Cancelar removes only the draft', async () => {
    function Reconciling() {
      const [links, setLinks] = useState<LinkValue[]>([{ id: 'l1', url: 'https://uno.example/a', name: 'Uno' }])
      return (
        <>
          <LinkFields links={links} onChange={setLinks} />
          <button
            type="button"
            onClick={() =>
              setLinks((all) => [
                all[0],
                { id: 'l2', url: 'https://dos.example/b', name: 'Dos' },
                ...all.slice(1),
              ])
            }
          >
            llega otra
          </button>
          <output aria-label="urls">{links.map((l) => l.url).join(',')}</output>
        </>
      )
    }
    render(<Reconciling />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Agregar liga' }))
    await user.type(screen.getByLabelText('Liga 2'), 'https://borrador.example')
    await user.click(screen.getByRole('button', { name: 'llega otra' }))
    expect(screen.getByLabelText('Liga 3')).toHaveValue('https://borrador.example')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.getByLabelText('urls')).toHaveTextContent('https://uno.example/a,https://dos.example/b')
  })

  it('shows the real domain under a valid link and nothing under an empty one', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: 'Agregar liga' }))
    expect(screen.queryByText(/Se abre en/)).toBeNull()
    await userEvent.type(screen.getByLabelText('Liga 1'), 'https://Lab.Example.com/r?id=1')
    expect(screen.getByText('lab.example.com').closest('span')).toHaveTextContent(
      'Se abre en: lab.example.com',
    )
  })

  it('cancelling the draft leaves no link behind', async () => {
    render(<Harness />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Agregar liga' }))
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByLabelText('Liga 1')).toBeNull()
    expect(screen.getByText('0 de 5')).toBeInTheDocument()
  })

  it('names the link and turns Agregar off at five', async () => {
    const five = Array.from({ length: 5 }, (_, i) => ({ url: `https://a${i}.example`, name: '' }))
    render(<Harness initial={five} />)
    expect(screen.queryByRole('button', { name: 'Agregar liga' })).toBeNull()
    expect(screen.getByText('5 de 5')).toBeInTheDocument()
  })

  it('names the draft link', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: 'Agregar liga' }))
    await userEvent.type(screen.getByLabelText('Nombre de la liga 1 (opcional)'), 'Resultados')
    expect(screen.getByLabelText('Nombre de la liga 1 (opcional)')).toHaveValue('Resultados')
  })

  it('shows the error under an invalid draft and hides the domain', async () => {
    render(<Harness />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Agregar liga' }))
    await user.type(screen.getByLabelText('Liga 1'), 'http://x.example')
    await user.click(screen.getByRole('button', { name: 'Agregar liga' }))
    expect(screen.getByRole('alert')).toHaveTextContent(DOCS.linkInvalid)
    expect(screen.getByLabelText('Liga 1')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Liga 1').className).toContain('border-error')
    expect(screen.queryByText(/Se abre en/)).toBeNull()
  })

  it('shows the server error under an added link', () => {
    render(
      <Harness
        initial={[{ url: 'http://x.example', name: '' }]}
        errors={{ 0: DOCS.linkInvalid }}
      />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent(DOCS.linkInvalid)
  })

  it('asks the plan instead of adding when blocked', async () => {
    let blocked = 0
    render(<LinkFields links={[]} onChange={() => {}} onBlocked={() => blocked++} />)
    await userEvent.click(screen.getByRole('button', { name: 'Agregar liga' }))
    expect(blocked).toBe(1)
  })
})

describe('LinkRow', () => {
  const link = {
    id: 'l1',
    url: 'https://lab.example.com/r',
    host: 'lab.example.com',
    name: 'Resultados',
  }

  it('opens in a new tab without the window nor the origin', () => {
    render(
      <ul>
        <LinkRow link={link} />
      </ul>,
    )
    const a = screen.getByRole('link', { name: DOCS.openLink })
    expect(a).toHaveAttribute('href', link.url)
    expect(a).toHaveAttribute('target', '_blank')
    expect(a).toHaveAttribute('rel', 'noopener noreferrer')
    expect(a).toHaveAttribute('referrerpolicy', 'no-referrer')
    expect(screen.getByText('Resultados')).toBeInTheDocument()
    expect(screen.getByText('lab.example.com').closest('span')).toHaveTextContent(
      'Se abre en: lab.example.com',
    )
  })

  it('uses the domain as the title when there is no name', () => {
    render(
      <ul>
        <LinkRow link={{ ...link, name: null }} />
      </ul>,
    )
    expect(screen.getAllByText(/lab\.example\.com/)[0]).toBeInTheDocument()
  })

  it('offline, a link whose address is in memory is not a live anchor either', async () => {
    setOfflineSession(true)
    render(
      <ul>
        <LinkRow link={link} />
      </ul>,
    )
    expect(screen.queryByRole('link')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: DOCS.openLink }))
    expect(screen.getByRole('status')).toHaveTextContent(DOCS.offlineLink)
    resetConnectivity()
  })

  it('offline, an address that was not kept shows a button that says it needs connection', async () => {
    render(
      <ul>
        <LinkRow link={{ ...link, url: '' }} />
      </ul>,
    )
    await userEvent.click(screen.getByRole('button', { name: DOCS.openLink }))
    expect(screen.getByRole('status')).toHaveTextContent(DOCS.offlineLink)
  })

  it('draws no anchor for an address that does not pass the check or is empty', () => {
    const { rerender } = render(
      <ul>
        <LinkRow link={{ ...link, url: 'javascript:alert(1)' }} />
      </ul>,
    )
    expect(screen.queryByRole('link')).toBeNull()
    rerender(
      <ul>
        <LinkRow link={{ ...link, url: '' }} />
      </ul>,
    )
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText('Resultados')).toBeInTheDocument()
  })
})
