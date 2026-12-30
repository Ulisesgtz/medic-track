// El único JavaScript del navegador (spec 080, R2; spec 112, R9). Mejora el botón «Menú»: sin él, «#menu» abre el panel con
// :target; con él el enlace pasa a ser un botón «Menú» / «Cerrar». El panel se despliega en su lugar, sin tapar la página.

import { initLegal } from './legal.ts'

export function initMenu(doc: Document = document): void {
  const link = doc.getElementById('menu-toggle')
  const panel = doc.getElementById('menu')
  if (!link || !panel) return

  const button = doc.createElement('button')
  button.type = 'button'
  button.id = link.id
  button.className = link.className
  button.setAttribute('aria-controls', 'menu')
  link.replaceWith(button)
  panel.dataset.js = 'true'

  const set = (open: boolean) => {
    panel.dataset.open = String(open)
    button.setAttribute('aria-expanded', String(open))
    button.textContent = open ? 'Cerrar' : 'Menú'
  }

  set(false)
  button.addEventListener('click', () => set(panel.dataset.open !== 'true'))
  panel.addEventListener('click', (event) => {
    if ((event.target as HTMLElement).closest('a[href]')) set(false)
  })
  doc.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || panel.dataset.open !== 'true') return
    set(false)
    button.focus()
  })
}

initMenu()
initLegal()
