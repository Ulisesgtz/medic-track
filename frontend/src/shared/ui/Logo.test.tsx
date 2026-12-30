import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Logo } from './Logo'
import { LOGO } from './logoShape'

const classes = (container: HTMLElement, selector: string) =>
  Array.from(container.querySelectorAll(selector)).map((node) => node.getAttribute('class'))

describe('Logo', () => {
  it('renders the mark with an accessible name', () => {
    render(<Logo />)
    expect(screen.getByRole('img', { name: 'PediTrack' })).toBeInTheDocument()
  })

  it('draws the capsule with a face, with no ids that two logos on a screen could share', () => {
    const { container } = render(<Logo />)
    expect(Array.from(container.querySelectorAll('path')).map((path) => path.getAttribute('d'))).toEqual([
      LOGO.top,
      LOGO.bottom,
      LOGO.smile.d,
    ])
    expect(container.querySelectorAll('circle')).toHaveLength(2)
    expect(container.querySelector('[id]')).toBeNull()
  })

  it('honors the requested size', () => {
    const { container } = render(<Logo size={48} />)
    expect(container.querySelector('svg')).toHaveAttribute('width', '48')
    expect(container.querySelector('svg')).toHaveAttribute('height', '48')
  })

  it('passes the class of the caller to the drawing', () => {
    const { container } = render(<Logo className="print:hidden" />)
    expect(container.querySelector('svg')).toHaveClass('print:hidden')
  })

  it('paints with token classes, never a hex literal (spec 107)', () => {
    const { container } = render(<Logo variant="light" />)
    expect(container.innerHTML).not.toMatch(/#[0-9a-fA-F]{3,8}/)
    // On a light surface the tile and the lower half follow the theme.
    expect(classes(container, 'rect')).toEqual(['fill-brand-tile'])
    expect(classes(container, 'path')).toEqual(['fill-white', 'fill-brand-half', 'fill-none stroke-on-bright [stroke-linecap:round]'])
    expect(classes(container, 'circle')).toEqual(['fill-on-bright', 'fill-on-bright'])
  })

  it('the dark variant (surfaces dark in both themes) uses the bright tile and the confirmed half', () => {
    const { container } = render(<Logo variant="dark" />)
    expect(classes(container, 'rect')).toEqual(['fill-bright'])
    expect(classes(container, 'path').slice(0, 2)).toEqual(['fill-white', 'fill-confirmed'])
  })
})
