import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { Bar, SkeletonButton, SkeletonCard, SkeletonRow, SkeletonRows, SkeletonTitle } from './SkeletonShapes'

const shapes = [
  ['Bar', <Bar key="b" className="h-4 w-20" />],
  ['SkeletonTitle', <SkeletonTitle key="t" />],
  ['SkeletonRow', <SkeletonRow key="r" variant="phone" />],
  ['SkeletonRows', <SkeletonRows key="rs" variant="desktop" count={3} />],
  ['SkeletonCard', <SkeletonCard key="c" height={240} />],
  ['SkeletonButton', <SkeletonButton key="bt" className="h-14 w-full" />],
] as const

describe('SkeletonShapes', () => {
  it.each(shapes)('%s: hidden from screen readers, no text, no animation, only the skeleton colors', (_name, shape) => {
    const { container } = render(shape)
    const root = container.firstElementChild as HTMLElement
    expect(root).toHaveAttribute('aria-hidden', 'true')
    expect(container.textContent).toBe('')
    expect(container.innerHTML).not.toContain('animate-')
    expect(container.querySelector('.bg-skel')).not.toBeNull()
  })

  it('a row is 68 px on the phone and 64 px on the web, with a 36 px square and two bars', () => {
    const phone = render(<SkeletonRow variant="phone" />).container.firstElementChild!
    expect(phone).toHaveClass('h-[68px]')
    expect(phone.querySelectorAll('.bg-skel')).toHaveLength(3)
    expect(phone.querySelector('.h-9.w-9')).not.toBeNull()
    expect(render(<SkeletonRow variant="desktop" />).container.firstElementChild).toHaveClass('h-16')
  })

  it('the rows sit in one surface card with a hint border and 22 px corners', () => {
    const card = render(<SkeletonRows variant="phone" count={3} />).container.firstElementChild!
    expect(card).toHaveClass('bg-surface', 'border-hint-edge', 'border-[1.5px]', 'rounded-[22px]')
    expect(card.children).toHaveLength(3)
  })

  it('a title is a 44 px line, and a card has the height it is given', () => {
    expect(render(<SkeletonTitle />).container.firstElementChild).toHaveClass('h-11')
    expect((render(<SkeletonCard height={240} />).container.firstElementChild as HTMLElement).style.height).toBe('240px')
  })
})
