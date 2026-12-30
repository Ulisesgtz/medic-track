import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { lexer, type Token, type Tokens } from 'marked'
import { parseLegal } from './legal.ts'
import { anchorId, createMarked } from './markdown.ts'

// «Privacidad y seguridad» (spec 112; referencia/Privacidad*) no es un documento corrido: cada sección tiene su forma. Todo el texto sale
// de legal/privacidad-y-seguridad.md; si el archivo cambia de forma, el armado falla en vez de publicar la página a medias.

const FILE = 'legal/privacidad-y-seguridad.md'

const TITLES = {
  does: 'Lo que sí hacemos',
  never: 'Lo que nunca hacemos',
  protects: 'Cómo protegemos tu información',
  providers: 'Quién nos ayuda a dar el servicio',
  rights: 'Tus derechos',
}

type Key = keyof typeof TITLES

export interface Point {
  title: string
  /** La explicación como HTML (con sus enlaces), o vacía. */
  html: string
}

export interface PrivacyContent {
  introHtml: string
  titles: Record<Key, { id: string; title: string }>
  does: Point[]
  never: Point[]
  protects: Point[]
  providers: { before: string[]; rows: Array<[string, string]>; after: string[] }
  rights: { html: string; email: string }
}

function fail(problem: string): never {
  throw new Error(`${FILE}: ${problem}`)
}

const marked = createMarked('legal')
const inline = (markdown: string): string => marked.parseInline(markdown) as string

/** Los bloques de cada «##», en el orden del archivo. */
function groupByHeading(markdown: string): Map<string, Token[]> {
  const groups = new Map<string, Token[]>()
  let current: Token[] | undefined
  for (const token of lexer(markdown)) {
    if (token.type === 'heading' && token.depth === 2) groups.set((token as Tokens.Heading).text, (current = []))
    else if (token.type !== 'space') current?.push(token)
  }
  return groups
}

function checkTitles(found: string[]) {
  const expected = Object.values(TITLES)
  for (const title of expected) if (!found.includes(title)) fail(`falta la sección «${title}»`)
  for (const title of found) if (!expected.includes(title)) fail(`sobra la sección «${title}»`)
  if (found.join() !== expected.join()) fail('las secciones están en otro orden')
}

/** `**Negritas**: resto.` es un título sin su punto y una explicación con mayúscula inicial. */
function promise(item: string, section: string): Point {
  const match = /^\*\*([\s\S]+?)\*\*([\s\S]*)$/.exec(item)
  if (!match) fail(`en «${section}», «${item.slice(0, 40)}» no empieza con negritas`)
  const rest = match[2].replace(/^[\s,.:]+/, '').replace(/^\p{Ll}/u, (letter) => letter.toUpperCase())
  return { title: match[1].replace(/\s+/g, ' ').replace(/[.:]$/, ''), html: inline(rest) }
}

function promises(tokens: Token[], section: string): Point[] {
  const list = tokens.find((token): token is Tokens.List => token.type === 'list')
  if (!list) fail(`en «${section}» falta la lista`)
  if (tokens.length > 1) fail(`en «${section}» sobra texto junto a la lista`)
  return list.items.map((item) => promise(item.text, section))
}

function providers(tokens: Token[]): PrivacyContent['providers'] {
  const at = tokens.findIndex((token) => token.type === 'table')
  if (at < 0) fail(`en «${TITLES.providers}» falta la tabla`)
  const table = tokens[at] as Tokens.Table
  if (table.header.length !== 2) fail('la tabla de proveedores debe tener dos columnas')
  const paragraphs = (group: Token[]) =>
    group.map((token) => (token.type === 'paragraph' ? inline(token.text) : fail(`en «${TITLES.providers}» solo caben párrafos y la tabla`)))
  return {
    before: paragraphs(tokens.slice(0, at)),
    rows: table.rows.map(([who, why]) => [inline(who.text), inline(why.text)]),
    after: paragraphs(tokens.slice(at + 1)),
  }
}

/** El párrafo termina «… escríbenos a **correo**.»: el correo pasa a ser el botón. «¿Dudas?», si está, debe dar el mismo. */
function rights(tokens: Token[]): PrivacyContent['rights'] {
  const [main, doubts, ...rest] = tokens.map((token) => (token.type === 'paragraph' ? token.raw.trim() : ''))
  const match = /^([\s\S]*?)\s+a\s+\*\*([^*\s]+@[^*\s]+)\*\*\.$/.exec(main ?? '')
  if (!match) fail(`«${TITLES.rights}» debe terminar con «a **el correo**.»`)
  const email = match[2]
  if (doubts !== undefined && !(doubts.startsWith('¿Dudas?') && doubts.includes(`**${email}**`))) {
    fail(`en «${TITLES.rights}» solo cabe además «¿Dudas?» con el mismo correo (${email})`)
  }
  if (rest.length > 0) fail(`en «${TITLES.rights}» sobra texto`)
  return { html: `${inline(match[1].replace(/\*\*/g, ''))}.`, email }
}

/** Función pura: la prueba le pasa el documento con un cambio de forma. */
export function parsePrivacy(markdown: string): PrivacyContent {
  const groups = groupByHeading(markdown)
  checkTitles([...groups.keys()])
  const block = (key: Key) => groups.get(TITLES[key])!
  const titles = Object.fromEntries(Object.entries(TITLES).map(([key, title]) => [key, { id: anchorId(title), title }])) as PrivacyContent['titles']
  return {
    introHtml: parseLegal(markdown).introHtml,
    titles,
    does: promises(block('does'), TITLES.does),
    never: promises(block('never'), TITLES.never),
    protects: promises(block('protects'), TITLES.protects),
    providers: providers(block('providers')),
    rights: rights(block('rights')),
  }
}

export function readPrivacy(file: string = resolve(import.meta.dirname, '..', '..', '..', FILE)): PrivacyContent {
  return parsePrivacy(readFileSync(file, 'utf8'))
}
