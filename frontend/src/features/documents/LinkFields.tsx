import { useState } from 'react'
import { parseLink } from '../../shared/links/safeLink'
import { PlusIcon } from './DocTypeIcon'
import { LinkTile } from './FileTile'
import { MAX_LINKS, type LinkValue } from './documentForm'
import { DOCS, countOf } from './documentText'
import { button, quitar } from './FileAttachments'

interface LinkFieldsProps {
  links: LinkValue[]
  onChange: (links: LinkValue[]) => void
  /** The error of each link by its position (the server's and the form's own). */
  errors?: Record<number, string>
  /** When set, adding is not allowed (the plan): «Agregar liga» calls this instead. */
  onBlocked?: () => void
}

const input =
  'min-h-12 w-full min-w-0 rounded-[14px] border-[1.5px] bg-surface px-3.5 text-[16px] font-medium text-ink placeholder:text-placeholder focus:border-2 focus:border-ink focus:outline-none'
const labelClass = 'text-[13px] leading-[normal] font-bold text-ink'
const dashed =
  'inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 self-start rounded-[14px] border-2 border-dashed border-hint-border bg-transparent px-[18px] text-[15px] font-extrabold text-action hover:bg-hint disabled:cursor-not-allowed disabled:opacity-60'

function ErrorLine({ id, text }: { id: string; text: string }) {
  return (
    <p
      id={id}
      role="alert"
      className="flex items-start gap-1.5 text-[14px] leading-[1.4] font-semibold text-error"
    >
      <span
        aria-hidden="true"
        className="mt-px flex size-[18px] flex-none items-center justify-center rounded-full bg-error text-[12px] font-black text-on-error"
      >
        !
      </span>
      {text}
    </p>
  )
}

/** «Se abre en: dominio» with the domain in bold, as the mock writes it. */
function Domain({ host, className }: { host: string; className: string }) {
  const [lead, tail] = DOCS.domain(host).split(host)
  return (
    <span className={className}>
      {lead}
      <strong className="font-bold text-ink">{host}</strong>
      {tail}
    </span>
  )
}

/** The position, in the whole list, of the n-th link that has no id (-1 → null: it is gone). */
function unsavedIndex(links: LinkValue[], n: number): number | null {
  let seen = 0
  for (let i = 0; i < links.length; i++) {
    if (links[i].id) continue
    if (seen === n) return i
    seen++
  }
  return null
}

/**
 * The links of a document in the form (specs/103 US2, state D2), as the mock draws them: «Ligas · N de 5»; the ones already added are
 * rows (name, «Se abre en: dominio» and «Quitar»); «Agregar liga» opens a card with «Dirección de la liga» (the real domain appears
 * as soon as it passes `parseLink`) and «Nombre (opcional)», closed with «Agregar liga» or «Cancelar». A link still open when the
 * form is saved is checked like any other. Nothing is requested: a link is only checked for its shape (the server's `CheckLink`).
 */
