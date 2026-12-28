import { SCREEN_NEEDS_CONNECTION } from '../../shared/offline/offlineText'
import { Notice } from '../../shared/ui/Notice'
import { Bar } from '../../shared/ui/skeleton/SkeletonShapes'
import { LegalMarkdown } from './LegalMarkdown'
import { LEGAL } from './legalText'
import type { useDocumentState } from './useDocumentState'
import type { LegalDocumentName } from './api'

interface Props {
  state: ReturnType<typeof useDocumentState>
  onOpenDocument?: (name: LegalDocumentName) => void
  headingOffset?: number
}

const texts = LEGAL.documents

/** What is inside a document, on its page or in its window: the draft warning and the text, or why there is none yet. */
export function LegalDocumentBody({ state, onOpenDocument, headingOffset }: Props) {
  if (state.status === 'offline') return <p className="text-lg font-extrabold text-ink">{SCREEN_NEEDS_CONNECTION}</p>
  if (state.status === 'error') {
    return (
      <div className="flex flex-col items-start gap-3">
        <Notice tone="error">{texts.failed}</Notice>
        <button
          type="button"
          onClick={state.retry}
          className="min-h-11 cursor-pointer rounded-xl border-2 border-action px-5 text-[15px] font-extrabold text-action hover:bg-hint"
        >
          {texts.retry}
        </button>
      </div>
    )
  }
  if (!state.data) {
    return (
      <div role="status" aria-label={texts.loading} className="flex flex-col gap-3">
        {['w-2/5', 'w-full', 'w-full', 'w-4/5', 'w-full', 'w-3/5'].map((width, i) => (
          <Bar key={i} className={`h-4 ${width}`} />
        ))}
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-4">
      {state.data.draft && (
        <p role="note" className="rounded-2xl border-[1.5px] border-hint-border bg-hint px-4 py-3 text-[15px] font-semibold text-ink">
          {texts.draft}
        </p>
      )}
      <LegalMarkdown markdown={state.data.markdown} onOpenDocument={onOpenDocument} headingOffset={headingOffset} />
    </div>
  )
}
