import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useCurrentAccount } from '../auth/useCurrentAccount'
import { useSidebarSession } from '../home/useSidebarSession'
import { RoutinePageFrame } from '../supplements/RoutineFormPage'
import { needsConnection } from '../../shared/offline/queryView'
import { SCREEN_NEEDS_CONNECTION } from '../../shared/offline/offlineText'
import { pageHeaderButton } from '../../shared/ui/pageHeaderButton'
import { DoctorRow } from './DoctorRow'
import { CaregiverNote, Plain } from './DoctorParts'
import { card } from './doctorStyles'
import { DOCTORS, countLabel, fromNamesLink, noResults } from './doctorsText'
import { doctorsAccess } from './doctorsAccess'
import { useDoctors, useUnlinkedNames } from './hooks'
import { SEARCH_FROM, filterDoctors } from './sortKey'
import type { Doctor } from './types'

function AddDoctorLink({ desktop, full }: { desktop: boolean; full: boolean }) {
  return (
    <Link to="/doctores/nuevo" className={`${pageHeaderButton('primary', desktop ? 'desktop' : 'phone', { tall: true })} ${full ? 'w-full' : ''}`}>
      {DOCTORS.add}
    </Link>
  )
}

/** «Agregar desde tus consultas · 5 nombres» (mock F): only for who can add, and only while some consultation carries a name that is not a doctor. */
function FromNamesLink({ ownerId, canEdit }: { ownerId: string | undefined; canEdit: boolean }) {
  const names = useUnlinkedNames(ownerId, canEdit).data
  if (!canEdit || !names || names.length === 0) return null
  return (
    <Link to="/doctores/desde-consultas" className="inline-flex min-h-11 items-center self-start text-[15px] font-extrabold text-action underline underline-offset-[3px]">
      {fromNamesLink(names.length)}
    </Link>
  )
}

