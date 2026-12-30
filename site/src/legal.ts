// Los documentos legales en el navegador (spec 112). El HTML sale con todas las secciones abiertas; aquí, en pantallas angostas, se
// cierran de la tercera en adelante. Nunca queda escondido lo que se pide: el #ancla abre su sección y al imprimir salen todas.
// Lo importa menu.ts (un solo script); en una página sin documento no hace nada.

const NARROW = '(max-width: 51.25rem)' // hasta 820 px: antes del corte `tab:`

/** El elemento del documento que pide la dirección; un ancla mal escrita (`#%E0%A4%A`) no pide nada. */
function target(doc: Document, root: Element, hash: string): Element | null {
  try {
    const element = doc.getElementById(decodeURIComponent(hash.slice(1)))
    return element && root.contains(element) ? element : null
  } catch {
    return null
  }
}

/** Abre la sección del #ancla y vuelve a bajar: el navegador ya había bajado antes de que las de arriba se cerraran. */
function reveal(doc: Document, root: Element, hash: string) {
  const element = target(doc, root, hash)
  const section = element?.closest('details')
  if (!section) return
  section.open = true
  element!.scrollIntoView({ behavior: 'instant', block: 'start' })
}

/** «Abrir todas»: abre, se quita y, si tenía el foco, lo deja en la primera sección que estaba cerrada. */
function openFromButton(doc: Document, button: HTMLButtonElement, sections: HTMLDetailsElement[]) {
  const focused = doc.activeElement === button
  const first = sections.find((section) => !section.open) ?? sections[0]
  openAll(sections)
  button.hidden = true
  if (focused) first.querySelector('summary')?.focus()
}

const openAll = (sections: HTMLDetailsElement[]) => sections.forEach((section) => (section.open = true))

/** Solo al cargar: girar el teléfono no cierra lo que alguien está leyendo. */
function closeOnNarrow(win: Window, sections: HTMLDetailsElement[], button: HTMLButtonElement) {
  if (!win.matchMedia?.(NARROW).matches) return
  sections.slice(2).forEach((section) => (section.open = false))
  button.hidden = false
}

export function initLegal(doc: Document = document, win: Window = window) {
  const root = doc.querySelector('[data-legal]')
  if (!root) return
  const sections = [...root.querySelectorAll('details')]
  const button = root.querySelector<HTMLButtonElement>('[data-open-all]')!
  const show = () => reveal(doc, root, win.location.hash)

  closeOnNarrow(win, sections, button)
  show()
  win.addEventListener('hashchange', show)
  win.addEventListener('beforeprint', () => openAll(sections))
  root.addEventListener('click', (event) => {
    // La entrada cuya ancla ya está en la dirección no dispara `hashchange`.
    const link = (event.target as Element).closest('a')
    if (link && link.getAttribute('href') === win.location.hash) show()
  })
  button.addEventListener('click', () => openFromButton(doc, button, sections))
}
