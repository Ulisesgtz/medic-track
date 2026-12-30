import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parsePrivacy, readPrivacy } from './privacy.ts'

const FILE = 'legal/privacidad-y-seguridad.md'
const SOURCE = readFileSync(resolve(import.meta.dirname, '..', '..', '..', FILE), 'utf8').replace(/\r\n/g, '\n')
const plain = (html: string) => new DOMParser().parseFromString(html, 'text/html').body.textContent?.replace(/\s+/g, ' ').trim() ?? ''

describe('parsePrivacy con el documento del repositorio', () => {
  const doc = readPrivacy()

  it('conserva los id de las cinco secciones', () => {
    expect(Object.values(doc.titles).map((section) => section.id)).toEqual([
      'lo-que-si-hacemos',
      'lo-que-nunca-hacemos',
      'como-protegemos-tu-informacion',
      'quien-nos-ayuda-a-dar-el-servicio',
      'tus-derechos',
    ])
  })

  it('las negritas son el título (sin punto ni dos puntos) y el resto la explicación, con mayúscula inicial', () => {
    expect(doc.does).toHaveLength(8)
    expect(doc.does[0].title).toBe('Usamos tus datos solo para que la app funcione')
    expect(plain(doc.does[0].html)).toMatch(/^Mostrarte tus consultas/)
    expect(doc.does[1].title).toBe('La receta se lee en tu teléfono')
    expect(plain(doc.never[0].html)).toBe('A nadie.')
    expect(plain(doc.never[1].html)).toBe('Ni usamos tu información para publicidad.')
    expect(doc.never[2]).toEqual({ title: 'No mandamos tus recetas a servicios de inteligencia artificial para leerlas', html: '' })
    expect(doc.protects[0]).toEqual({ title: 'Conexión cifrada', html: 'Entre tu teléfono y nuestros servidores (HTTPS).' })
    expect(plain(doc.protects[2].html)).toBe('Tampoco quedan en nuestros registros técnicos de errores.')
  })

  it('conserva los enlaces y los corchetes', () => {
    expect(doc.never[4].html).toContain('href="https://clerk.com"')
    expect(plain(doc.protects[3].html)).toContain('[Publicar cuando el almacenamiento cifrado')
    expect(doc.providers.after.join('')).toContain('href="/aviso-de-privacidad"')
  })

  it('los proveedores salen en sus dos columnas, con la fila entre corchetes', () => {
    expect(doc.providers.rows).toHaveLength(7)
    expect(doc.providers.rows.at(-1)).toEqual(['[Better Stack]', '[Vigilar que el servicio esté disponible; no recibe datos de salud]'])
    expect(doc.providers.before).toHaveLength(1)
    expect(doc.providers.after).toHaveLength(2)
  })

  it('«Tus derechos» termina en «escríbenos.» y el correo sale del documento', () => {
    expect(doc.rights.email).toBe('privacidad@pedi-track.com')
    expect(plain(doc.rights.html)).toMatch(/^Puedes acceder, corregir.*Para todo lo demás escríbenos\.$/)
  })

  it('la tabla de proveedores puede abrir su sección, sin párrafo antes', () => {
    const source = SOURCE.replace(/(## Quién nos ayuda[^\n]*\n\n)[^|]*(?=\|)/, '$1')
    expect(source).not.toBe(SOURCE)
    expect(parsePrivacy(source).providers).toMatchObject({ before: [], rows: parsePrivacy(SOURCE).providers.rows })
  })

  it('sin la línea «¿Dudas?» también vale', () => {
    expect(parsePrivacy(SOURCE.replace(/\n¿Dudas\?.*\n/, '\n')).rights.email).toBe('privacidad@pedi-track.com')
  })
})

describe('parsePrivacy con un documento que cambió de forma', () => {
  it.each([
    ['falta una sección', SOURCE.replace('## Lo que nunca hacemos', '## Otra cosa'), 'falta la sección «Lo que nunca hacemos»'],
    ['sobra una sección', `${SOURCE}\n## Nueva\n\nTexto.\n`, 'sobra la sección «Nueva»'],
    ['un punto sin negritas', SOURCE.replace('- **No mostramos anuncios**', '- No mostramos anuncios'), '«No mostramos anuncios'],
    ['una lista que ya no está', SOURCE.replace(/## Cómo protegemos tu información[\s\S]*?(?=## Quién)/, '## Cómo protegemos tu información\n\nTexto.\n\n'), 'falta la lista'],
    ['sin tabla', SOURCE.replace(/^\|.*\n/gm, ''), 'falta la tabla'],
    ['tres columnas', SOURCE.replace('| Proveedor | Para qué |', '| Proveedor | Para qué | Dónde |').replace('|---|---|', '|---|---|---|'), 'dos columnas'],
    ['sin el correo al final', SOURCE.replace('escríbenos a\n**privacidad@pedi-track.com**.', 'escríbenos.'), 'correo'],
    ['secciones en otro orden', SOURCE.replace('## Lo que sí hacemos', '## X').replace('## Lo que nunca hacemos', '## Lo que sí hacemos').replace('## X', '## Lo que nunca hacemos'), 'otro orden'],
    ['un párrafo de más junto a una lista', SOURCE.replace('## Lo que nunca hacemos', 'Un párrafo nuevo.\n\n## Lo que nunca hacemos'), 'sobra texto'],
    ['un párrafo de más en «Tus derechos»', `${SOURCE}\nOtro párrafo.\n`, '«Tus derechos»'],
    ['otro correo en «¿Dudas?»', SOURCE.replace('¿Dudas? Escríbenos a **privacidad@', '¿Dudas? Escríbenos a **otro@'), '¿Dudas?'],
  ])('%s: falla diciendo el archivo y qué pasa', (_, source, message) => {
    expect(source).not.toBe(SOURCE)
    expect(() => parsePrivacy(source)).toThrow(FILE)
    expect(() => parsePrivacy(source)).toThrow(message)
  })
})
