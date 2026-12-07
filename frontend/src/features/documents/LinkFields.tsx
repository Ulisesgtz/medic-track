import { parseLink } from '../../shared/links/safeLink'
import { MAX_LINKS, type LinkValue } from './documentForm'
import { DOCS, counterLine } from './documentText'

interface LinkFieldsProps {
  links: LinkValue[]
  onChange: (links: LinkValue[]) => void
  /** The error of each link by its position (the server's and the form's own). */
  errors?: Record<number, string>
  /** When set, adding is not allowed (the plan): «Agregar liga» calls this instead. */
  onBlocked?: () => void
}

const input =
  'min-h-12 w-full min-w-0 rounded-[14px] border-[1.5px] bg-surface px-4 text-[17px] text-ink focus:border-2 focus:border-ink focus:outline-none'
const addButton =
  'inline-flex min-h-11 cursor-pointer items-center justify-center self-start rounded-2xl border-2 border-action px-4 text-[15px] font-extrabold text-action hover:bg-hint disabled:cursor-not-allowed disabled:border-disabled-edge disabled:text-disabled'

/**
 * The links of a document in the form (specs/103 US2, state D2): «Ligas N de 5», a link and an optional name each, the real domain
 * under a valid one («Se abre en: …»), the error in red under an invalid one and the fixed notice that PediTrack does not review what
 * is behind it. Nothing is requested: a link is only checked for its shape (`parseLink`, the server's `CheckLink`).
 */
export function LinkFields({ links, onChange, errors = {}, onBlocked }: LinkFieldsProps) {
  const set = (i: number, patch: Partial<LinkValue>) => onChange(links.map((l, j) => (j === i ? { ...l, ...patch } : l)))
  return (
    <div className="flex flex-col gap-3">
      <span className="text-[15px] font-extrabold text-ink">{counterLine('Ligas', links.length, MAX_LINKS)}</span>
      <p className="text-[13px] leading-normal text-body">{DOCS.linkNotice}</p>
      <ul className="flex flex-col gap-3">
        {links.map((l, i) => (
          <LinkField key={i} index={i} value={l} error={errors[i]} onChange={(p) => set(i, p)} onRemove={() => onChange(links.filter((_, j) => j !== i))} />
        ))}
      </ul>
      <button type="button" disabled={links.length >= MAX_LINKS} onClick={() => (onBlocked ? onBlocked() : onChange([...links, { url: '', name: '' }]))} className={addButton}>
        Agregar liga
      </button>
    </div>
  )
}

interface LinkFieldProps {
  index: number
  value: LinkValue
  error?: string
  onChange: (patch: Partial<LinkValue>) => void
  onRemove: () => void
}

function LinkField({ index, value, error, onChange, onRemove }: LinkFieldProps) {
  const n = index + 1
  const parsed = value.url.trim() === '' ? null : parseLink(value.url)
  const errorId = `link-error-${index}`
  return (
    <li className="flex flex-col gap-2 rounded-2xl bg-surface p-3 shadow-[0_8px_20px_rgba(4,37,43,0.07)]">
      <label className="flex flex-col gap-1.5 text-[14px] font-bold text-ink">
        {`Liga ${n}`}
        <input
          type="text"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={value.url}
          onChange={(e) => onChange({ url: e.target.value })}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={`${input} ${error ? 'border-error' : 'border-field-edge'}`}
        />
      </label>
      {parsed?.ok && !error && <p className="text-[13px] font-semibold text-body">{DOCS.domain(parsed.host)}</p>}
      {error && (
        <p id={errorId} role="alert" className="flex items-start gap-1.5 text-[14px] leading-[1.4] font-semibold text-error">
          <span aria-hidden="true" className="mt-px flex size-[18px] flex-none items-center justify-center rounded-full bg-error text-[12px] font-black text-white">
            !
          </span>
          {error}
        </p>
      )}
      <label className="flex flex-col gap-1.5 text-[14px] font-bold text-ink">
        {`Nombre de la liga ${n} (opcional)`}
        <input type="text" value={value.name} maxLength={120} onChange={(e) => onChange({ name: e.target.value })} className={`${input} border-field-edge`} />
      </label>
      <button type="button" onClick={onRemove} aria-label={`Quitar la liga ${n}`} className="min-h-11 cursor-pointer self-start px-1 text-[14px] font-extrabold text-error hover:underline">
        Quitar
      </button>
    </li>
  )
}
