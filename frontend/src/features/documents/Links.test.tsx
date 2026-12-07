import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LinkFields } from './LinkFields'
import { LinkRow } from './LinkRow'
import { DOCS } from './documentText'
import type { LinkValue } from './documentForm'

function Harness({ initial = [] as LinkValue[], errors }: { initial?: LinkValue[]; errors?: Record<number, string> }) {
  const [links, setLinks] = useState(initial)
  return <LinkFields links={links} onChange={setLinks} errors={errors} />
}

describe('LinkFields', () => {
  it('counts the links, shows the notice and adds and removes', async () => {
    render(<Harness />)
    expect(screen.getByText('Ligas 0 de 5')).toBeInTheDocument()
    expect(screen.getByText(DOCS.linkNotice)).toBeInTheDocument()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Agregar liga' }))
    expect(screen.getByText('Ligas 1 de 5')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Quitar la liga 1' }))
    expect(screen.getByText('Ligas 0 de 5')).toBeInTheDocument()
  })

  it('shows the real domain under a valid link and nothing under an empty one', async () => {
    render(<Harness initial={[{ url: '', name: '' }]} />)
    expect(screen.queryByText(/Se abre en/)).toBeNull()
    await userEvent.type(screen.getByLabelText('Liga 1'), 'https://Lab.Example.com/r?id=1')
    expect(screen.getByText('Se abre en: lab.example.com')).toBeInTheDocument()
  })

  it('names the link and turns Agregar off at five', async () => {
    const five = Array.from({ length: 5 }, (_, i) => ({ url: `https://a${i}.example`, name: '' }))
    render(<Harness initial={five} />)
    expect(screen.getByRole('button', { name: 'Agregar liga' })).toBeDisabled()
    await userEvent.type(screen.getByLabelText('Nombre de la liga 1 (opcional)'), 'Resultados')
    expect(screen.getByLabelText('Nombre de la liga 1 (opcional)')).toHaveValue('Resultados')
  })

  it('shows the error in red under the invalid link and hides the domain', () => {
    render(<Harness initial={[{ url: 'http://x.example', name: '' }]} errors={{ 0: DOCS.linkInvalid }} />)
    expect(screen.getByRole('alert')).toHaveTextContent(DOCS.linkInvalid)
    expect(screen.getByLabelText('Liga 1')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Liga 1').className).toContain('border-error')
    expect(screen.queryByText(/Se abre en/)).toBeNull()
  })
})

describe('LinkRow', () => {
  const link = { id: 'l1', url: 'https://lab.example.com/r', host: 'lab.example.com', name: 'Resultados' }

  it('opens in a new tab without the window nor the origin', () => {
    render(<ul><LinkRow link={link} /></ul>)
    const a = screen.getByRole('link', { name: DOCS.openLink })
    expect(a).toHaveAttribute('href', link.url)
    expect(a).toHaveAttribute('target', '_blank')
    expect(a).toHaveAttribute('rel', 'noopener noreferrer')
    expect(a).toHaveAttribute('referrerpolicy', 'no-referrer')
    expect(screen.getByText('Resultados')).toBeInTheDocument()
    expect(screen.getByText('Se abre en: lab.example.com')).toBeInTheDocument()
  })

  it('uses the domain as the title when there is no name', () => {
    render(<ul><LinkRow link={{ ...link, name: null }} /></ul>)
    expect(screen.getAllByText(/lab\.example\.com/)[0]).toBeInTheDocument()
  })

  it('draws no anchor for an address that does not pass the check or is empty', () => {
    const { rerender } = render(<ul><LinkRow link={{ ...link, url: 'javascript:alert(1)' }} /></ul>)
    expect(screen.queryByRole('link')).toBeNull()
    rerender(<ul><LinkRow link={{ ...link, url: '' }} /></ul>)
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText('Resultados')).toBeInTheDocument()
  })
})
