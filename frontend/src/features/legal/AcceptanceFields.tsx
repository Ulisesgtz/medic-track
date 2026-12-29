import { useId, type MouseEvent } from 'react'
import { errorClass } from '../../shared/ui/formStyles'
import { Notice } from '../../shared/ui/Notice'
import { Bar } from '../../shared/ui/skeleton/SkeletonShapes'
import { CONSENT_KEYS, splitLinks, type ConsentKey } from './acceptance'
import { DocumentLink } from './LegalLinks'
import { LEGAL } from './legalText'
import { useLegalDialog } from './useLegalDialog'
import type { Acceptance } from './useAcceptance'
import type { LegalDocumentName } from './api'

const texts = LEGAL.fields

interface RowProps {
  name: ConsentKey
  sentence: string
  acceptance: Acceptance
  onOpen: (document: LegalDocumentName, from: HTMLElement) => void
}

/** The whole row ticks the box, except its links. */
function ConsentRow({ name, sentence, acceptance, onOpen }: RowProps) {
  const id = useId()
  const checked = acceptance.checks[name]
  const missing = acceptance.showMissing && !checked

  function toggle(event: MouseEvent<HTMLDivElement>) {
    if ((event.target as Element).closest('a, input')) return
    acceptance.set(name, !checked)
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex min-h-11 cursor-pointer items-start gap-3 py-2" onClick={toggle}>
        <input
          type="checkbox"
          ref={acceptance.register(name)}
          checked={checked}
          onChange={(e) => acceptance.set(name, e.target.checked)}
          aria-labelledby={`${id}-text`}
          aria-describedby={missing ? `${id}-error` : undefined}
          aria-invalid={missing || undefined}
          className="mt-0.5 h-6 w-6 flex-none cursor-pointer accent-action"
        />
        <span id={`${id}-text`} className="min-w-0 text-[15px] leading-relaxed text-body [overflow-wrap:anywhere]">
          {splitLinks(sentence).map((part, i) =>
            typeof part === 'string' ? (
              part
            ) : (
              <DocumentLink key={i} document={part.document} onOpen={onOpen}>
                {part.text}
              </DocumentLink>
            ),
          )}
        </span>
      </div>
      {missing && (
        <p id={`${id}-error`} className={`pl-9 ${errorClass}`}>
          {texts.missing}
        </p>
      )}
    </div>
  )
}

/** Three rows as tall as the loaded ones, so the button below does not move (spec 110). */
function Placeholder() {
  return (
    <div role="status" aria-label={texts.loading} className="flex flex-col gap-2">
      {['h-12', 'h-24', 'h-[72px]'].map((height) => (
        <div key={height} className={`flex items-start gap-3 py-2 ${height}`}>
          <Bar className="h-6 w-6 flex-none" />
          <Bar className="h-4 flex-1" />
        </div>
      ))}
    </div>
  )
}

/** The three boxes of specs/111 (ui.md §1), the same piece everywhere an account is created. Right above the button. */
export function AcceptanceFields({ acceptance, hideTitle = false }: { acceptance: Acceptance; hideTitle?: boolean }) {
  const { current, failed, changed } = acceptance
  const { show, dialog } = useLegalDialog(current && { terms: current.terms.version, privacy: current.privacy.version })

  return (
    <fieldset className="flex min-w-0 flex-col gap-2 text-left">
      {/* Where the heading doesn't apply (the acceptance request) the group keeps a name for screen readers. */}
      <legend className={hideTitle ? 'sr-only' : 'mb-2 text-base font-extrabold text-ink'}>
        {hideTitle ? texts.groupName : texts.title}
      </legend>
      {changed && <Notice tone="info">{texts.changed}</Notice>}
      {current ? (
        CONSENT_KEYS.map((name) => (
          <ConsentRow key={name} name={name} sentence={current.consent[name]} acceptance={acceptance} onOpen={show} />
        ))
      ) : failed ? (
        <div className="flex flex-col items-start gap-3">
          <Notice tone="error">{texts.failed}</Notice>
          <button
            type="button"
            onClick={acceptance.retry}
            className="min-h-11 cursor-pointer rounded-xl border-2 border-action px-5 text-[15px] font-extrabold text-action hover:bg-hint"
          >
            {texts.retry}
          </button>
        </div>
      ) : (
        <Placeholder />
      )}
      {dialog}
    </fieldset>
  )
}
