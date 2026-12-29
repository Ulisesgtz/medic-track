#!/usr/bin/env node
// specs/113 T008 (research R6): compares, on photos of real boxes, how the cabinet reads today against reading what the
// parent would point at, both ways: marking the zone, and tapping the detected words (those whose center is inside the
// zone; name and strength only). It runs the app's own modules in Chromium and WebKit; the photos never leave the computer
// (the browser only downloads the OCR engine, as the app does).
//
//   node scripts/medir-lectura-cajas.mjs [carpeta]      (by default fotos-cajas/)
//
// The folder holds the photos and zonas.json; each zone is [left, top, width, height] in fractions of the upright photo,
// and what cannot be seen is left out:
//   { "caja1.jpg": { "name": { "text": "TEMPRA", "zone": [0.1, 0.2, 0.5, 0.15] },
//                    "strength": { "text": "160 mg/5 ml", "zone": [...] },
//                    "expires": { "month": 3, "year": 2027, "day": null, "zone": [...] } } }
//
// The console shows only marks and times. The texts read go to <carpeta>/resultados.json and nowhere else: for each zone,
// its three readings (as it is, larger letters, adjusted to its lines; null if not possible) with their confidence, and
// the chosen value. Two pages per browser share the photos, so the times include that load.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer as createSocket } from 'node:net'
import { extname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = resolve(fileURLToPath(import.meta.url), '../..')
const FRONTEND = join(ROOT, 'frontend')
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.heic': 'image/heic', '.heif': 'image/heif' }
const TARGETS = ['name', 'strength', 'expires']
/** The data also measured by tapping the detected words. */
const TAPPED = ['name', 'strength']
const BROWSERS = ['chromium', 'webkit']
const PHOTO_TIMEOUT_MS = 90_000
const PAGES_PER_BROWSER = 2

/** A problem of the input, told to whoever runs the script without a stack trace. */
class InputError extends Error {}

const need = (condition, message) => {
  if (!condition) throw new InputError(message)
}

function checkZone(zone, where) {
  need(Array.isArray(zone) && zone.length === 4 && zone.every(Number.isFinite), `${where}: la zona debe ser [izquierda, arriba, ancho, alto].`)
  const [left, top, width, height] = zone
  const inside = left >= 0 && top >= 0 && width > 0 && height > 0 && left + width <= 1.0001 && top + height <= 1.0001
  need(inside, `${where}: la zona está fuera de rango; son fracciones de 0 a 1 que no se salen de la foto.`)
}

function checkDatum(target, datum, where) {
  need(datum && typeof datum === 'object', `${where}: falta el contenido.`)
  if (target === 'expires') {
    need(Number.isInteger(datum.month) && datum.month >= 1 && datum.month <= 12, `${where}: "month" debe ser de 1 a 12.`)
    need(Number.isInteger(datum.year) && datum.year >= 2000 && datum.year <= 2100, `${where}: "year" debe ser el año con cuatro cifras.`)
    need(datum.day == null || (Number.isInteger(datum.day) && datum.day >= 1 && datum.day <= 31), `${where}: "day" debe ser de 1 a 31 o null.`)
  } else {
    need(typeof datum.text === 'string' && datum.text.trim(), `${where}: falta "text".`)
  }
  checkZone(datum.zone, where)
}

function checkPhoto(file, data) {
  need(data && typeof data === 'object', `zonas.json: ${file} no tiene datos.`)
  const keys = Object.keys(data)
  need(keys.length > 0, `zonas.json: ${file} no tiene ningún dato anotado.`)
  for (const key of keys) {
    need(TARGETS.includes(key), `zonas.json: ${file} tiene "${key}"; solo van ${TARGETS.join(', ')}.`)
    checkDatum(key, data[key], `zonas.json: ${file} → ${key}`)
  }
}

function readFolder(folder) {
  need(existsSync(folder), `Falta la carpeta ${folder}. Crea fotos-cajas/ con las fotos y su zonas.json.`)
  const zonesFile = join(folder, 'zonas.json')
  need(existsSync(zonesFile), `Falta ${zonesFile} con lo que dice cada caja y dónde.`)
  let zones
  try {
    zones = JSON.parse(readFileSync(zonesFile, 'utf8').replace(/^﻿/, ''))
  } catch (error) {
    throw new InputError(`zonas.json no es un JSON válido: ${error.message}`)
  }
  const photos = readdirSync(folder).filter((f) => extname(f).toLowerCase() in MIME).sort()
  need(photos.length > 0, `No hay fotos en ${folder}.`)
  const unannotated = photos.filter((f) => !zones[f])
  need(unannotated.length === 0, `Fotos sin anotar en zonas.json: ${unannotated.join(', ')}.`)
  const missing = Object.keys(zones).filter((f) => !photos.includes(f))
  need(missing.length === 0, `zonas.json anota fotos que no están en la carpeta: ${missing.join(', ')}.`)
  photos.forEach((f) => checkPhoto(f, zones[f]))
  return photos.map((file) => ({ file, zones: zones[file] }))
}

// The page: the app's real modules, and a minimal component to run today's hook.
const PAGE = `
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { useOcrSuggestion } from '/src/features/consultations/useOcrSuggestion.ts'
import { parseMedicineText } from '/src/features/medicineCabinet/parseMedicineText.ts'
import { grayPixels, renderCopy } from '/src/features/medicineCabinet/boxReader/canvas.ts'
import { chooseReading } from '/src/features/medicineCabinet/boxReader/chooseReading.ts'
import { detectPhoto, loadPhoto } from '/src/features/medicineCabinet/boxReader/pipeline.ts'
import { openReader } from '/src/features/medicineCabinet/boxReader/reader.ts'
import { readSelection } from '/src/features/medicineCabinet/boxReader/readSelection.ts'
import { readZone } from '/src/features/medicineCabinet/boxReader/readZone.ts'

const root = createRoot(document.getElementById('root'))
const reader = openReader(() => undefined)
let hook
let mounts = 0
function Today() {
  hook = useOcrSuggestion()
  return null
}
const until = async (ready) => {
  while (!ready()) await new Promise((done) => setTimeout(done, 20))
}
const timed = async (work) => {
  const start = performance.now()
  const value = await work()
  return [value, Math.round(performance.now() - start)]
}

async function today(file) {
  hook = undefined
  root.render(createElement(Today, { key: ++mounts }))
  await until(() => hook)
  const [, ms] = await timed(() => hook.runOcr(file, { words: true }))
  await until(() => hook.progress === 1 && !hook.isRunning)
  return { proposal: parseMedicineText(hook.suggestion, { words: hook.words, known: [] }), text: hook.suggestion, ms }
}

async function pointed(file, zones) {
  const [found, detectMs] = await timed(async () => {
    const photo = await loadPhoto(file)
    return photo && detectPhoto(photo, reader, { probe: true, stillCurrent: () => true })
  })
  if (!found) throw new Error('este navegador no puede abrir la foto')
  const { photo, words } = found
  const deps = { render: renderCopy, grays: grayPixels, recognize: reader.recognize }
  // The two steps readSelection takes for a region, apart so that each reading can be saved.
  const readRegionOf = async (target, box) => {
    const [zoneReadings, ms] = await timed(() => readZone(photo, box, deps))
    return { ms, readings: zoneReadings, value: chooseReading(target, zoneReadings.filter((r) => r !== null)) }
  }
  const readings = {}
  const taps = {}
  for (const [target, { zone }] of Object.entries(zones)) {
    const box = { left: zone[0] * photo.width, top: zone[1] * photo.height, width: zone[2] * photo.width, height: zone[3] * photo.height }
    readings[target] = await readRegionOf(target, box)
    if (!tapped.includes(target)) continue
    const ids = words.filter((w) => inside(box, w.box)).map((w) => w.id)
    // With no detected word there is nothing to tap.
    if (ids.length > 0) taps[target] = { value: await readSelection(photo, words, { kind: 'words', ids }, target, deps) }
  }
  return { words: words.map((w) => w.text), detectMs, readings, taps }
}

/** Whether the word's center falls inside the box. */
function inside(box, word) {
  const x = word.left + word.width / 2
  const y = word.top + word.height / 2
  return x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height
}

let tapped
window.measure = async ({ name, type, base64, zones, tapTargets }) => {
  tapped = tapTargets
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
  const file = new File([bytes], name, { type })
  // One after the other: each time is measured with no other reading running in the page.
  return { current: await today(file), next: await pointed(file, zones) }
}
window.closeReader = () => reader.close()
window.ready = true
`

const harness = {
  name: 'medir-lectura-cajas',
  resolveId: (id) => (id === 'virtual:medir' ? '\0virtual:medir' : undefined),
  load: (id) => (id === '\0virtual:medir' ? PAGE : undefined),
  configureServer(server) {
    server.middlewares.use('/__medir', (_request, response) => {
      response.setHeader('content-type', 'text/html; charset=utf-8')
      response.end('<!doctype html><meta charset="utf-8"><div id="root"></div><script type="module" src="/@id/__x00__virtual:medir"></script>')
    })
  },
}

const freePort = () =>
  new Promise((done, fail) => {
    const socket = createSocket()
    socket.once('error', fail)
    socket.listen(0, '127.0.0.1', () => {
      const { port } = socket.address()
      socket.close(() => done(port))
    })
  })

async function startServer(require) {
  const { createServer } = await import(pathToFileURL(require.resolve('vite')).href)
  const port = await freePort()
  const server = await createServer({
    root: FRONTEND,
    configFile: join(FRONTEND, 'vite.config.ts'),
    cacheDir: join(FRONTEND, 'node_modules/.vite-medir'),
    logLevel: 'error',
    plugins: [harness],
    // Listed up front: a dependency found halfway would reload the page in the middle of a measure.
    optimizeDeps: { include: ['react', 'react-dom/client', 'tesseract.js'] },
    server: { host: '127.0.0.1', port, strictPort: true },
  })
  await server.listen()
  return { server, url: `http://127.0.0.1:${port}/__medir` }
}

function withTimeout(work, what) {
  let timer
  const late = new Promise((_, fail) => (timer = setTimeout(() => fail(new Error(`${what}: tardó demasiado`)), PHOTO_TIMEOUT_MS)))
  return Promise.race([work, late]).finally(() => clearTimeout(timer))
}

const flat = (text) => String(text ?? '').normalize('NFC').toLocaleLowerCase('es').replace(/\s+/g, '')
const bare = (text) => flat(text).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')

/** The rule for «correct», fixed: no partial matches. */
function isRight(target, expected, got) {
  if (target !== 'expires') return flat(got) === flat(expected.text)
  return Boolean(got) && got.month === expected.month && got.year === expected.year && (expected.day == null || got.day === expected.day)
}

/** Whether every word of the name is among the detected words. */
function nameAmong(name, words) {
  const detected = new Set(words.map(bare))
  return name.split(/\s+/).filter(Boolean).every((part) => detected.has(bare(part)))
}

function score(zones, { current, next }) {
  const row = { current: {}, next: {}, tap: {}, zoneMs: {}, currentMs: current.ms, detectMs: next.detectMs }
  for (const target of TARGETS) {
    const expected = zones[target]
    if (!expected) continue
    const reading = next.readings[target]
    row.current[target] = isRight(target, expected, current.proposal[target])
    row.next[target] = isRight(target, expected, target === 'expires' ? reading.value?.expires : reading.value?.text)
    row.zoneMs[target] = reading.ms
    const tap = next.taps[target]
    if (tap) row.tap[target] = isRight(target, expected, tap.value?.text)
  }
  if (zones.name) row.detected = nameAmong(zones.name.text, next.words)
  return row
}

async function openPage(context, name, url) {
  const page = await context.newPage()
  page.on('pageerror', (error) => console.error(`[${name}] ${error.message}`))
  await page.goto(url)
  await page.waitForFunction(() => window.ready, null, { timeout: PHOTO_TIMEOUT_MS })
  return page
}

/** Measures the photos the page takes from the shared queue; each result keeps its photo's place. */
async function measurePage(page, folder, photos, queue, results) {
  const input = ({ file, zones }) => ({ name: file, type: MIME[extname(file).toLowerCase()], base64: readFileSync(join(folder, file)).toString('base64'), zones, tapTargets: TAPPED })
  const run = (photo) => withTimeout(page.evaluate((data) => window.measure(data), input(photo)), photo.file)
  // Downloading the engine and the language is not part of any time.
  await run(photos[0]).catch(() => undefined)
  while (queue.length > 0) {
    const index = queue.shift()
    const photo = photos[index]
    try {
      const raw = await run(photo)
      results[index] = { file: photo.file, raw, row: score(photo.zones, raw) }
    } catch (error) {
      results[index] = { file: photo.file, error: error.message.split('\n')[0] }
    }
  }
  await page.evaluate(() => window.closeReader())
}

async function measureBrowser(type, url, folder, photos) {
  const browser = await type.launch()
  try {
    const context = await browser.newContext()
    const pages = await Promise.all(Array.from({ length: PAGES_PER_BROWSER }, () => openPage(context, type.name(), url)))
    const queue = photos.map((_, i) => i)
    const results = []
    await Promise.all(pages.map((page) => measurePage(page, folder, photos, queue, results)))
    return results
  } finally {
    await browser.close()
  }
}

const mark = (value) => (value === undefined ? '-' : value ? 'sí' : 'no')
/** current/zone, and /tap for the data that can be tapped («-»: not annotated, or nothing to tap). */
const cell = (row, target) => [row.current, row.next, ...(TAPPED.includes(target) ? [row.tap] : [])].map((way) => mark(way[target])).join('/')
const median = (values) => (values.length ? [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)] : '-')

