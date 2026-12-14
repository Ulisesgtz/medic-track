import { Logo } from '../../../shared/ui/Logo'
import { DL } from '../doctorLinkText'
import { useViewerDesktop } from './useViewerDesktop'

const T = DL.viewer

/** The mark and the wordmark on the dark strip (not a link); on paper the light mark and the dark wordmark. */
function Brand() {
  const desktop = useViewerDesktop()
  return (
    <span className={`inline-flex items-center print:gap-2.5 ${desktop ? 'gap-3' : 'gap-[11px]'}`}>
      <Logo size={desktop ? 44 : 40} variant="dark" className="print:hidden" />
      <span aria-hidden="true" className="hidden print:block">
        <Logo size={30} variant="light" />
      </span>
      <span
        className={`leading-none font-extrabold tracking-[-0.02em] print:text-lg ${desktop ? 'text-[26px]' : 'text-2xl'}`}
      >
        <span className="text-white print:text-ink">Pedi</span>
        <span className="text-bright-soft print:text-action">Track</span>
      </span>
    </span>
  )
}

function PrinterIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M7 9V4h10v5M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2" />
      <rect x="7" y="14" width="10" height="6" rx="1" />
    </svg>
  )
}

function PrintButton({ wide }: { wide: boolean }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-[14px] bg-bright px-5 text-[15px] font-extrabold text-on-bright focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white print:hidden ${wide ? 'w-full' : ''}`}
    >
      <PrinterIcon />
      {T.print}
    </button>
  )
}

const STRIP = 'bg-band print:border-b-2 print:border-black print:bg-transparent print:p-0 print:pb-3'

/** The strip of the states (no link yet, so no data about it): only the mark. */
export function BrandStrip() {
  const desktop = useViewerDesktop()
  return (
    <header className={`${STRIP} ${desktop ? 'py-7' : 'py-6'}`}>
      <div className={`mx-auto leading-[normal] ${desktop ? 'max-w-[880px]' : 'px-4'}`}>
        <Brand />
      </div>
    </header>
  )
}

/** The strip of a reading: the mark, what this is, when it was read and until when it works, and the one action. */
export function ReadingStrip({
  consultedAt,
  validUntil,
}: {
  consultedAt: string
  validUntil: string
}) {
  const desktop = useViewerDesktop()
  const title = (
    <div className={`flex flex-col print:mt-1.5 print:gap-0 ${desktop ? 'gap-2.5' : 'gap-2'}`}>
      <p
        className={`leading-tight font-black tracking-[-0.02em] text-white print:text-[15px] print:font-extrabold print:tracking-normal print:text-black ${desktop ? 'text-[22px]' : 'text-xl'}`}
      >
        {T.banner}
      </p>
      <div
        className={`flex text-sm leading-[1.4] font-medium text-on-band print:flex-row print:gap-6 print:text-[13px] print:text-print-muted ${desktop ? 'flex-wrap gap-x-7' : 'flex-col gap-0.5'}`}
      >
        <span>{T.consultedAt(consultedAt)}</span>
        <span>{T.validUntil(validUntil)}</span>
      </div>
    </div>
  )
  return (
    <header className={`${STRIP} ${desktop ? 'pt-7 pb-[30px]' : 'py-6'}`}>
      <div
        className={`mx-auto flex flex-col print:gap-1.5 ${desktop ? 'max-w-[880px] gap-[22px]' : 'gap-[18px] px-4'}`}
      >
        {desktop ? (
          <>
            <div className="flex items-center justify-between">
              <Brand />
              <PrintButton wide={false} />
            </div>
            {title}
          </>
        ) : (
          <>
            <Brand />
            {title}
            <PrintButton wide />
          </>
        )}
      </div>
    </header>
  )
}
