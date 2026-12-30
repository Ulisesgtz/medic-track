import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Peg } from './Peg.tsx'
import { CHARACTERS, type CharacterId } from './characters.ts'

const IDS: CharacterId[] = ['abuela', 'papa', 'mama', 'sofia', 'mateo', 'leo']
const OPEN = 'circle[r="4.6"]'
const CLOSED = 'path[d="M28 64q7 7 14 0M58 64q7 7 14 0"]'

function draw(who: CharacterId, eyes?: 'open' | 'closed') {
  const { container } = render(<Peg who={who} eyes={eyes} />)
  return container.querySelector('svg') as SVGSVGElement
}

describe('Peg', () => {
  it('son los seis personajes de la familia', () => {
    expect(Object.keys(CHARACTERS)).toEqual(IDS)
  })

  it.each([
    ['abuela', 254],
    ['papa', 294],
    ['mama', 274],
    ['sofia', 214],
    ['mateo', 189],
    ['leo', 169],
  ] as const)('%s: es adorno, con su altura y su marca data-figure sobre el dibujo', (who, height) => {
    const svg = draw(who)
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg).toHaveAttribute('viewBox', `-20 -24 140 ${height}`)
    expect(svg.querySelector(`g[data-figure="${who}"] [data-face]`)).not.toBeNull()
    expect(svg.querySelector('[id]')).toBeNull()
  })

  it.each(IDS)('%s: con los ojos abiertos o cerrados', (who) => {
    const open = draw(who)
    expect(open.querySelectorAll(OPEN)).toHaveLength(2)
    expect(open.querySelector(CLOSED)).toBeNull()
    const closed = draw(who, 'closed')
    expect(closed.querySelectorAll(OPEN)).toHaveLength(0)
    expect(closed.querySelector(CLOSED)).not.toBeNull()
  })

  it('cada quien conserva lo suyo: lentes la abuela, bigote sin sonrisa el papá', () => {
    const smile = 'path[d="M41 76q9 8 18 0"]'
    expect(draw('abuela').querySelectorAll('circle[r="11"]')).toHaveLength(2)
    expect(draw('papa').querySelector(smile)).toBeNull()
    expect(draw('papa').querySelector('path[d^="M36 77q7-7"]')).not.toBeNull()
    expect(draw('mama').querySelector(smile)).not.toBeNull()
    expect(draw('mama').querySelector('circle[r="11"]')).toBeNull()
  })
})