function table(rows) {
  const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i]).length)))
  return rows.map((r) => r.map((cell, i) => String(cell).padEnd(widths[i])).join('  ').trimEnd()).join('\n')
}

function photoRows(browsers) {
  const header = ['foto', 'navegador', 'nombre', 'concentr.', 'caducidad', 'nombre detectado', 'actual ms', 'detección ms', 'zonas ms (n/c/f)']
  const rows = browsers.flatMap(({ name, results }) =>
    results.map(({ file, row, error }) =>
      error
        ? [file, name, `ERROR: ${error}`, '', '', '', '', '', '']
        : [file, name, cell(row, 'name'), cell(row, 'strength'), cell(row, 'expires'), mark(row.detected), row.currentMs, row.detectMs, TARGETS.map((t) => row.zoneMs[t] ?? '-').join('/')],
    ),
  )
  return [header, ...rows.sort((a, b) => a[0].localeCompare(b[0]))]
}

function totalRows(browsers, photos) {
  const header = ['navegador', 'dato', 'actual', 'zona', 'toque', 'había qué tocar']
  return [
    header,
    ...browsers.flatMap(({ name, results }) => {
      const rows = results.filter((r) => r.row).map((r) => r.row)
      const annotated = (target) => photos.filter((p) => p.zones[target]).length
      const count = (kind, target) => `${rows.filter((r) => r[kind][target]).length} de ${annotated(target)}`
      // Right taps are counted over the boxes that had something to tap; the last column says how many had.
      const tappable = (target) => rows.filter((r) => r.tap[target] !== undefined).length
      const data = (label, target) => [name, label, count('current', target), count('next', target), `${rows.filter((r) => r.tap[target]).length} de ${tappable(target)}`, `${tappable(target)} de ${annotated(target)}`]
      return [
        data('nombre', 'name'),
        data('concentración', 'strength'),
        [name, 'caducidad', count('current', 'expires'), count('next', 'expires'), '-', '-'],
        [name, 'nombre detectado', '-', `${rows.filter((r) => r.detected).length} de ${annotated('name')}`, '-', '-'],
        [name, 'mediana: toda la foto (ms)', median(rows.map((r) => r.currentMs)), median(rows.map((r) => r.detectMs)), '-', '-'],
        [name, 'mediana: una zona (ms)', '-', median(rows.flatMap((r) => Object.values(r.zoneMs))), '-', '-'],
      ]
    }),
  ]
}