export function LinkFields({ links, onChange, errors = {}, onBlocked }: LinkFieldsProps) {
  // The open draft is told apart by its place among the links that are not saved yet (they have no id), not by its position in the
  // whole list: a saved link that arrives above it (a reconciliation) or leaves must not change which one is the draft.
  const [draft, setDraft] = useState<number | null>(null)
  const [draftError, setDraftError] = useState<string | null>(null)
  const open = draft === null ? null : unsavedIndex(links, draft)
  const set = (i: number, patch: Partial<LinkValue>) =>
    onChange(links.map((l, j) => (j === i ? { ...l, ...patch } : l)))
  const start = () => {
    if (onBlocked) return onBlocked()
    setDraftError(null)
    setDraft(links.filter((l) => !l.id).length)
    onChange([...links, { url: '', name: '' }])
  }
  // A link taken out above the open draft moves the draft one place up among the unsaved ones: it has to stay the open one.
  const remove = (i: number) => {
    if (draft !== null && !links[i].id && links.slice(0, i).filter((l) => !l.id).length < draft) setDraft(draft - 1)
    onChange(links.filter((_, j) => j !== i))
  }
  const cancel = () => {
    onChange(links.filter((_, j) => j !== open))
    setDraft(null)
    setDraftError(null)
  }
  const commit = () => {
    const url = open === null ? '' : links[open].url
    if (!parseLink(url).ok) return setDraftError(DOCS.linkInvalid)
    setDraft(null)
    setDraftError(null)
  }
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[18px] leading-[normal] font-black tracking-[-0.02em] text-ink">
          Ligas
        </h2>
        <span className="text-[13px] leading-[normal] font-bold text-muted">
          {countOf(links.length - (open !== null ? 1 : 0), MAX_LINKS)}
        </span>
      </div>
      {links.length > 0 && (
        <ul className="flex flex-col gap-2.5">
          {links.map((l, i) =>
            i === open ? (
              <li
                key={i}
                className="flex flex-col gap-3 rounded-2xl border-[1.5px] border-hint-border bg-hint p-3.5"
              >
                <LinkDraft
                  index={i}
                  value={l}
                  error={draftError ?? errors[i]}
                  onChange={(p) => set(i, p)}
                  onCommit={commit}
                  onCancel={cancel}
                />
              </li>
            ) : (
              <LinkItem
                key={i}
                index={i}
                value={l}
                error={errors[i]}
                onRemove={() => remove(i)}
              />
            ),
          )}
        </ul>
      )}
      {open === null && links.length < MAX_LINKS && (
        <button type="button" onClick={start} className={dashed}>
          <PlusIcon />
          Agregar liga
        </button>
      )}
      <p className="text-[13px] leading-normal text-muted">{DOCS.linkNotice}</p>
    </div>
  )
}

interface DraftProps {
  index: number
  value: LinkValue
  error?: string
  onChange: (patch: Partial<LinkValue>) => void
  onCommit: () => void
  onCancel: () => void
}

function LinkDraft({ index, value, error, onChange, onCommit, onCancel }: DraftProps) {
  const n = index + 1
  const parsed = value.url.trim() === '' ? null : parseLink(value.url)
  const errorId = `link-error-${index}`
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <span className={labelClass}>{DOCS.linkAddress}</span>
        <input
          type="text"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="https://"
          value={value.url}
          onChange={(e) => onChange({ url: e.target.value })}
          aria-label={`Liga ${n}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={`${input} ${error ? 'border-error' : 'border-field-edge'}`}
        />
        {error && <ErrorLine id={errorId} text={error} />}
      </div>
      {parsed?.ok && !error && (
        <Domain host={parsed.host} className="text-[14px] leading-[normal] text-body" />
      )}
      <div className="flex flex-col gap-1.5">
        <span className={labelClass}>
          {DOCS.linkName} <span className="font-semibold text-muted">{DOCS.optional}</span>
        </span>
        <input
          type="text"
          aria-label={`Nombre de la liga ${n} (opcional)`}
          placeholder="Visor del hospital"
          value={value.name}
          maxLength={120}
          onChange={(e) => onChange({ name: e.target.value })}
          className={`${input} border-field-edge`}
        />
      </div>
      <div className="flex gap-2.5">
        <button type="button" onClick={onCommit} className={button}>
          Agregar liga
        </button>
        <button type="button" onClick={onCancel} className={quitar}>
          Cancelar
        </button>
      </div>
    </>
  )
}

function LinkItem({
  index,
  value,
  error,
  onRemove,
}: {
  index: number
  value: LinkValue
  error?: string
  onRemove: () => void
}) {
  const parsed = parseLink(value.url)
  const n = index + 1
  return (
    <li className="flex flex-col gap-1.5">
      <div className="flex min-h-[60px] items-center gap-3 border-t border-hint-edge py-1.5">
        <LinkTile small />
        <span className="flex min-w-0 flex-1 flex-col gap-px">
          <span className="text-[15px] leading-[normal] font-extrabold break-words text-ink">
            {value.name.trim() || (parsed.ok ? parsed.host : value.url)}
          </span>
          {parsed.ok && (
            <Domain host={parsed.host} className="text-[13px] leading-[normal] text-body" />
          )}
        </span>
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Quitar la liga ${n}`}
          className={quitar}
        >
          Quitar
        </button>
      </div>
      {error && <ErrorLine id={`link-error-${index}`} text={error} />}
    </li>
  )
}
