import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { initMenu } from './menu.ts'

function mount(): { button: HTMLButtonElement; panel: HTMLElement; links: HTMLAnchorElement[] } {
  document.body.innerHTML = `
    <header>
      <a id="menu-toggle" href="#menu" aria-controls="menu" class="toggle">Menú</a>
      <nav id="menu" aria-label="Menú principal">
        <a href="/funciones">Funciones</a>
        <a href="/#familia">Familia</a>
      </nav>
    </header>
    <main><a href="/otro">fuera</a></main>`
  initMenu(document)
  return {
    button: document.getElementById('menu-toggle') as HTMLButtonElement,
    panel: document.getElementById('menu') as HTMLElement,
    links: Array.from(document.querySelectorAll<HTMLAnchorElement>('#menu a')),
  }
}

const press = (key: string) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  document.dispatchEvent(event)
  return event
}

describe('menu', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('convierte el enlace en un botón cerrado que dice «Menú», con aria-expanded y aria-controls', () => {
    const { button, panel } = mount()
    expect(button.tagName).toBe('BUTTON')
    expect(button.type).toBe('button')
    expect(button.className).toBe('toggle')
    expect(button).toHaveTextContent('Menú')
    expect(button).toHaveAttribute('aria-controls', 'menu')
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(panel.dataset.open).toBe('false')
    expect(panel.dataset.js).toBe('true')
  })

  it('al tocarlo despliega el panel en su lugar: dice «Cerrar», no es un diálogo y no mueve el foco', () => {
    const { button, panel, links } = mount()
    button.focus()
    button.click()
    expect(panel.dataset.open).toBe('true')
    expect(panel).not.toHaveAttribute('role')
    expect(panel).not.toHaveAttribute('aria-modal')
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(button).toHaveTextContent('Cerrar')
    expect(links).not.toContain(document.activeElement)
  })

  it('el mismo botón lo cierra', () => {
    const { button, panel } = mount()
    button.click()
    button.click()
    expect(panel.dataset.open).toBe('false')
    expect(button).toHaveTextContent('Menú')
    expect(button).toHaveAttribute('aria-expanded', 'false')
  })

  it('Escape lo cierra y devuelve el foco al botón', () => {
    const { button, panel, links } = mount()
    button.click()
    links[0].focus()
    press('Escape')
    expect(panel.dataset.open).toBe('false')
    expect(document.activeElement).toBe(button)
  })

  it('tocar un enlace del panel lo cierra, aunque sea a otra parte de la misma página', () => {
    const { button, panel, links } = mount()
    button.click()
    links[1].addEventListener('click', (event) => event.preventDefault())
    links[1].click()
    expect(panel.dataset.open).toBe('false')
    expect(button).toHaveTextContent('Menú')
  })

  it('tocar algo del panel que no es un enlace lo deja abierto', () => {
    const { button, panel } = mount()
    button.click()
    panel.click()
    expect(panel.dataset.open).toBe('true')
  })

  it('el Tab no se atrapa, y con el menú cerrado Escape no hace nada', () => {
    const { button, links } = mount()
    links[0].focus()
    press('Escape')
    expect(document.activeElement).toBe(links[0])
    button.click()
    expect(press('Tab').defaultPrevented).toBe(false)
    press('a')
    expect(button).toHaveAttribute('aria-expanded', 'true')
  })

  it('sin botón o sin panel no hace nada', () => {
    document.body.innerHTML = '<a id="menu-toggle" href="#menu">Menú</a>'
    initMenu(document)
    expect(document.getElementById('menu-toggle')?.tagName).toBe('A')
    document.body.innerHTML = '<nav id="menu"></nav>'
    initMenu(document)
    expect((document.getElementById('menu') as HTMLElement).dataset.js).toBeUndefined()
  })

  it('es el único JavaScript del navegador (con legal.ts) y entre los dos pesan 3 KB o menos comprimidos', () => {
    const source = ['src/menu.ts', 'src/legal.ts'].map((file) => readFileSync(resolve(process.cwd(), file), 'utf8')).join('')
    expect(source).toContain("from './legal.ts'")
    expect(gzipSync(source).length).toBeLessThanOrEqual(3 * 1024)
  })
})