async function main() {
  const folder = resolve(process.argv[2] ?? join(ROOT, 'fotos-cajas'))
  const photos = readFolder(folder)
  const require = createRequire(join(FRONTEND, 'package.json'))
  const playwright = require('@playwright/test')
  const started = Date.now()
  const { server, url } = await startServer(require)
  let browsers
  try {
    browsers = await Promise.all(
      BROWSERS.map(async (name) => {
        try {
          return { name, results: await measureBrowser(playwright[name], url, folder, photos) }
        } catch (error) {
          return { name, results: photos.map(({ file }) => ({ file, error: error.message.split('\n')[0] })) }
        }
      }),
    )
  } finally {
    await server.close()
  }
  writeFileSync(join(folder, 'resultados.json'), JSON.stringify(browsers, null, 2))
  console.log(`${photos.length} fotos. Nombre y concentración: actual/zona/toque. Caducidad: actual/zona.`)
  console.log(`Los tiempos se toman con lecturas en paralelo (${PAGES_PER_BROWSER} páginas en cada uno de ${BROWSERS.length} navegadores).\n`)
  console.log(table(photoRows(browsers)))
  console.log(`\nTotales\n${table(totalRows(browsers, photos))}`)
  console.log(`\nDuración: ${Math.round((Date.now() - started) / 1000)} s. Textos leídos en ${join(folder, 'resultados.json')}.`)
  if (browsers.some((b) => b.results.some((r) => r.error))) process.exitCode = 1
}

main().catch((error) => {
  console.error(error instanceof InputError ? error.message : error)
  process.exitCode = 1
})
