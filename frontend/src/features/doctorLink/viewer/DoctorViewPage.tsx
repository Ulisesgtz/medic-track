import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLocation } from 'react-router-dom'
import { formatAgeLong } from '../../../shared/age'
import { formatDateShort } from '../../../shared/date'
import { viewDoctorLink } from '../api'
import { DL } from '../doctorLinkText'
import { SECTION_ORDER, type DoctorView } from '../types'
import { formatMexicoCity, tokenFromHash } from './format'
import { printSheetCss } from './printSheet'
import { LoadingPage, OfflinePage, UnavailablePage } from './StateCard'
import { ReadingStrip } from './ViewerHeader'
import { useViewerDesktop } from './useViewerDesktop'
import { ConsultationsSection } from './sections/ConsultationsSection'
import { GrowthSection } from './sections/GrowthSection'
import { RecordSection } from './sections/RecordSection'
import { VaccinationsSection } from './sections/VaccinationsSection'

const T = DL.viewer

/** While the doctor's page is open nothing may index it or tell another site where it came from (specs/105, D9). */
function useNoIndexMeta() {
  useEffect(() => {
    const made = [
      ['robots', 'noindex, nofollow'],
      ['referrer', 'no-referrer'],
    ].map(([name, content]) => {
      const meta = document.createElement('meta')
      meta.name = name
      meta.content = content
      document.head.appendChild(meta)
      return meta
    })
    return () => made.forEach((meta) => meta.remove())
  }, [])
}

/** A letter sheet with the margins of the design; the foot of every sheet lives in the bottom margin. Only while this page is open. */
function usePrintSheet() {
  useEffect(() => {
    const style = document.createElement('style')
    style.textContent = printSheetCss()
    document.head.appendChild(style)
    return () => style.remove()
  }, [])
}

/** The chosen sections, in the doctor's order; one that was not chosen has no data and no place. */
function ChosenSections({ view }: { view: DoctorView }) {
  const chosen = new Set(view.sections)
  return (
    <>
      {SECTION_ORDER.filter((s) => chosen.has(s)).map((s) => {
        if (s === 'record' && view.record) return <RecordSection key={s} record={view.record} />
        if (s === 'consultations' && view.consultations)
          return <ConsultationsSection key={s} consultations={view.consultations} />
        if (s === 'vaccinations' && view.vaccinations)
          return <VaccinationsSection key={s} vaccinations={view.vaccinations} />
        if (s === 'growth' && view.growth)
          return <GrowthSection key={s} measurements={view.growth} />
        return null
      })}
    </>
  )
}

function Reading({ view }: { view: DoctorView }) {
  const desktop = useViewerDesktop()
  const { child } = view
  return (
    <div className="min-h-screen bg-canvas print:min-h-0 print:bg-white">
      <ReadingStrip
        consultedAt={formatMexicoCity(view.viewedAt)}
        validUntil={formatMexicoCity(view.expiresAt)}
      />
      <div
        className={`mx-auto flex flex-col print:max-w-none print:gap-0 print:p-0 ${desktop ? 'max-w-[880px] gap-7 pt-8 pb-14' : 'gap-[22px] px-4 pt-[22px] pb-9'}`}
      >
        <main className={`flex flex-col print:gap-0 ${desktop ? 'gap-7' : 'gap-[22px]'}`}>
          <section
            aria-label={`${child.firstName} ${child.lastName}`}
            className={`flex items-center print:block print:pt-4 print:pb-1 ${desktop ? 'gap-5' : 'gap-3.5'}`}
          >
            <span
              aria-hidden="true"
              className={`flex flex-none items-center justify-center rounded-full bg-action font-black text-on-action print:hidden ${desktop ? 'size-[72px] text-[32px]' : 'size-14 text-[26px]'}`}
            >
              {Array.from(child.firstName.trim())[0]?.toUpperCase()}
            </span>
            <div className="flex min-w-0 flex-col gap-1 print:gap-0">
              <h1
                className={`leading-[1.1] font-black tracking-[-0.03em] text-ink print:text-[30px] print:text-black ${desktop ? 'text-[38px]' : 'text-[30px]'}`}
              >
                {child.firstName} {child.lastName}
              </h1>
              <p className="text-base leading-[1.4] font-medium text-body print:mt-0.5 print:text-[15px] print:text-black">
                {T.born(
                  formatDateShort(child.birthDate),
                  formatAgeLong(child.birthDate, new Date(view.viewedAt)),
                )}
              </p>
            </div>
          </section>
          <div className={`flex flex-col print:gap-0 ${desktop ? 'gap-5' : 'gap-4'}`}>
            <ChosenSections view={view} />
          </div>
        </main>
        <ReadingFooter />
      </div>
    </div>
  )
}

/** The foot of the reading on screen; on paper the sheet's own foot (printSheet.ts) says the same on every sheet. */
function ReadingFooter() {
  return (
    <footer className="text-sm leading-normal font-medium text-body print:hidden">
      {T.footer}
    </footer>
  )
}

/** No answer to show and none coming: the network failed, the request failed, or it is paused for being offline when the page opened. */
const cannotReach = (q: { data?: { kind: string }; isError: boolean; fetchStatus: string }) =>
  q.data?.kind === 'offline' || q.isError || q.fetchStatus === 'paused'

/**
 * `/medico#<token>` (specs/105, contracts/ui.md §5): what a family's link shows a doctor, public, with no session, no app bar and
 * no link to an account. The token is read from the `#` (and left there, so reloading works), sent in a request body, and the answer
 * is never cached or kept (`gcTime: 0`, a root outside PERSISTED_ROOTS). Every reason the link doesn't open reads the same.
 */
export function DoctorViewPage() {
  useNoIndexMeta()
  usePrintSheet()
  const token = tokenFromHash(useLocation().hash)
  const query = useQuery({
    queryKey: ['doctor-link-view', token],
    queryFn: () => viewDoctorLink(token),
    enabled: token !== '',
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })

  if (token === '' || query.data?.kind === 'unavailable') return <UnavailablePage />
  if (query.data?.kind === 'ok') return <Reading view={query.data.view} />
  if (cannotReach(query)) return <OfflinePage onRetry={() => void query.refetch()} />
  return <LoadingPage />
}
