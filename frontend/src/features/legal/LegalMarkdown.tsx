import { createElement, Fragment, type ReactNode } from 'react'
import { lexer, type Token, type Tokens } from 'marked'
import { Link } from 'react-router-dom'
import type { LegalDocumentName } from './api'
import { documentFromPath } from './paths'

// specs/111 (research R8): the server's Markdown as React elements. Nothing is inserted as HTML: what the lexer calls HTML is painted
// as the text it is. Only this file (and what loads it on demand) brings `marked` into the app.

interface Options {
  /** Inside a window: a link to the other document swaps it instead of leaving the screen. */
  onOpenDocument?: (name: LegalDocumentName) => void
  headingOffset?: number
}

const LINK = 'font-bold text-action underline [overflow-wrap:anywhere]'
const TEXT = 'text-base leading-[1.6] text-body'
const LIST = 'flex flex-col gap-1.5 pl-[22px]'
const HEADINGS: Record<number, string> = { 2: 'mt-4 text-xl font-black text-ink', 3: 'mt-2 text-lg font-extrabold text-ink' }

type LinkKind = 'internal' | 'external' | 'mail' | 'none'

/** Only these become links; anything else (`javascript:`, `//host`, `/\host`, a file name) stays as plain text. */
function linkKind(href: string): LinkKind {
  if (/^https?:\/\//i.test(href)) return 'external'
  if (/^mailto:/i.test(href)) return 'mail'
  return /^\/(?![/\\])/.test(href) ? 'internal' : 'none'
}

function anchor(href: string, children: ReactNode, key: number, { onOpenDocument }: Options): ReactNode {
  const kind = linkKind(href)
  if (kind === 'none') return <Fragment key={key}>{children}</Fragment>
  if (kind === 'mail') return <a key={key} href={href} className={LINK}>{children}</a>
  const name = documentFromPath(href)
  if (kind === 'internal' && !onOpenDocument) return <Link key={key} to={href} className={LINK}>{children}</Link>
  if (kind === 'internal' && onOpenDocument && name) {
    return (
      <a key={key} href={href} className={LINK} onClick={(e) => { e.preventDefault(); onOpenDocument(name) }}>
        {children}
      </a>
    )
  }
  return <a key={key} href={href} target="_blank" rel="noreferrer" className={LINK}>{children}</a>
}

const inline = (tokens: Token[] | undefined, options: Options): ReactNode[] => (tokens ?? []).map((token, key) => node(token, key, options))

function listNode({ ordered, start, items }: Tokens.List, key: number, options: Options): ReactNode {
  const children = items.map((item, i) => (
    <li key={i} className={TEXT}>
      {inline(item.tokens, options)}
    </li>
  ))
  return ordered ? (
    <ol key={key} start={Number(start) || 1} className={`${LIST} list-decimal`}>{children}</ol>
  ) : (
    <ul key={key} className={`${LIST} list-disc`}>{children}</ul>
  )
}

/** A table does not fit on a phone: each row is a line, as on the site. */
function tableNode({ rows }: Tokens.Table, key: number, options: Options): ReactNode {
  return (
    <ul key={key} className={`${LIST} list-disc`}>
      {rows.map((row, i) => (
        <li key={i} className={TEXT}>
          {row.map((cell, j) => (
            <Fragment key={j}>
              {j > 0 && ' — '}
              {inline(cell.tokens, options)}
            </Fragment>
          ))}
        </li>
      ))}
    </ul>
  )
}

type Draw = (token: Tokens.Generic, key: number, options: Options) => ReactNode

const DRAW: Record<string, Draw> = {
  space: () => null,
  heading: (t, key, o) => {
    const level = Math.min(t.depth + (o.headingOffset ?? 0), 6)
    return createElement(`h${level}`, { key, className: HEADINGS[t.depth] ?? HEADINGS[3] }, inline(t.tokens, o))
  },
  paragraph: (t, key, o) => <p key={key} className={TEXT}>{inline(t.tokens, o)}</p>,
  text: (t, key, o) => <Fragment key={key}>{t.tokens ? inline(t.tokens, o) : t.text}</Fragment>,
  list: (t, key, o) => listNode(t as Tokens.List, key, o),
  table: (t, key, o) => tableNode(t as Tokens.Table, key, o),
  blockquote: (t, key, o) => <blockquote key={key} className="border-l-4 border-hint-border pl-4">{inline(t.tokens, o)}</blockquote>,
  hr: (_t, key) => <hr key={key} className="border-hint-edge" />,
  br: (_t, key) => <br key={key} />,
  strong: (t, key, o) => <strong key={key} className="font-bold text-ink">{inline(t.tokens, o)}</strong>,
  em: (t, key, o) => <em key={key}>{inline(t.tokens, o)}</em>,
  del: (t, key, o) => <del key={key}>{inline(t.tokens, o)}</del>,
  codespan: (t, key) => <code key={key}>{t.text}</code>,
  escape: (t, key) => <Fragment key={key}>{t.text}</Fragment>,
  image: (t, key) => <Fragment key={key}>{t.text}</Fragment>,
  link: (t, key, o) => anchor(t.href, inline(t.tokens, o), key, o),
}

/** A token with no drawing of its own (raw HTML above all) is painted as written. */
function node(token: Token, key: number, options: Options): ReactNode {
  const draw = DRAW[token.type]
  return draw ? draw(token as Tokens.Generic, key, options) : <Fragment key={key}>{token.raw}</Fragment>
}

export function LegalMarkdown({ markdown, ...options }: Options & { markdown: string }) {
  return <div className="flex flex-col gap-3 [overflow-wrap:break-word]">{inline(lexer(markdown), options)}</div>
}
