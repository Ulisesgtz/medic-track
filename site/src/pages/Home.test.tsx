import { describe, expect, it } from 'vitest'
import { faqText, homeFaq } from '../../content/faq.ts'
import { FREE_PLAN, FULL_PLAN } from '../../content/plans.ts'
import { page, renderDoc } from '../test-utils.tsx'

const home = () => renderDoc(page('/'), { production: true }).doc

const text = (element: Element | null) => (element?.textContent ?? '').replace(/\s+/g, ' ').trim()
const links = (scope: Element | Document, label: string) => [...scope.querySelectorAll('a')].filter((link) => text(link) === label)
const hrefs = (scope: Element | Document, label: string) => links(scope, label).map((link) => link.getAttribute('href'))

describe('Home', () => {
  it('hay un solo H1, el del mock, igual al de la tabla de SEO', () => {
    const h1 = home().querySelectorAll('h1')
    expect(h1).toHaveLength(1)
    expect(text(h1[0])).toBe('Lo que dijo el pediatra, siempre a la mano')
    expect(text(h1[0])).toBe(page('/').h1)
  })

  it('las secciones van en el orden del mock, con sus ids y su H2', () => {
    const doc = home()
    expect([...doc.querySelectorAll('main > section')].map((section) => section.id)).toEqual(['', 'como', 'hijos', 'familia', 'privacidad', 'planes', 'preguntas', ''])
    expect([...doc.querySelectorAll('main h2')].map(text)).toEqual([
      'De la receta en papel al aviso en tu teléfono',
      'Cada hijo con su propia ficha',
      'Todos ven quién dio cada toma',
      'La app anota.El pediatra decide.',
      'Empieza gratis con 1 hijo',
      'Antes de crear tu cuenta',
      'La próxima receta ya tiene dónde quedarse',
    ])
  })

  it('los H3 son los pasos, la ficha de cada hijo, las cuatro promesas y los dos planes', () => {
    expect([...home().querySelectorAll('main h3')].map(text)).toEqual([
      '1.Foto de la receta',
      '2.Horario de tomas',
      '3.Aviso a la hora',
      'Mateo',
      'Sofía',
      'Leo',
      'Sin anuncios',
      'Sin venta de datos',
      'La receta se lee en tu teléfono',
      'Tú decides',
      FREE_PLAN.name,
      FULL_PLAN.name,
    ])
  })

  it('el hero: «Crear cuenta gratis» a la app y «Ver cómo funciona» a la sección', () => {
    const hero = home().querySelector('main > section') as Element
    expect(hrefs(hero, 'Crear cuenta gratis')).toEqual(['https://app.pedi-track.com/signup'])
    expect(hrefs(hero, 'Ver cómo funciona')).toEqual(['#como'])
    expect(text(hero)).toContain('La app para registrar los medicamentos y el historial médico de tus hijos')
    expect(text(hero)).toContain('Gratis para 1 hijo. Se instala en tu teléfono, sin tiendas.')
  })

  it('la sección de familia dice «Un expediente médico familiar» y lo que incluye el plan', () => {
    const family = home().querySelector('#familia') as Element
    expect(text(family)).toContain('Un expediente médico familiar: comparte a tus hijos con hasta 4 personas en total: papás, abuelos o niñera.')
    expect(family.querySelectorAll('li')).toHaveLength(3)
  })

  it('los planes salen de content/plans.ts, con sus precios, periodos y botones', () => {
    const plans = home().querySelector('#planes') as Element
    for (const value of [FREE_PLAN.price, FREE_PLAN.period, FULL_PLAN.price, 'al año, para toda la familia', ...FREE_PLAN.includes, ...FULL_PLAN.includes])
      expect(text(plans)).toContain(value)
    expect(hrefs(plans, 'Crear cuenta gratis')).toEqual(['https://app.pedi-track.com/signup'])
    expect(hrefs(plans, 'Ver el Plan completo')).toEqual(['/planes'])
  })

  it('las cuatro preguntas del mock salen de content/faq.ts tal cual, la primera abierta', () => {
    const details = [...home().querySelectorAll('#preguntas details')]
    expect(homeFaq().map((item) => item.id)).toEqual(['sustituye-al-pediatra', 'como-se-leen-las-recetas', 'cuantos-hijos', 'dejo-de-pagar'])
    expect(details.map((item) => text(item.querySelector('summary')))).toEqual(homeFaq().map((item) => item.question))
    expect(details.map((item) => text(item.querySelector('div')))).toEqual(homeFaq().map((item) => faqText(item.answer, 'app.pedi-track.com')))
    expect(details.map((item) => item.hasAttribute('open'))).toEqual([true, false, false, false])
  })

  it('los dibujos con texto propio son imágenes con descripción y los personajes son adorno', () => {
    const doc = home()
    const labels = [...doc.querySelectorAll('main [role="img"]')].map((element) => element.getAttribute('aria-label'))
    expect(labels).toEqual([
      'Pantalla de PediTrack con las tomas de hoy de Mateo',
      'Una familia de muñequitos en forma de cápsula junto a las marcas de estatura de la pared',
      'Receta escrita a mano',
    ])
    for (const figure of doc.querySelectorAll('[data-figure]')) expect(figure.closest('svg')?.getAttribute('aria-hidden')).toBe('true')
    expect(doc.querySelectorAll('img')).toHaveLength(0)
  })

  it('no carga nada de terceros: ni scripts, ni hojas, ni fuentes externas', () => {
    for (const element of home().querySelectorAll('[src], link[rel="stylesheet"], link[rel="preload"], link[rel="icon"]')) {
      const url = element.getAttribute('src') ?? element.getAttribute('href') ?? ''
      expect(url.startsWith('http'), url).toBe(false)
    }
  })
})
