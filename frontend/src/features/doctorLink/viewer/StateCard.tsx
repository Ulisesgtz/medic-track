import type { ReactNode } from 'react'
import { DL } from '../doctorLinkText'
import { BrandStrip } from './ViewerHeader'
import { Card } from './parts'
import { useViewerDesktop } from './useViewerDesktop'

const T = DL.viewer
const TITLE = 'text-xl leading-[1.3] font-black text-ink'
const TEXT = 'text-base leading-normal font-medium text-body'
const SKELETON = 'block h-3.5 rounded-lg border border-hint-edge bg-hint'

/** A page with only the strip and one card: the link doesn't open, it is loading, or there is no connection. */
function StatePage({ children }: { children: ReactNode }) {
  const desktop = useViewerDesktop()
  return (
    <div className="min-h-screen bg-canvas">
      <BrandStrip />
      <main className={`mx-auto ${desktop ? 'max-w-[880px] py-10' : 'px-4 py-6'}`}>
        <Card>{children}</Card>
      </main>
    </div>
  )
}

/** Every reason the link doesn't open reads the same (specs/105, D9). */
export function UnavailablePage() {
  return (
    <StatePage>
      <h1 className={TITLE}>{T.unavailableTitle}</h1>
      <p className={TEXT}>{T.unavailableText}</p>
    </StatePage>
  )
}

/** The reading is coming: a skeleton in the tones of the soft grouping. */
export function LoadingPage() {
  return (
    <StatePage>
      <div role="status" aria-live="polite" className="flex flex-col gap-3.5">
        <h1 className={TITLE}>{T.loading}</h1>
        <span aria-hidden="true" className={`${SKELETON} h-[22px] w-[62%]`} />
        <span aria-hidden="true" className={`${SKELETON} w-full`} />
        <span aria-hidden="true" className={`${SKELETON} w-[88%]`} />
        <span aria-hidden="true" className={`${SKELETON} w-[94%]`} />
      </div>
    </StatePage>
  )
}

export function OfflinePage({ onRetry }: { onRetry: () => void }) {
  return (
    <StatePage>
      <div role="alert" className="contents">
        <h1 className={TITLE}>{T.offline}</h1>
        <p className={TEXT}>{T.offlineText}</p>
      </div>
      <div>
        <button
          type="button"
          onClick={onRetry}
          className="min-h-12 cursor-pointer rounded-[14px] bg-action px-6 text-base font-extrabold text-on-action focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
        >
          {T.retry}
        </button>
      </div>
    </StatePage>
  )
}
