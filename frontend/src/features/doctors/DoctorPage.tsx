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
import { CallLink, MapPinIcon } from './DoctorParts'
import { card } from './doctorStyles'
import { useDoctor } from './hooks'
import type { Doctor } from './types'

const outline = 'inline-flex min-h-11 flex-none cursor-pointer items-center justify-center gap-2 rounded-[14px] border-2 border-action px-[18px] text-[15px] font-extrabold text-action hover:bg-hint'

function DetailRow({ title, children, aside, first }: { title: string; children: ReactNode; aside?: ReactNode; first: boolean }) {
  return (
    <div className={`flex items-center gap-3 py-[18px] ${first ? '' : 'border-t border-hint-edge'}`}>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-[13px] font-bold text-ink">{title}</span>
        {children}
      </div>
      {aside}
    </div>
  )
}

/** The data card of the detail (mock B): each phone with its label and «Llamar», the place, the address with «Abrir en Maps» and the note. */
function DoctorCard({ doctor }: { doctor: Doctor }) {
  const maps = mapsTarget(doctor, mapsSearchUrl)
  const rows: { key: string; title: string; body: ReactNode; aside?: ReactNode }[] = []
  for (const [i, p] of doctor.phones.entries()) {
    const href = telHref(p.number)
    rows.push({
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
    })
  }
  if (doctor.place) rows.push({ key: 'place', title: DOCTORS.place, body: <span className="text-[16px] leading-normal text-body [overflow-wrap:anywhere]">{doctor.place}</span> })
  if (doctor.address || maps)
    rows.push({
      key: 'address',
      title: DOCTORS.address,
      body: doctor.address ? <span className="text-[16px] leading-normal text-body [overflow-wrap:anywhere]">{doctor.address}</span> : null,
      aside: maps ? (
        <a href={maps} target="_blank" rel="noopener noreferrer" className={outline}>
          <MapPinIcon />
          {DOCTORS.openInMaps}
        </a>
      ) : undefined,
    })
  if (doctor.note) rows.push({ key: 'note', title: DOCTORS.note, body: <span className="text-[16px] leading-normal text-body [overflow-wrap:anywhere] whitespace-pre-line">{doctor.note}</span> })
  if (rows.length === 0) return null
  return (
    <div className={`${card} px-[18px] py-1`}>
      {rows.map((r, i) => (
        <DetailRow key={r.key} title={r.title} aside={r.aside} first={i === 0}>
          {r.body}
        </DetailRow>
      ))}
    </div>
  )
}

/**
 * `/doctores/:doctorId` (specs/099, mock B): the doctor's data. A doctor someone removed, or one that is not this family's, says so with
 * a way back (the server answers the same 404/403 for both and the app never says which). «Editar» is for who can edit.
 */
export function DoctorPage() {
  const { doctorId } = useParams<{ doctorId: string }>()
  const { isDesktop: desktop } = useSidebarSession()
  const query = useDoctor(doctorId)
  const doctor = query.data?.doctor
  const missing = query.isError && query.data === undefined && ['not_found', 'forbidden'].includes((query.error as { kind?: string } | null)?.kind ?? '')
  const failed = query.isError && query.data === undefined && !missing && !needsConnection(query)

  const body = missing ? (
    <div className="flex flex-col items-start gap-3.5 rounded-[22px] border-2 border-dashed border-hint-border px-[22px] py-6">
      <p className="text-[16px] leading-normal text-body">{DOCTORS.notFound}</p>
      <Link to="/doctores" className="inline-flex min-h-11 items-center text-[15px] font-extrabold text-action underline">
        {DOCTORS.backToList}
      </Link>
    </div>
  ) : needsConnection(query) ? (
    <p className="text-base font-bold text-ink">{SCREEN_NEEDS_CONNECTION}</p>
  ) : doctor ? (
    <div className={`flex flex-col gap-4 ${desktop ? 'max-w-[438px]' : ''}`}>
      <DoctorCard doctor={doctor} />
      {query.data?.canEdit && (
        <div className="flex flex-wrap items-center gap-2.5">
          <Link to={`/doctores/${doctor.id}/editar`} className={`${outline} min-h-12 rounded-2xl px-6 text-[16px]`}>
            {DOCTORS.edit}
          </Link>
        </div>
      )}
    </div>
  ) : null

  return (
    <RoutinePageFrame
      isDesktop={desktop}
      childId={undefined}
      backLabel={DOCTORS.backList}
      backTo="/doctores"
      title={doctor?.name ?? (missing ? DOCTORS.title : undefined)}
      subtitle={doctor ? specialtyPlace(doctor.specialty, doctor.place) || undefined : undefined}
      state={failed ? 'error' : query.isPending && !missing && !needsConnection(query) ? 'loading' : undefined}
      errorWhat={DOCTORS.loadFailed}
      onRetry={() => void query.refetch()}
      phoneContent="gap-4 pt-1"
    >
      {body}
    </RoutinePageFrame>
  )
}
