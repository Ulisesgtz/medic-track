import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLocation } from 'react-router-dom'
import { formatAgeLong } from '../../../shared/age'
import { formatDateLong } from '../../../shared/date'
import { useIsDesktop } from '../../../shared/ui/useIsDesktop'
import { viewDoctorLink } from '../api'
import { DL } from '../doctorLinkText'
import { SECTION_ORDER, type DoctorView } from '../types'
import { formatMexicoCity, tokenFromHash } from './format'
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

const plain = 'mx-auto flex min-h-screen w-full max-w-[430px] flex-col gap-4 bg-canvas px-5 py-10'
const solid = 'min-h-12 cursor-pointer rounded-2xl border-2 border-ink bg-ink px-6 text-base font-extrabold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 print:hidden'

function Brand() {
  return <p className="text-[15px] font-black tracking-[-0.01em] text-ink">{T.app}</p>
}

/** The chosen sections, in the doctor's order; one that was not chosen has no data and no place. */
function ChosenSections({ view }: { view: DoctorView }) {
  const chosen = new Set(view.sections)
  return (
    <>
      {SECTION_ORDER.filter((s) => chosen.has(s)).map((s) => {
        if (s === 'record' && view.record) return <RecordSection key={s} record={view.record} />
        if (s === 'consultations' && view.consultations) return <ConsultationsSection key={s} consultations={view.consultations} />
        if (s === 'vaccinations' && view.vaccinations) return <VaccinationsSection key={s} vaccinations={view.vaccinations} />
        if (s === 'growth' && view.growth) return <GrowthSection key={s} measurements={view.growth} />
        return null
      })}
    </>
  )
}

function Reading({ view }: { view: DoctorView }) {
  const desktop = useIsDesktop()
  const { child } = view
  return (
    <main className={`mx-auto flex min-h-screen w-full flex-col gap-6 bg-canvas px-5 py-8 print:max-w-none print:bg-white print:px-0 ${desktop ? 'max-w-[880px]' : 'max-w-[430px]'}`}>
      <header className="flex flex-col gap-1 border-b-2 border-ink pb-3">
        <Brand />
        <p className="text-[15px] font-extrabold text-ink">{T.banner}</p>
        <p className="text-[14px] text-body">{T.consultedAt(formatMexicoCity(view.viewedAt))}</p>
        <p className="text-[14px] text-body">{T.validUntil(formatMexicoCity(view.expiresAt))}</p>
        <div>
          <button type="button" onClick={() => window.print()} className={`${solid} mt-2`}>
            {T.print}
          </button>
        </div>
      </header>
      <section aria-label={`${child.firstName} ${child.lastName}`} className="flex flex-col gap-0.5">
        <h1 className="text-[26px] font-black tracking-[-0.02em] text-ink">
          {child.firstName} {child.lastName}
        </h1>
        <p className="text-[15px] text-body">{T.born(formatDateLong(child.birthDate), formatAgeLong(child.birthDate, new Date(view.viewedAt)))}</p>
      </section>
      <ChosenSections view={view} />
    </main>
  )
}

/** No answer to show and none coming: the network failed, the request failed, or it is paused for being offline when the page opened. */
const cannotReach = (q: { data?: { kind: string }; isError: boolean; fetchStatus: string }) => q.data?.kind === 'offline' || q.isError || q.fetchStatus === 'paused'

/**
 * `/medico#<token>` (specs/105, contracts/ui.md §5): what a family's link shows a doctor, public, with no session, no app bar and
 * no link to an account. The token is read from the `#` (and left there, so reloading works), sent in a request body, and the answer
 * is never cached or kept (`gcTime: 0`, a root outside PERSISTED_ROOTS). Every reason the link doesn't open reads the same.
 */
export function DoctorViewPage() {
  useNoIndexMeta()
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

  if (token === '' || query.data?.kind === 'unavailable') {
    return (
      <main className={plain}>
        <Brand />
        <h1 className="text-[22px] font-black tracking-[-0.02em] text-ink">{T.unavailableTitle}</h1>
        <p className="text-[15px] text-body">{T.unavailableText}</p>
      </main>
    )
  }
  if (query.data?.kind === 'ok') return <Reading view={query.data.view} />
  if (cannotReach(query)) {
    return (
      <main className={plain}>
        <Brand />
        <p role="alert" className="text-[15px] text-body">
          {T.offline}
        </p>
        <div>
          <button type="button" onClick={() => void query.refetch()} className={solid}>
            {T.retry}
          </button>
        </div>
      </main>
    )
  }
  return (
    <main className={plain}>
      <Brand />
      <p role="status" className="text-[15px] text-body">
        {T.loading}
      </p>
    </main>
  )
}
