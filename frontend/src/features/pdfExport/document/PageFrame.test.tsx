import { Path, Svg, Text } from '@react-pdf/renderer'
import { isValidElement, type ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { WORDMARK } from '../../../shared/ui/logoShape'
import { PageFrame } from './PageFrame'
import { PageLog } from './pageLog'

/** Every element of the tree a component returns, without laying the document out. */
function elements(node: ReactNode): { type: unknown; props: Record<string, unknown> }[] {
  if (Array.isArray(node)) return node.flatMap(elements)
  if (!isValidElement<{ children?: ReactNode }>(node)) return []
  return [{ type: node.type, props: node.props as Record<string, unknown> }, ...elements(node.props.children)]
}

describe('the header of a PDF page', () => {
  it('draws the name as the wordmark, not with the letter of the document (spec 112, R4)', () => {
    const tree = elements(PageFrame({ name: 'Mateo', date: '24 oct 2026', icon: '/icon-192.png', log: new PageLog() }))
    const svg = tree.find((element) => element.type === Svg)!
    expect(svg.props.viewBox).toBe(WORDMARK.viewBox)
    expect(tree.find((element) => element.type === Path)!.props.d).toBe(WORDMARK.d)
    expect(tree.filter((element) => element.type === Text).map((element) => element.props.children)).not.toContain('PediTrack')
  })
})
