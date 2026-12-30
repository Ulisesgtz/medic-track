import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { initLegal } from './legal.ts'

// Los documentos legales en el navegador (spec 112, R10).

const scrolled: string[] = []

function mount() {
  document.body.innerHTML = `
    <div data-legal>
      <nav aria-label="Contenido">
        <button type="button" data-open-all hidden>Abrir todas</button>
        <a href="#uno">Uno</a><a href="#tres">Tres</a>
      </nav>
      <article>
        ${['uno', 'dos', 'tres', 'cuatro'].map((id) => `<details id="${id}" open><summary>${id}</summary><p id="p-${id}">texto</p></details>`).join('')}
      </article>
    </div>
    <details id="fuera"><summary>fuera</summary></details>`
}

/** Una ventana con el ancho pedido y la dirección en `hash`. */
function fakeWindow(width: number, hash = '') {
  const target = new EventTarget() as EventTarget & { location: { hash: string }; matchMedia: (query: string) => { matches: boolean } }
  target.location = { hash }
  target.matchMedia = (query) => ({ matches: width <= Number(/max-width:\s*([\d.]+)rem/.exec(query)![1]) * 16 })
  return target as unknown as Window & { location: { hash: string } }
}

const open = () => [...document.querySelectorAll<HTMLDetailsElement>('[data-legal] details')].map((section) => section.open)
const button = () => document.querySelector<HTMLButtonElement>('[data-open-all]')!

beforeEach(() => {
  scrolled.length = 0
  Element.prototype.scrollIntoView = vi.fn(function (this: Element) {
    scrolled.push(this.id)
  })
  mount()
})
afterEach(() => {
  document.body.innerHTML = ''
})

describe('initLegal', () => {
  it('hasta 820 px cierra de la tercera en adelante y muestra «Abrir todas»', () => {
    initLegal(document, fakeWindow(820))
    expect(open()).toEqual([true, true, false, false])
    expect(button().hidden).toBe(false)
  })

  it('en pantallas anchas no toca nada', () => {
    initLegal(document, fakeWindow(821))
    expect(open()).toEqual([true, true, true, true])
    expect(button().hidden).toBe(true)
  })

  it('al llegar con #ancla abre esa sección y vuelve a bajar hasta ella', () => {
    initLegal(document, fakeWindow(390, '#cuatro'))
    expect(open()).toEqual([true, true, false, true])
    expect(scrolled).toEqual(['cuatro'])
  })

  it('un ancla dentro de una sección abre su sección', () => {
    initLegal(document, fakeWindow(390, '#p-tres'))
    expect(open()).toEqual([true, true, true, false])
    expect(scrolled).toEqual(['p-tres'])
  })

  it.each(['#no-existe', '#%E0%A4%A', '#fuera', '#'])('un ancla rara (%s) no truena ni abre nada', (hash) => {
    expect(() => initLegal(document, fakeWindow(390, hash))).not.toThrow()
    expect(open()).toEqual([true, true, false, false])
    expect(scrolled).toEqual([])
  })

  it('atiende hashchange', () => {
    const view = fakeWindow(390)
    initLegal(document, view)
    view.location.hash = '#tres'
    view.dispatchEvent(new Event('hashchange'))
    expect(open()).toEqual([true, true, true, false])
    expect(scrolled).toEqual(['tres'])
  })

  it('el clic en la entrada cuya ancla ya está en la dirección vuelve a abrir (no hay hashchange)', () => {
    initLegal(document, fakeWindow(390, '#tres'))
    const third = document.getElementById('tres') as HTMLDetailsElement
    third.open = false
    document.querySelector<HTMLAnchorElement>('a[href="#tres"]')!.click()
    expect(third.open).toBe(true)
  })

  it('el clic en otra entrada lo deja al hashchange, y un clic fuera de un enlace no hace nada', () => {
    initLegal(document, fakeWindow(390, '#tres'))
    scrolled.length = 0
    document.querySelector<HTMLAnchorElement>('a[href="#uno"]')!.click()
    document.querySelector<HTMLElement>('nav')!.click()
    expect(scrolled).toEqual([])
  })

  it('antes de imprimir abre todas', () => {
    const view = fakeWindow(390)
    initLegal(document, view)
    view.dispatchEvent(new Event('beforeprint'))
    expect(open()).toEqual([true, true, true, true])
  })

  it('«Abrir todas» abre todas, se oculta y deja el foco en la primera que estaba cerrada', () => {
    initLegal(document, fakeWindow(390))
    button().focus()
    button().click()
    expect(open()).toEqual([true, true, true, true])
    expect(button().hidden).toBe(true)
    expect(document.activeElement).toBe(document.querySelector('#tres summary'))
  })

  it('si el botón no tenía el foco, no lo mueve; y con todo abierto el foco va a la primera', () => {
    initLegal(document, fakeWindow(390))
    button().click()
    expect(document.activeElement).toBe(document.body)
    mount()
    initLegal(document, fakeWindow(390, '#tres'))
    document.querySelectorAll<HTMLDetailsElement>('details').forEach((section) => (section.open = true))
    button().focus()
    button().click()
    expect(document.activeElement).toBe(document.querySelector('#uno summary'))
  })

  it('sin documento legal en la página no hace nada, y sin matchMedia no cierra', () => {
    const view = fakeWindow(390, '#tres')
    document.body.innerHTML = '<details id="tres" open><summary>x</summary></details>'
    initLegal(document, view)
    view.dispatchEvent(new Event('beforeprint'))
    expect(scrolled).toEqual([])
    mount()
    const bare = fakeWindow(390) as unknown as { matchMedia?: unknown }
    delete bare.matchMedia
    initLegal(document, bare as unknown as Window)
    expect(open()).toEqual([true, true, true, true])
  })
})