function DoctorsLoading() {
  return (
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
}

function SearchBox({ desktop, value, onChange }: { desktop: boolean; value: string; onChange: (value: string) => void }) {
  return (
    <div className={`relative ${desktop ? 'w-[420px] max-w-full' : ''}`}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true" className="absolute top-3.5 left-3.5 text-muted">
        <circle cx="11" cy="11" r="6.5" />
        <path d="M16 16l4.5 4.5" />
      </svg>
      <input
        type="search"
        aria-label={DOCTORS.searchLabel}
        placeholder={DOCTORS.searchLabel}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-12 w-full rounded-[14px] border-[1.5px] border-field-edge bg-surface pr-3.5 pl-11 text-base text-ink placeholder:text-calendar-muted focus:border-2 focus:border-ink focus:outline-none"
      />
    </div>
  )
}

function DoctorList({ doctors, desktop }: { doctors: Doctor[]; desktop: boolean }) {
  return (
    <div className="flex flex-col gap-2">
      <span className={`font-bold text-ink ${desktop ? 'text-[15px]' : 'text-[14px]'}`}>{countLabel(doctors.length)}</span>
      <div className={`${card} overflow-hidden`}>
        {doctors.map((d, i) => (
          <DoctorRow key={d.id} doctor={d} desktop={desktop} first={i === 0} />
        ))}
      </div>
    </div>
  )
}

function NoMatches({ typed }: { typed: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-[22px] border-2 border-dashed border-hint-border px-[22px] py-6">
      <span className="text-[17px] font-extrabold text-ink">{noResults(typed)}</span>
      <p className="text-[15px] leading-normal text-body">{DOCTORS.noResultsHint}</p>
    </div>
  )
}

function EmptyDirectory({ desktop, canEdit, ownerId }: { desktop: boolean; canEdit: boolean; ownerId: string | undefined }) {
  return (
    <div className="flex flex-col items-start gap-3.5 rounded-[22px] border-2 border-dashed border-hint-border px-[22px] py-6">
      <p className={`leading-normal text-body ${desktop ? 'max-w-[520px] text-[17px]' : 'text-[16px]'}`}>{DOCTORS.empty}</p>
      {canEdit && <AddDoctorLink desktop={desktop} full={false} />}
      <FromNamesLink ownerId={ownerId} canEdit={canEdit} />
    </div>
  )
}

/** The loaded directory: the search (from nine doctors) and the list, or what to say when the search finds none. */
function LoadedDirectory({ doctors, desktop, canEdit, ownerId }: { doctors: Doctor[]; desktop: boolean; canEdit: boolean; ownerId: string | undefined }) {
  const [typed, setTyped] = useState('')
  const shown = filterDoctors(doctors, typed)
  return (
    <>
      <FromNamesLink ownerId={ownerId} canEdit={canEdit} />
      {(doctors.length >= SEARCH_FROM || typed !== '') && <SearchBox desktop={desktop} value={typed} onChange={setTyped} />}
      {shown.length > 0 ? <DoctorList doctors={shown} desktop={desktop} /> : <NoMatches typed={typed.trim()} />}
    </>
  )
}

type Query = ReturnType<typeof useDoctors>

/** What goes under the header, by the state of the request. */
function DirectoryContent({ query, desktop, canEdit, ownerId }: { query: Query; desktop: boolean; canEdit: boolean; ownerId: string | undefined }) {
  if (needsConnection(query)) return <p className="text-base font-bold text-ink">{SCREEN_NEEDS_CONNECTION}</p>
  if (query.isPending) return <DoctorsLoading />
  const doctors = query.data?.doctors
  if (!doctors) return null
  return doctors.length === 0 ? (
    <EmptyDirectory desktop={desktop} canEdit={canEdit} ownerId={ownerId} />
  ) : (
    <LoadedDirectory doctors={doctors} desktop={desktop} canEdit={canEdit} ownerId={ownerId} />
  )
}

/** What the page reads: who is looking, the request and what they can do. */
function useDirectory() {
  const { isDesktop: desktop } = useSidebarSession()
  const accountQuery = useCurrentAccount()
  const access = doctorsAccess(accountQuery.data)
  const query = useDoctors(access.ownerId, access.canView)
  const canEdit = query.data?.canEdit ?? access.canEdit
  const hasDoctors = !!query.data?.doctors.length
  const failed = query.isError && query.data === undefined && !needsConnection(query)
  const notAllowed = !!accountQuery.data && !access.canView
  const onlySees = access.canView && !canEdit && query.isSuccess
  return { desktop, access, query, canEdit, hasDoctors, failed, notAllowed, onlySees }
}

function NotAvailable() {
  return (
    <p className={`${card} p-6 text-base leading-relaxed text-body`}>
      {DOCTORS.notAvailable}{' '}
      <Link to="/home" className="font-bold text-action hover:underline">
        {DOCTORS.backHome.replace('← ', '')}
      </Link>
    </p>
  )
}

/**
 * `/doctores` (specs/099, mock A–A5): the family's doctors, in the server's alphabetical order (without «Dr.»/«Dra.»), a search by
 * name or specialty that filters in the phone, and «+ Agregar doctor» as the one solid button (inside the block when there are none).
 * Whoever can only see (Caregiver, Tutor of a lapsed family) gets the list and «Llamar» and a note instead of the button.
 */
export function DoctorsPage() {
  const d = useDirectory()
  return (
    <RoutinePageFrame
      isDesktop={d.desktop}
      childId={undefined}
      backLabel={DOCTORS.backHome}
      backTo="/home"
      title={DOCTORS.title}
      subtitle={DOCTORS.subtitle}
      actions={d.hasDoctors && d.canEdit ? <AddDoctorLink desktop={d.desktop} full={!d.desktop} /> : undefined}
      state={d.failed ? 'error' : undefined}
      errorWhat={DOCTORS.loadFailed}
      onRetry={() => void d.query.refetch()}
      phoneContent="gap-4 pt-1"
    >
      <Plain>
        {d.notAllowed && <NotAvailable />}
        {d.onlySees && <CaregiverNote desktop={d.desktop} />}
        {d.access.canView && <DirectoryContent query={d.query} desktop={d.desktop} canEdit={d.canEdit} ownerId={d.access.ownerId} />}
      </Plain>
    </RoutinePageFrame>
  )
}
