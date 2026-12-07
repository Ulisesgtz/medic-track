/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// public/assets/404.html (specs/101, research R5): what Cloudflare Pages answers (with a 404) for an /assets/ file that does not exist,
// instead of the app's index.html with a 200 that made a missing script fail with a wrong-type error.
const page = `${process.cwd()}/public/assets/404.html`

describe('the 404 of /assets/ (specs/101)', () => {
  it('exists and says the file does not exist, in Spanish', () => {
    expect(existsSync(page)).toBe(true)
    const html = readFileSync(page, 'utf8')
    expect(html).toContain('<title>No encontrado — PediTrack</title>')
    expect(html).toContain('Este archivo no existe.')
  })

  it('is not indexed, runs no script and loads nothing from outside', () => {
    const html = readFileSync(page, 'utf8')
    expect(html).toContain('<meta name="robots" content="noindex">')
    expect(html).not.toContain('<script')
    expect(html).not.toContain('http')
  })

  it('stays out of the service worker precache', () => {
    const config = readFileSync(`${process.cwd()}/vite.config.ts`, 'utf8')
    expect(config).toMatch(/globIgnores:\s*\[[^\]]*'assets\/404\.html'/)
  })
})
