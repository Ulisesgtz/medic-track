import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { BRAND_FILES, brandColors, hashOfText, iconSvg } from '../scripts/brandArt.ts'

// Los iconos los escribe `npm run brand` (spec 112, R5 y R7). Estas pruebas fallan si alguien cambia la forma o los colores sin
// regenerar, o edita un icono a mano.

const root = (path: string) => resolve(process.cwd(), '..', path)
const lock = JSON.parse(readFileSync(root('site/brand.lock.json'), 'utf8')) as { shape: string; files: Record<string, string> }
const colors = brandColors(readFileSync(root('site/src/theme.css'), 'utf8'))
const paths = BRAND_FILES.flatMap((file) => file.projects.map((project) => `${project}/public/${file.name}`))

interface Image {
  width: number
  height: number
  /** RGBA de un píxel. */
  at: (x: number, y: number) => number[]
}

/** Un PNG de 8 bits RGB o RGBA sin entrelazado, que es lo que escribe Chromium. */
function decodePng(data: Buffer): Image {
  const width = data.readUInt32BE(16)
  const height = data.readUInt32BE(20)
  expect([data[24], data[28]]).toEqual([8, 0])
  const channels = data[25] === 6 ? 4 : 3
  expect([2, 6]).toContain(data[25])
  const chunks: Buffer[] = []
  for (let at = 8; at < data.length; at += 12 + data.readUInt32BE(at)) {
    if (data.toString('ascii', at + 4, at + 8) === 'IDAT') chunks.push(data.subarray(at + 8, at + 8 + data.readUInt32BE(at)))
  }
  const raw = inflateSync(Buffer.concat(chunks))
  const stride = width * channels
  const out = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? out[y * stride + i - channels] : 0
      const up = y > 0 ? out[(y - 1) * stride + i] : 0
      const corner = y > 0 && i >= channels ? out[(y - 1) * stride + i - channels] : 0
      out[y * stride + i] = raw[y * (stride + 1) + 1 + i] + predicted(filter, left, up, corner)
    }
  }
  const at = (x: number, y: number) => {
    const start = y * stride + x * channels
    return [out[start], out[start + 1], out[start + 2], channels === 4 ? out[start + 3] : 255]
  }
  return { width, height, at }
}

function predicted(filter: number, left: number, up: number, corner: number): number {
  if (filter === 0) return 0
  if (filter === 1) return left
  if (filter === 2) return up
  if (filter === 3) return (left + up) >> 1
  const guess = left + up - corner
  const [a, b, c] = [left, up, corner].map((value) => Math.abs(guess - value))
  return a <= b && a <= c ? left : b <= c ? up : corner
}

const png = (path: string) => decodePng(readFileSync(root(path)))
const rgb = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16))

function pixels(image: Image): { x: number; y: number; color: number[] }[] {
  return Array.from({ length: image.width * image.height }, (_, i) => {
    const x = i % image.width
    const y = Math.floor(i / image.width)
    return { x, y, color: image.at(x, y) }
  })
}

describe('iconos de la marca', () => {
  it('la huella es la de logoShape.ts de hoy (si falla: npm run brand)', () => {
    expect(lock.shape).toBe(hashOfText(readFileSync(root('site/src/ui/logoShape.ts'), 'utf8')))
  })

  it('cada icono de los dos proyectos es el que se generó, sin retoques a mano', () => {
    expect(Object.keys(lock.files).sort()).toEqual([...paths].sort())
    for (const path of paths) {
      const data = readFileSync(root(path))
      const hash = path.endsWith('.svg') ? hashOfText(data.toString('utf8')) : createHash('sha256').update(data).digest('hex')
      expect(hash, path).toBe(lock.files[path])
    }
  })

  it('los archivos comunes son iguales en los dos proyectos', () => {
    for (const file of BRAND_FILES.filter((one) => one.projects.length === 2)) {
      expect(readFileSync(root(`site/public/${file.name}`)), file.name).toEqual(readFileSync(root(`frontend/public/${file.name}`)))
    }
  })

  it('el maskable solo lo lleva la app, y el SVG anterior ya no existe', () => {
    expect(existsSync(root('frontend/public/icon-maskable-512.png'))).toBe(true)
    expect(existsSync(root('site/public/icon-maskable-512.png'))).toBe(false)
    expect(existsSync(root('frontend/public/icon-maskable.svg'))).toBe(false)
  })

  it('el favicon es la variante pequeña, con la placa cian y sin sonrisa', () => {
    const svg = readFileSync(root('frontend/public/favicon.svg'), 'utf8').replaceAll('\r\n', '\n')
    expect(svg).toBe(iconSvg('small', colors))
    expect(svg).toContain(`fill="${colors.bright}"`)
    expect(svg).not.toContain('stroke')
    expect(iconSvg('tile', colors)).toContain('stroke-linecap="round"')
    expect(iconSvg('bleed', colors)).toContain('rx="0"')
  })

  it.each([
    ['icon-192.png', 192],
    ['icon-512.png', 512],
    ['apple-touch-icon.png', 180],
    ['icon-maskable-512.png', 512],
  ])('%s mide %i px', (name, size) => {
    const image = png(`frontend/public/${name}`)
    expect([image.width, image.height]).toEqual([size, size])
  })

  it.each(['icon-192.png', 'icon-512.png'])('%s lleva las esquinas transparentes y la placa cian', (name) => {
    const image = png(`site/public/${name}`)
    expect(image.at(0, 0)[3]).toBe(0)
    expect(image.at(image.width / 2, 2)).toEqual([...rgb(colors.bright), 255])
  })

  it.each(['apple-touch-icon.png', 'icon-maskable-512.png'])('%s es opaco y cian hasta el borde', (name) => {
    const image = png(`frontend/public/${name}`)
    const last = image.width - 1
    expect(pixels(image).filter((pixel) => pixel.color[3] !== 255)).toEqual([])
    for (const [x, y] of [[0, 0], [last, 0], [0, last], [last, last]]) expect(image.at(x, y)).toEqual([...rgb(colors.bright), 255])
  })

  it('la cápsula del maskable cabe en el 80 % central', () => {
    const image = png('frontend/public/icon-maskable-512.png')
    const background = rgb(colors.bright).join()
    const drawn = pixels(image).filter((pixel) => pixel.color.slice(0, 3).join() !== background)
    expect(drawn.length).toBeGreaterThan(10_000)
    const farthest = drawn.reduce((max, { x, y }) => Math.max(max, Math.hypot(x + 0.5 - 256, y + 0.5 - 256)), 0)
    expect(farthest).toBeLessThanOrEqual(0.4 * 512)
  })

  it('un token que falta detiene el armado con su nombre', () => {
    expect(() => brandColors('@theme { --color-bright: #000000; }')).toThrow('confirmed')
  })
})
