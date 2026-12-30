import { createHash } from 'node:crypto'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { BRAND_FILES, brandColors, hashOfText, iconSvg } from './brandArt.ts'

// Escribe los iconos de la marca en el sitio y en la app (spec 112, R5 y R7) y guarda sus huellas en brand.lock.json. Se corre a mano
// cuando cambia el logo (`npm run brand`); correrlo dos veces no cambia nada. src/brand.test.ts falla si algo no coincide.

const site = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const repo = resolve(site, '..')
const colors = brandColors(readFileSync(join(site, 'src', 'theme.css'), 'utf8'))

const browser = await chromium.launch()
const page = await browser.newPage({ deviceScaleFactor: 1 })
const files: Record<string, string> = {}

for (const file of BRAND_FILES) {
  const svg = iconSvg(file.kind, colors, file.size)
  let data: Buffer | string = svg
  if (file.name.endsWith('.png')) {
    await page.setViewportSize({ width: file.size, height: file.size })
    await page.setContent(`<body style="margin:0">${svg.replace('<svg ', '<svg style="display:block" ')}</body>`)
    // Sin fondo de la página: las esquinas de la placa redondeada quedan transparentes.
    data = await page.screenshot({ omitBackground: true })
  }
  for (const project of file.projects) {
    writeFileSync(join(repo, project, 'public', file.name), data)
    files[`${project}/public/${file.name}`] = typeof data === 'string' ? hashOfText(data) : createHash('sha256').update(data).digest('hex')
  }
  console.log(`brand: ${file.name}`)
}
await browser.close()

rmSync(join(repo, 'frontend', 'public', 'icon-maskable.svg'), { force: true })
const shape = hashOfText(readFileSync(join(site, 'src', 'ui', 'logoShape.ts'), 'utf8'))
writeFileSync(join(site, 'brand.lock.json'), `${JSON.stringify({ shape, files }, null, 2)}\n`)
