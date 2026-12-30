import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { WORDMARK } from './logoShape'
import { Wordmark } from './Wordmark'

describe('Wordmark', () => {
  it('draws the name as a path that is not announced (the logo next to it says it)', () => {
    const { container } = render(<Wordmark />)
    const svg = container.querySelector('svg')!
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg).toHaveAttribute('viewBox', WORDMARK.viewBox)
    expect(svg.querySelector('path')).toHaveAttribute('d', WORDMARK.d)
    expect(container.textContent).toBe('')
  })

  it('takes the color of the text and the size of the letter the caller names', () => {
    const { container } = render(<Wordmark className="text-2xl text-white" />)
    expect(container.querySelector('svg')).toHaveClass('fill-current', 'h-[0.878em]', 'w-[4.603em]', 'text-2xl', 'text-white')
  })
})
