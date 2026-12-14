import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Logo } from './Logo'

describe('Logo', () => {
  it('renders the mark with an accessible name', () => {
    render(<Logo />)
    expect(screen.getByRole('img', { name: 'PediTrack' })).toBeInTheDocument()
  })

  it('uses a distinct clip id per instance, even for the same variant', () => {
    const { container } = render(
      <>
        <Logo variant="dark" />
        <Logo variant="dark" />
        <Logo variant="light" />
      </>,
    )
    const ids = Array.from(container.querySelectorAll('clipPath')).map((node) => node.id)
    expect(new Set(ids).size).toBe(3)
    for (const id of ids) expect(id).not.toMatch(/:/)
  })

  it('honors the requested size', () => {
    const { container } = render(<Logo size={48} />)
    expect(container.querySelector('svg')).toHaveAttribute('width', '48')
  })

  it('paints its tile and capsule with token classes, never a hex literal (spec 107)', () => {
    const { container } = render(<Logo variant="light" />)
    expect(container.innerHTML).not.toMatch(/#[0-9a-fA-F]{3,8}/)
    const fills = Array.from(container.querySelectorAll('rect')).map((rect) => rect.getAttribute('class'))
    expect(fills).toEqual([null, 'fill-action', 'fill-white', 'fill-confirmed', 'fill-action'])
  })

  it('the dark variant uses the bright tile', () => {
    const { container } = render(<Logo variant="dark" />)
    const tiles = Array.from(container.querySelectorAll('rect.fill-bright'))
    expect(tiles).toHaveLength(2)
    expect(container.querySelector('rect.fill-action')).toBeNull()
  })
})
