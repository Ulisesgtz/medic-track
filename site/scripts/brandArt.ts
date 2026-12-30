import { createHash } from 'node:crypto'
import { LOGO } from '../src/ui/logoShape.ts'

// El dibujo de los iconos (spec 112, R7): texto SVG a partir de logoShape.ts y de los tokens de theme.css. Sin efectos: scripts/brand.ts
// los fotografía y los escribe.

/** `small`: favicon (ojos grandes, sin sonrisa). `tile`: placa redondeada. `bleed`: cian hasta el borde (iPhone y maskable). */
export type IconKind = 'small' | 'tile' | 'bleed'

export interface BrandFile {
  name: string
  kind: IconKind
  size: number
  projects: ('site' | 'frontend')[]
}

export const BRAND_FILES: BrandFile[] = [
  { name: 'favicon.svg', kind: 'small', size: 64, projects: ['site', 'frontend'] },
  { name: 'icon-192.png', kind: 'tile', size: 192, projects: ['site', 'frontend'] },
  { name: 'icon-512.png', kind: 'tile', size: 512, projects: ['site', 'frontend'] },
  { name: 'apple-touch-icon.png', kind: 'bleed', size: 180, projects: ['site', 'frontend'] },
  { name: 'icon-maskable-512.png', kind: 'bleed', size: 512, projects: ['frontend'] },
]

/** La versión de la placa cian, la de los iconos. */
const TOKENS = ['bright', 'confirmed', 'surface', 'on-bright'] as const

export type BrandColors = Record<(typeof TOKENS)[number], string>

/** Los colores salen de `@theme` (la primera vez que aparece cada uno: el valor claro). */
export function brandColors(css: string): BrandColors {
  const value = (name: string) => {
    const match = css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6});`, 'i'))
    if (!match) throw new Error(`theme.css no define --color-${name}`)
    return match[1]
  }
  return Object.fromEntries(TOKENS.map((name) => [name, value(name)])) as BrandColors
}

function eyesAndSmile(kind: IconKind, color: string): string {
  const eyes = (kind === 'small' ? LOGO.small.eyes : LOGO.eyes).map((eye) => `<circle cx="${eye.cx}" cy="${eye.cy}" r="${eye.r}" fill="${color}"/>`)
  if (kind === 'small') return eyes.join('')
  return `${eyes.join('')}<path d="${LOGO.smile.d}" fill="none" stroke="${color}" stroke-width="${LOGO.smile.width}" stroke-linecap="round"/>`
}

export function iconSvg(kind: IconKind, colors: BrandColors, size: number = LOGO.tile.size): string {
  const shape = kind === 'small' ? LOGO.small : LOGO
  const radius = kind === 'bleed' ? 0 : LOGO.tile.radius
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${LOGO.viewBox}" width="${size}" height="${size}" role="img" aria-label="PediTrack">`,
    `<rect width="${LOGO.tile.size}" height="${LOGO.tile.size}" rx="${radius}" fill="${colors.bright}"/>`,
    `<g transform="${LOGO.rotation}"><path d="${shape.top}" fill="${colors.surface}"/><path d="${shape.bottom}" fill="${colors.confirmed}"/>${eyesAndSmile(kind, colors['on-bright'])}</g>`,
    '</svg>',
    '',
  ].join('\n')
}

/** Huella de un texto sin importar el fin de línea (git en Windows lo convierte). */
export function hashOfText(text: string): string {
  return createHash('sha256').update(text.replaceAll('\r\n', '\n')).digest('hex')
}
