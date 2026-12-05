import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { mapsSearchUrl } from '../appointments/appointmentText'
import { useSidebarSession } from '../home/useSidebarSession'
import { RoutinePageFrame } from '../supplements/RoutineFormPage'
import { telHref } from '../../shared/phone'
import { needsConnection } from '../../shared/offline/queryView'
import { SCREEN_NEEDS_CONNECTION } from '../../shared/offline/offlineText'
import { mapsTarget } from './doctorForm'
import { DOCTORS, phoneTitle, specialtyPlace } from './doctorsText'
import { BackToListNotice, CallLink, DoctorIcon, Plain } from './DoctorParts'
import { card } from './doctorStyles'
import { isDoctorGone, useDoctor } from './hooks'
import { LinkedSections } from './LinkedSections'
import { RemoveDoctor } from './RemoveDoctor'
import type { Doctor, DoctorDetail } from './types'

const outline = 'inline-flex min-h-11 flex-none cursor-pointer items-center justify-center gap-2 rounded-[14px] border-2 border-action px-[18px] text-[15px] font-extrabold text-action hover:bg-hint'
const value = 'text-[16px] leading-normal text-body [overflow-wrap:anywhere]'

interface Row {
  key: string
  title: string
  body: ReactNode
  aside?: ReactNode
}

function phoneRows(doctor: Doctor): Row[] {
  return doctor.phones.map((p, i) => {
    const href = telHref(p.number)
    return {
      key: `phone-${i}`,
      title: phoneTitle(p.label),
      body: href ? (
        <a href={href} className="text-[17px] font-extrabold text-ink">
          {p.number}
        </a>
      ) : (
        <span className="text-[17px] font-extrabold text-ink">{p.number}</span>
      ),
      aside: <CallLink number={p.number} name={doctor.name} />,
    }
  })
}

const placeRow = (doctor: Doctor): Row[] => (doctor.place ? [{ key: 'place', title: DOCTORS.place, body: <span className={value}>{doctor.place}</span> }] : [])

function addressRow(doctor: Doctor): Row[] {
  const maps = mapsTarget(doctor, mapsSearchUrl)
  if (!doctor.address && !maps) return []
  const open = maps && (
    <a href={maps} target="_blank" rel="noopener noreferrer" className={outline}>
      <DoctorIcon name="pin" />
      {DOCTORS.openInMaps}
    </a>
  )
  return [{ key: 'address', title: DOCTORS.address, body: doctor.address ? <span className={value}>{doctor.address}</span> : null, aside: open || undefined }]
}

const noteRow = (doctor: Doctor): Row[] => (doctor.note ? [{ key: 'note', title: DOCTORS.note, body: <span className={`${value} whitespace-pre-line`}>{doctor.note}</span> }] : [])

/** What the card of the detail shows (mock B), in order: each phone, the place, the address and the note; only what was written. */
function detailRows(doctor: Doctor): Row[] {
  return [...phoneRows(doctor), ...placeRow(doctor), ...addressRow(doctor), ...noteRow(doctor)]
}

function DetailRow({ row, first }: { row: Row; first: boolean }) {
  return (
    <div className={`flex items-center gap-3 py-[18px] ${first ? '' : 'border-t border-hint-edge'}`}>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-[13px] font-bold text-ink">{row.title}</span>
        {row.body}
      </div>
      {row.aside}
    </div>
  )
}

function DoctorCard({ doctor }: { doctor: Doctor }) {
  const rows = detailRows(doctor)
  if (rows.length === 0) return null
  return (
    <div className={`${card} px-[18px] py-1`}>
      {rows.map((row, i) => (
        <DetailRow key={row.key} row={row} first={i === 0} />
      ))}
    </div>
  )
}

function DoctorBody({ detail, desktop }: { detail: DoctorDetail; desktop: boolean }) {
  const { doctor, canEdit } = detail
  const linked = <LinkedSections appointments={detail.upcomingAppointments} consultations={detail.consultations} desktop={desktop} />
  return (
    <div className={`flex flex-col gap-4 ${desktop ? 'max-w-[438px]' : ''}`}>
      <DoctorCard doctor={doctor} />
      {/* Mock B: the phone lists what is linked and then «Editar»; the web puts «Editar» under the data and the lists after. */}
      {!desktop && linked}
      {canEdit && (
        <div className="flex flex-wrap items-center gap-2.5">
          <Link to={`/doctores/${doctor.id}/editar`} className={`${outline} min-h-12 rounded-2xl px-6 text-[16px]`}>
            {DOCTORS.edit}
          </Link>
          <RemoveDoctor doctorId={doctor.id} name={doctor.name} consultations={detail.consultations.length} appointments={detail.upcomingAppointments.length} />
        </div>
      )}
      {desktop && linked}
    </div>
  )
}

type Query = ReturnType<typeof useDoctor>
type DetailState = 'ready' | 'loading' | 'offline' | 'missing' | 'failed'

/** The 404 and the 403 are the same to the person (a removed doctor and a foreign one): «No se encontró este doctor.». */
function detailState(query: Pick<Query, 'data' | 'isError' | 'error' | 'fetchStatus'>): DetailState {
  // A refusal wins over the copy kept (a doctor removed by someone else); a pass-through failure or no signal keeps showing it.
  if (isDoctorGone(query)) return 'missing'
  if (query.data) return 'ready'
  if (needsConnection(query)) return 'offline'
  return query.isError ? 'failed' : 'loading'
}

/** What the header says in each state: the doctor's name and line, or «Doctores» for a missing one, and loading or error. */
function headerOf(state: DetailState, doctor: Doctor | undefined) {
  return {
    title: doctor?.name ?? (state === 'missing' ? DOCTORS.title : undefined),
    subtitle: doctor ? specialtyPlace(doctor.specialty, doctor.place) || undefined : undefined,
    state: state === 'failed' ? ('error' as const) : state === 'loading' ? ('loading' as const) : undefined,
  }
}

/**
 * `/doctores/:doctorId` (specs/099, mock B): the doctor's data. A doctor someone removed, or one that is not this family's, says so with
 * a way back (the server answers the same for both and the app never says which). «Editar» is for who can edit.
 */
export function DoctorPage() {
  const { doctorId } = useParams<{ doctorId: string }>()
  const { isDesktop: desktop } = useSidebarSession()
  const query = useDoctor(doctorId)
  const state = detailState(query)
  const detail = state === 'ready' ? query.data : undefined
  const doctor = detail?.doctor

  return (
    <RoutinePageFrame
      isDesktop={desktop}
      childId={undefined}
      backLabel={DOCTORS.backList}
      backTo="/doctores"
      {...headerOf(state, doctor)}
      errorWhat={DOCTORS.loadFailed}
      onRetry={() => void query.refetch()}
      phoneContent="gap-4 pt-1"
    >
      <Plain>
        {state === 'missing' && <BackToListNotice text={DOCTORS.notFound} />}
        {state === 'offline' && <p className="text-base font-bold text-ink">{SCREEN_NEEDS_CONNECTION}</p>}
        {detail && <DoctorBody detail={detail} desktop={desktop} />}
      </Plain>
    </RoutinePageFrame>
  )
}
