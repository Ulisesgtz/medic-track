import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { contrastRatio } from './contrast'
import { readCssTokens } from './readCssTokens'

// Spec 107, research R6: the dark palette is a block of index.css that redefines the tokens. These tests read it and measure
// every pair the screens draw (text ≥ 4.5, controls and charts ≥ 3), so a color change that breaks contrast fails here.
const css = readFileSync(`${process.cwd()}/src/index.css`, 'utf8')
const { light, dark } = readCssTokens(css)
const WHITE = '#ffffff'
const MEDS = ['med-1', 'med-2', 'med-3', 'med-4', 'med-5', 'med-6']

/** A token of the dark theme, or a literal hex (white text over the dark fills). */
const dk = (name: string) => (name.startsWith('#') ? name : dark[name])
const ratio = (fg: string, bg: string) => contrastRatio(dk(fg), dk(bg))

// [text, background]: ≥ 4.5.
const TEXT_PAIRS: [string, string][] = [
  ['ink', 'surface'], ['ink', 'canvas'], ['ink', 'hint'],
  ['body', 'surface'], ['label', 'surface'], ['label', 'canvas'], ['label', 'hint'],
  ['muted', 'surface'], ['muted', 'hint'], ['muted', 'disabled'],
  ['action', 'surface'], ['action', 'canvas'], ['action', 'hint'],
  ['on-bright', 'bright'], ['on-action', 'action'], ['on-action-soft', 'action'],
  [WHITE, 'band'], [WHITE, 'ink-soft'], ['bright', 'band'], ['bright-soft', 'band'], ['on-band-soft', 'band'], ['on-band', 'band'], ['ink-muted', 'band'],
  [WHITE, 'confirmed'], [WHITE, 'confirmed-hover'], ['confirmed-strong', 'confirmed-soft'], ['confirmed-strong', 'surface'], ['confirmed-strong', 'canvas'],
  ['pending-strong', 'pending-soft'], ['on-pending-chip', 'pending-soft'], ['on-pending', 'pending'], ['on-pending-muted', 'pending'],
  ['calendar-muted', 'surface'], ['calendar-muted', 'hint'], ['calendar-text', 'surface'], ['calendar-name', 'surface'], ['calendar-note', 'surface'],
  ['placeholder', 'surface'],
  ['error', 'surface'], ['error', 'canvas'], ['error', 'error-soft'], ['on-error', 'error'], ['error-on-band', 'band'],
  ...MEDS.map((med): [string, string] => ['on-med', med]),
]

// [control or chart line, background]: ≥ 3.
const CONTROL_PAIRS: [string, string][] = [
  ['field-border', 'surface'], ['field-edge', 'surface'], ['hint-border', 'surface'], ['curve', 'surface'],
  ['action', 'hint-edge'], ['pending-dot', 'surface'], ['placeholder', 'surface'], ['action', 'surface'], ['ink-edge', 'band'],
  ...MEDS.flatMap((med): [string, string][] => [[med, 'hint'], [med, 'band']]),
]

describe('dark palette (spec 107, R6)', () => {
  it('redefines every token of @theme but the print ones', () => {
    const missing = Object.keys(light).filter((name) => !(name in dark) && !/^print-/.test(name))
    expect(missing).toEqual([])
    expect(Object.keys(dark).filter((name) => !(name in light))).toEqual([])
  })

  it('leaves the print tokens out: paper never goes dark', () => {
    expect(dark['print-muted']).toBeUndefined()
    expect(dark['print-rule']).toBeUndefined()
    expect(Object.keys(light)).toEqual(expect.arrayContaining(['print-muted', 'print-rule']))
  })

  it('applies only on screen, to the element the boot script marks', () => {
    expect(css).toMatch(/@media screen\s*\{\s*:root\[data-theme=["']dark["']\]\s*\{/)
    expect(css).toMatch(/color-scheme:\s*dark/)
  })

  it('keeps the values of the new tokens that do not change with the theme', () => {
    expect(light['on-error']).toBe('#ffffff')
    expect(light['error-on-band']).toBe('#fecaca')
    expect(dark['error-on-band']).toBe('#fecaca')
    expect(light['on-band']).toBe('#a5f3fc')
    expect(light['on-band-soft']).toBe('#cffafe')
    expect(dark['on-band-soft']).toBe('#cffafe')
    expect(light['hint-edge']).toBe('#cffafe')
    expect(light.label).toBe('#0b3b44')
    expect(light['on-bright']).toBe('#04252b')
    expect(dark['on-bright']).toBe('#04252b')
    expect(light['on-action-soft']).toBe('#cffafe')
    expect(dark['on-band']).toBe('#a5f3fc')
    expect(dark.confirmed).toBe(light.confirmed)
    expect(dark['confirmed-hover']).toBe(light['confirmed-hover'])
  })

  it.each(TEXT_PAIRS)('text %s over %s reaches 4.5:1', (fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5)
  })

  it.each(CONTROL_PAIRS)('control or line %s against %s reaches 3:1', (fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(3)
  })

  it('the progress track (hint-edge) is darker than the action fill in both themes, so an empty bar never reads as full', () => {
    expect(contrastRatio(light.action, light['hint-edge'])).toBeGreaterThanOrEqual(3)
    expect(contrastRatio(dark.action, dark['hint-edge'])).toBeGreaterThanOrEqual(3)
  })

  it('on-band-soft over the band reaches 4.5:1 in light too', () => {
    expect(contrastRatio(light['on-band-soft'], light.band)).toBeGreaterThanOrEqual(4.5)
  })

  it('white over the error fill reaches 4.5:1 in light', () => {
    expect(contrastRatio(light['on-error'], light.error)).toBeGreaterThanOrEqual(4.5)
  })

  it('the pairs of the review round also hold in light: copy-success text, the fixed field, the unchecked dot', () => {
    expect(contrastRatio(light['confirmed-strong'], light.surface)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(light.muted, light.disabled)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(light.placeholder, light.surface)).toBeGreaterThanOrEqual(3)
    expect(contrastRatio(light['field-edge'], light.surface)).toBeGreaterThanOrEqual(3)
  })

  it('the off track of a switch (field-border) reads against the surface in dark, and keeps its light value', () => {
    expect(contrastRatio(dark['field-border'], dark.surface)).toBeGreaterThanOrEqual(3)
    expect(light['field-border']).toBe(light['disabled-edge'])
  })

  it('the backgrounds go from deeper to lighter: canvas, surface, hint', () => {
    const luminance = (name: string) => contrastRatio(dark[name], '#000000')
    expect(luminance('canvas')).toBeLessThan(luminance('surface'))
    expect(luminance('surface')).toBeLessThan(luminance('hint'))
  })
})
