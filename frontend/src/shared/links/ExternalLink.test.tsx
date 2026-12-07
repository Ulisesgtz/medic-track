import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ExternalLink } from './ExternalLink'

describe('ExternalLink', () => {
  it('opens a safe link in another tab without handing over the window or the origin', () => {
    render(<ExternalLink href="https://visor.hospital.example/estudio">Abrir liga ↗</ExternalLink>)
    const a = screen.getByRole('link', { name: 'Abrir liga ↗' })
    expect(a).toHaveAttribute('href', 'https://visor.hospital.example/estudio')
    expect(a).toHaveAttribute('target', '_blank')
    expect(a).toHaveAttribute('rel', 'noopener noreferrer')
    expect(a).toHaveAttribute('referrerpolicy', 'no-referrer')
  })

  it('passes the class to the link', () => {
    render(<ExternalLink href="https://x.example" className="mi-clase">Ir</ExternalLink>)
    expect(screen.getByRole('link')).toHaveClass('mi-clase')
  })

  it.each(['javascript:alert(1)', 'http://x.example', 'https://a:b@x.example', 'data:text/html,x', ' https://x.example'])(
    'draws %s as plain text, never as a link',
    (href) => {
      const { container } = render(<ExternalLink href={href} className="c">el texto</ExternalLink>)
      expect(screen.queryByRole('link')).not.toBeInTheDocument()
      expect(container.querySelector('a')).toBeNull()
      expect(screen.getByText('el texto')).toHaveClass('c')
    },
  )
})
