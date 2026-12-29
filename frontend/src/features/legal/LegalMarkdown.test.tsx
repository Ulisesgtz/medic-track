import { readFileSync } from 'node:fs'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { LegalMarkdown } from './LegalMarkdown'

function renderText(markdown: string, props: Partial<Parameters<typeof LegalMarkdown>[0]> = {}) {
  return render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<LegalMarkdown markdown={markdown} {...props} />} />
        <Route path="/aviso-de-privacidad" element={<p>AVISO</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

/** The documents as the server sends them: from the first section on. */
function real(name: string) {
  const file = readFileSync(`../legal/${name}.md`, 'utf8')
  return file.slice(file.indexOf('## '))
}

describe('LegalMarkdown', () => {
  it('draws headings, nested lists and bold text', () => {
    const { container } = renderText('## Uno\n\n### Dos\n\n1. primero\n   - **hijo** y *énfasis*\n2. segundo\n\n> cita\n\n---\n\n`código`  \nfin ~~no~~')

    expect(screen.getByRole('heading', { level: 2, name: 'Uno' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Dos' })).toBeInTheDocument()
    expect(container.querySelector('ol ul li strong')).toHaveTextContent('hijo')
    expect(container.querySelector('em')).toHaveTextContent('énfasis')
    expect(container.querySelector('blockquote')).toHaveTextContent('cita')
    expect(container.querySelector('hr')).toBeInTheDocument()
    expect(container.querySelector('code')).toHaveTextContent('código')
    expect(container.querySelector('br')).toBeInTheDocument()
    expect(container.querySelector('del')).toHaveTextContent('no')
  })

  it('can lower the headings one level, under a dialog title', () => {
    renderText('## Uno', { headingOffset: 1 })
    expect(screen.getByRole('heading', { level: 3, name: 'Uno' })).toBeInTheDocument()
  })

  it('draws a table as a list, as the site does', () => {
    const { container } = renderText('| Encargado | Servicio |\n|---|---|\n| Clerk | **Autenticación** |')

    expect(container.querySelector('table')).not.toBeInTheDocument()
    expect(screen.getByRole('listitem').textContent).toBe('Clerk — Autenticación')
  })

  it('keeps the number a list starts at', () => {
    const { container } = renderText('3. tercero\n4. cuarto')
    expect(container.querySelector('ol')).toHaveAttribute('start', '3')
  })

  it('paints raw HTML as text and never inserts it', () => {
    const { container } = renderText('<img src=x onerror="alert(1)">\n\nantes <b>negrita</b> <script>x()</script>\n\n![logo](https://x.test/a.png)')

    expect(container.querySelector('img, script, b')).not.toBeInTheDocument()
    expect(container).toHaveTextContent('<img src=x onerror="alert(1)">')
    expect(container).toHaveTextContent('<b>negrita</b>')
    expect(container).toHaveTextContent('logo')
  })

  it('sends internal links through the router, external ones to another tab and mail to the mail app', async () => {
    const user = userEvent.setup()
    renderText('[aviso](/aviso-de-privacidad) [fuera](https://example.com) privacidad@pedi-track.com')

    expect(screen.getByRole('link', { name: 'fuera' })).toHaveAttribute('target', '_blank')
    expect(screen.getByRole('link', { name: 'fuera' })).toHaveAttribute('rel', 'noreferrer')
    expect(screen.getByRole('link', { name: 'privacidad@pedi-track.com' })).toHaveAttribute('href', 'mailto:privacidad@pedi-track.com')
    await user.click(screen.getByRole('link', { name: 'aviso' }))
    expect(screen.getByText('AVISO')).toBeInTheDocument()
  })

  it('does not make a link of other schemes or look-alike addresses', () => {
    const { container } = renderText('[a](javascript:alert(1)) [b](data:text/html,x) [c](//evil.test) [d](/\\evil.test) [e](#seccion) [f](otro.md)')

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    for (const word of ['a', 'b', 'c', 'd', 'e', 'f']) expect(container).toHaveTextContent(word)
  })

  it('inside a window, a link to the other document swaps it and any other internal link opens apart', async () => {
    const user = userEvent.setup()
    const onOpenDocument = vi.fn()
    renderText('[aviso](/aviso-de-privacidad) [ayuda](/ayuda)', { onOpenDocument })

    await user.click(screen.getByRole('link', { name: 'aviso' }))
    expect(onOpenDocument).toHaveBeenCalledWith('privacy')
    expect(screen.queryByText('AVISO')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'ayuda' })).toHaveAttribute('target', '_blank')
  })

  it.each(['terminos-y-condiciones', 'aviso-de-privacidad'])('draws the real %s', (name) => {
    const { container } = renderText(real(name))

    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThan(4)
    expect(within(container).getAllByRole('listitem').length).toBeGreaterThan(4)
    expect(container.textContent).not.toContain('**')
    expect(container.textContent).not.toContain('](')
  })
})
