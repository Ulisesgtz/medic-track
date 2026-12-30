/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// specs/112, contracts/logo.md: the manifests keep the identity of the installed apps and every icon they name exists. The drawing of the
// icons is guarded by site/src/brand.test.ts.
const read = (path: string) => readFileSync(`${process.cwd()}/${path}`, 'utf8')

describe.each([
  ['manifest.webmanifest', '/home'],
  ['manifest-hijo.webmanifest', '/hijo'],
])('%s', (file, start) => {
  const manifest = JSON.parse(read(`public/${file}`)) as { id: string; start_url: string; scope: string; icons: { src: string }[] }

  it('keeps id, start_url and scope: changing them would install a second app', () => {
    expect([manifest.id, manifest.start_url, manifest.scope]).toEqual([start, start, '/'])
  })

  it('names the four icons with ?v=2, so an installed app asks for the new ones', () => {
    expect(manifest.icons.map((icon) => icon.src)).toEqual([
      '/favicon.svg?v=2',
      '/icon-192.png?v=2',
      '/icon-512.png?v=2',
      '/icon-maskable-512.png?v=2',
    ])
    for (const icon of manifest.icons) expect(existsSync(`${process.cwd()}/public${icon.src.split('?')[0]}`), icon.src).toBe(true)
  })
})

describe('index.html', () => {
  it('gives the iPhone the icon without transparency', () => {
    expect(read('index.html')).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png" />')
    expect(existsSync(`${process.cwd()}/public/apple-touch-icon.png`)).toBe(true)
  })
})
