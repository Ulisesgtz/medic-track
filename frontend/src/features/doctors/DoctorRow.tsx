import { Link } from 'react-router-dom'
import { CallLink } from './DoctorParts'
import { specialtyPlace } from './doctorsText'
import type { Doctor } from './types'

/**
 * One doctor of the list (mock A): the name block opens the detail and «Llamar» is a separate target that dials the FIRST phone. A
 * doctor with no phone has no button and the row keeps its height (68 px on the phone, 64 on the web, where the specialty and the
 * place are columns).
 */
export function DoctorRow({ doctor, desktop, first }: { doctor: Doctor; desktop: boolean; first: boolean }) {
  const border = first ? '' : 'border-t border-hint-edge'
  const phone = doctor.phones[0]?.number
  const call = phone ? <CallLink number={phone} name={doctor.name} /> : null
  const to = `/doctores/${doctor.id}`
  if (desktop)
    return (
      <div className={`relative grid min-h-16 grid-cols-[1.2fr_1fr_1fr_119px] items-center gap-4 px-5 hover:bg-hint ${border}`}>
        {/* The link's box is stretched over the whole row; «Llamar» sits above it. */}
        <Link
          to={to}
          className="py-4 text-[16px] font-extrabold text-ink [overflow-wrap:anywhere] after:absolute after:inset-0 after:content-[''] focus:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-action"
        >
          {doctor.name}
        </Link>
        <span className="text-[15px] text-body">{doctor.specialty || '—'}</span>
        <span className="text-[15px] text-body">{doctor.place || '—'}</span>
        <span className="flex justify-end">{phone && <CallLink number={phone} name={doctor.name} className="relative z-10" />}</span>
      </div>
    )
  const line = specialtyPlace(doctor.specialty, doctor.place)
  return (
    <div className={`flex min-h-[68px] items-center gap-2 px-4 py-[5px] hover:bg-hint ${border}`}>
      <Link to={to} className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 py-2.5">
        <span className="text-[16px] font-extrabold text-ink [overflow-wrap:anywhere]">{doctor.name}</span>
        {line && <span className="text-[14px] text-body [overflow-wrap:anywhere]">{line}</span>}
      </Link>
      {call}
    </div>
  )
}
