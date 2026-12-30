import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { PageContext, SiteContext } from '../site.ts'
import { page, site } from '../test-utils.tsx'
import { PageClose, PageHead } from './PageHead.tsx'

function inPage(children: ReactNode) {
  return render(
    <SiteContext.Provider value={site()}>
      <PageContext.Provider value={page('/funciones')}>{children}</PageContext.Provider>
    </SiteContext.Provider>,
  )
}

describe('PageHead', () => {
  it('lleva el H1 de la tabla de SEO con la letra de títulos, el apoyo, las anclas y las figuras como adorno', () => {
    const { container } = inPage(
      <PageHead lead="Todo por tema." anchors={[{ href: '#consultas', label: 'Consultas' }]} figures={<span>figura</span>} />,
    )
    expect(screen.getByRole('heading', { level: 1, name: page('/funciones').h1 })).toHaveClass('font-display', 'text-ink', 'web:text-[60px]')
    expect(screen.getByText('Todo por tema.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Consultas' })).toHaveAttribute('href', '#consultas')
    expect(screen.getByText('figura').parentElement).toHaveAttribute('aria-hidden', 'true')
    expect(container.firstElementChild).toHaveClass('bg-bright')
  })

  it('sin anclas ni figuras no dibuja sus cajas', () => {
    const { container } = inPage(<PageHead lead="Apoyo." />)
    expect(screen.queryByRole('link')).toBeNull()
    expect(container.querySelector('[aria-hidden]')).toBeNull()
  })

  it('en tinta: título cian, foco cian y anclas en blanco', () => {
    const { container } = inPage(<PageHead tone="ink" lead="Apoyo." anchors={[{ href: '#a', label: 'A' }]} />)
    expect(container.firstElementChild).toHaveClass('bg-ink', 'tone-ink')
    expect(screen.getByRole('heading', { level: 1 })).toHaveClass('text-bright')
    expect(screen.getByRole('link', { name: 'A' })).toHaveClass('border-surface', 'text-surface')
  })
})

describe('PageClose', () => {
  it('cierra en cian con su título y «Crear cuenta gratis» hacia la app', () => {
    const { container } = inPage(<PageClose title="Empieza gratis con 1 hijo" figures={<span>figura</span>} />)
    expect(screen.getByRole('heading', { level: 2, name: 'Empieza gratis con 1 hijo' })).toHaveClass('font-display', 'web:text-[52px]')
    expect(screen.getByRole('link', { name: 'Crear cuenta gratis' })).toHaveAttribute('href', 'https://app.pedi-track.com/signup')
    expect(screen.getByText('figura').parentElement).toHaveAttribute('aria-hidden', 'true')
    expect(container.firstElementChild).toHaveClass('bg-bright')
  })
})
