import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { ChildDetailSkeleton, type SkeletonSlot } from './ChildDetailSkeleton'

const draw = (slot: SkeletonSlot, variant: 'phone' | 'desktop') => render(<ChildDetailSkeleton slot={slot} variant={variant} />).container
const rows = (c: HTMLElement) => c.querySelectorAll('.h-\\[68px\\], .h-16.px-4').length

const slots: SkeletonSlot[] = ['hoy', 'en-caso-de', 'lado', 'indice', 'consultas', 'suplementos', 'actividades', 'bitacora', 'documentos', 'cartilla', 'crecimiento', 'ficha', 'mas']

describe('ChildDetailSkeleton (contracts/formas.md)', () => {
  it.each(slots.flatMap((s) => [[s, 'phone'] as const, [s, 'desktop'] as const]))('%s %s: decoration only, without text', (slot, variant) => {
    const c = draw(slot, variant)
    expect(c.textContent).toBe('')
    expect(c.querySelector('.bg-skel')).not.toBeNull()
    expect(c.innerHTML).not.toContain('animate-')
    for (const child of c.children) expect(child).toHaveAttribute('aria-hidden', 'true')
  })

  it('«Hoy» reserves 240 px on the phone and 230 on the web, with three columns there; only one design is drawn', () => {
    const phone = draw('hoy', 'phone')
    expect((phone.firstElementChild as HTMLElement).style.height).toBe('240px')
    expect(phone.querySelector('.grid-cols-3')).toBeNull()
    const web = draw('hoy', 'desktop')
    expect((web.firstElementChild as HTMLElement).style.height).toBe('230px')
    expect(web.querySelector('.grid-cols-3')).not.toBeNull()
    expect(web.children).toHaveLength(1)
  })

  it('«Ficha» is a card of 180 px with its three bars and the button, under its title', () => {
    for (const variant of ['phone', 'desktop'] as const) {
      const card = draw('ficha', variant).querySelector('.bg-surface') as HTMLElement
      expect(card.style.height).toBe('180px')
      expect([...card.children].map((c) => c.className.match(/h-\S+ w-\S+/)?.[0])).toEqual(['h-4 w-[40%]', 'h-[13px] w-[85%]', 'h-[13px] w-[70%]', 'h-11 w-[150px]'])
    }
  })

  it('the tall «Hoy» of the phone: a card as tall as the screen, filled with rows like a dose’s, without animation', () => {
    const c = draw('hoy-alto', 'phone')
    const card = c.firstElementChild as HTMLElement
    expect(card).toHaveAttribute('aria-hidden', 'true')
    expect(card.style.height).toBe('100dvh')
    expect(card).toHaveClass('overflow-hidden')
    expect(c.textContent).toBe('')
    expect(c.innerHTML).not.toContain('animate-')
    const doses = card.querySelectorAll('.h-\\[60px\\]')
    // Enough for the tallest screen that gets the phone design (below 900 px wide: a tablet upright).
    expect(doses.length * 60).toBeGreaterThanOrEqual(1400)
    // The icon, two lines and the button at the right.
    expect(doses[0].querySelectorAll('.bg-skel')).toHaveLength(4)
    expect(doses[0].lastElementChild).toHaveClass('h-11', 'w-24')
  })

  it('the right column is one card of 100 px', () => {
    expect((draw('lado', 'desktop').firstElementChild as HTMLElement).style.height).toBe('100px')
  })

  it.each([
    ['consultas', 2, 90],
    ['suplementos', 1, 120],
    ['actividades', 2, 110],
    ['bitacora', 1, 80],
    ['documentos', 3, 120],
    ['cartilla', 1, 180],
    ['crecimiento', 1, 110],
  ] as const)('%s: %i rows under a title %i px wide', (slot, count, width) => {
    for (const variant of ['phone', 'desktop'] as const) {
      const c = draw(slot, variant)
      expect(rows(c)).toBe(count)
      expect((c.querySelector('.h-11 > .bg-skel') as HTMLElement).style.width).toBe(`${width}px`)
    }
  })

  it('the gap inside a section is the screen’s: 10 px on the phone, 12 on the web (16 in «Documentos»)', () => {
    expect(draw('consultas', 'phone').firstElementChild).toHaveClass('gap-2.5')
    expect(draw('consultas', 'desktop').firstElementChild).toHaveClass('gap-3')
    expect(draw('documentos', 'phone').firstElementChild).toHaveClass('gap-4')
  })

  it('«Lo demás»: four rows of 52 px on the phone, a 64 px strip on the web', () => {
    expect(draw('mas', 'phone').querySelectorAll('.h-\\[52px\\]')).toHaveLength(4)
    expect(draw('mas', 'desktop').firstElementChild).toHaveClass('h-16')
  })
})
