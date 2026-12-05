import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useCurrentAccount } from '../auth/useCurrentAccount'
import { useSidebarSession } from '../home/useSidebarSession'
import { RoutinePageFrame } from '../supplements/RoutineFormPage'
import { needsConnection } from '../../shared/offline/queryView'
import { SCREEN_NEEDS_CONNECTION } from '../../shared/offline/offlineText'
import { pageHeaderButton } from '../../shared/ui/pageHeaderButton'
import { DoctorRow } from './DoctorRow'
import { CaregiverNote } from './DoctorParts'
import { card } from './doctorStyles'
import { DOCTORS, countLabel, noResults } from './doctorsText'
import { doctorsAccess } from './doctorsAccess'
import { useDoctors } from './hooks'
import { fold } from './sortKey'

/** From this many doctors on, the list has a search (mock A4); with fewer it would only be in the way. */
export const SEARCH_FROM = 9

/**
 * `/doctores` (specs/099, mock A–A5): the family's doctors, in the server's alphabetical order (without «Dr.»/«Dra.»), a search by
 * name or specialty that filters in the phone, and «+ Agregar doctor» as the one solid button (inside the block when there are none).
 * Whoever can only see (Caregiver, Tutor of a lapsed family) gets the list and «Llamar» and a note instead of the button.
 */
export function DoctorsPage() {
  const { isDesktop: desktop } = useSidebarSession()
  const variant = desktop ? 'desktop' : 'phone'
  const accountQuery = useCurrentAccount()
  const access = doctorsAccess(accountQuery.data)
  const query = useDoctors(access.ownerId, access.canView)
  const [q, setQ] = useState('')

  const doctors = query.data?.doctors ?? []
  const canEdit = query.data?.canEdit ?? access.canEdit
  const needle = fold(q.trim())
  const shown = needle === '' ? doctors : doctors.filter((d) => fold(d.name).includes(needle) || fold(d.specialty ?? '').includes(needle))
  const empty = query.isSuccess && doctors.length === 0

  const addButton = (full: boolean) =>
    canEdit ? (
      <Link to="/doctores/nuevo" className={`${pageHeaderButton('primary', variant, { tall: true })} ${full ? 'w-full' : ''}`}>
        {DOCTORS.add}
      </Link>
    ) : null

  const loading = (
    <div aria-busy="true" aria-label={DOCTORS.loading} className={`${card} overflow-hidden`}>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className={`flex min-h-[68px] items-center gap-3.5 px-4 py-3 ${i ? 'border-t border-hint-edge' : ''}`}>
          <span className="flex flex-1 flex-col gap-[7px]">
            <span className="h-4 w-40 rounded-[5px] bg-skel" />
            <span className="h-3 w-[120px] rounded-[5px] bg-skel" />
          </span>
        </div>
      ))}
    </div>
  )

  const search = (
    <div className={`relative ${desktop ? 'w-[420px] max-w-full' : ''}`}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true" className="absolute top-3.5 left-3.5 text-muted">
        <circle cx="11" cy="11" r="6.5" />
        <path d="M16 16l4.5 4.5" />
      </svg>
      <input
        type="search"
        aria-label={DOCTORS.searchLabel}
        placeholder={DOCTORS.searchLabel}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="h-12 w-full rounded-[14px] border-[1.5px] border-field-edge bg-surface pr-3.5 pl-11 text-base text-ink placeholder:text-calendar-muted focus:border-2 focus:border-ink focus:outline-none"
      />
    </div>
  )

  const list =
    shown.length > 0 ? (
      <div className="flex flex-col gap-2">
        <span className={`font-bold text-ink ${desktop ? 'text-[15px]' : 'text-[14px]'}`}>{countLabel(shown.length)}</span>
        <div className={`${card} overflow-hidden`}>
          {shown.map((d, i) => (
            <DoctorRow key={d.id} doctor={d} desktop={desktop} first={i === 0} />
          ))}
        </div>
      </div>
    ) : (
      <div className="flex flex-col gap-1 rounded-[22px] border-2 border-dashed border-hint-border px-[22px] py-6">
        <span className="text-[17px] font-extrabold text-ink">{noResults(q.trim())}</span>
        <p className="text-[15px] leading-normal text-body">{DOCTORS.noResultsHint}</p>
      </div>
    )

  const content = !access.canView ? null : needsConnection(query) ? (
    <p className="text-base font-bold text-ink">{SCREEN_NEEDS_CONNECTION}</p>
  ) : query.isPending ? (
    loading
  ) : empty ? (
    <div className="flex flex-col items-start gap-3.5 rounded-[22px] border-2 border-dashed border-hint-border px-[22px] py-6">
      <p className={`leading-normal text-body ${desktop ? 'max-w-[520px] text-[17px]' : 'text-[16px]'}`}>{DOCTORS.empty}</p>
      {addButton(false)}
    </div>
  ) : query.isSuccess ? (
    <>
      {doctors.length >= SEARCH_FROM && search}
      {list}
    </>
  ) : null

  return (
    <RoutinePageFrame
      isDesktop={desktop}
      childId={undefined}
      backLabel={DOCTORS.backHome}
      backTo="/home"
      title={DOCTORS.title}
      subtitle={DOCTORS.subtitle}
      actions={!empty && query.isSuccess ? (addButton(!desktop) ?? undefined) : undefined}
      state={query.isError && query.data === undefined && !needsConnection(query) ? 'error' : undefined}
      errorWhat={DOCTORS.loadFailed}
      onRetry={() => void query.refetch()}
      phoneContent="gap-4 pt-1"
    >
      {accountQuery.data && !access.canView && (
        <p className={`${card} p-6 text-base leading-relaxed text-body`}>
          {DOCTORS.notAvailable}{' '}
          <Link to="/home" className="font-bold text-action hover:underline">
            {DOCTORS.backHome.replace('← ', '')}
          </Link>
        </p>
      )}
      {access.canView && !canEdit && query.isSuccess && <CaregiverNote desktop={desktop} />}
      {content}
    </RoutinePageFrame>
  )
}
