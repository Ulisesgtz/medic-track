/// <reference types="node" />
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { OCR_WORKER_PATH, OCR_CORE_PATH, OCR_LANG_PATH } from './ocrAssets'

const read = (path: string) => readFileSync(`${process.cwd()}/${path}`, 'utf8')
const headers = read('public/_headers')
const version = (pkg: string) => (JSON.parse(read(`node_modules/${pkg}/package.json`)) as { version: string }).version

function directive(name: string): string[] {
  const csp = headers.split('\n').find((l) => l.includes('Content-Security-Policy:')) ?? ''
  const found = csp.split(';').map((d) => d.trim()).find((d) => d.startsWith(`${name} `))
  return (found ?? '').split(/\s+/).slice(1)
}

// bugfix/092: the CSP lets jsDelivr serve only the OCR files, and the app asks for exactly those.
describe('OCR assets and the CSP', () => {
  it('the paths carry the versions of the installed libraries', () => {
    expect(OCR_WORKER_PATH).toBe(`https://cdn.jsdelivr.net/npm/tesseract.js@v${version('tesseract.js')}/dist/worker.min.js`)
    expect(OCR_CORE_PATH).toBe(`https://cdn.jsdelivr.net/npm/tesseract.js-core@v${version('tesseract.js-core')}/`)
    expect(OCR_LANG_PATH).toMatch(/^https:\/\/cdn\.jsdelivr\.net\/npm\/@tesseract\.js-data\/spa\/[\w.]+$/)
  })

  it('script-src allows the worker and the core, connect-src the core and the language', () => {
    expect(directive('script-src')).toEqual(expect.arrayContaining([OCR_WORKER_PATH, OCR_CORE_PATH]))
    expect(directive('connect-src')).toEqual(expect.arrayContaining([OCR_CORE_PATH, `${OCR_LANG_PATH.replace(/\/$/, '')}/`]))
  })

  it('no directive allows all of jsDelivr', () => {
    const csp = headers.split('\n').find((l) => l.includes('Content-Security-Policy:')) ?? ''
    const tokens = csp.split(/[\s;]+/)
    expect(tokens).not.toContain('https://cdn.jsdelivr.net')
    expect(tokens).not.toContain('https://cdn.jsdelivr.net/')
  })
})
