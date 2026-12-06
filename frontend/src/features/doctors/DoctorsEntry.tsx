import { Link } from 'react-router-dom'
import type { Account } from '../home/types'
import { DOCTORS, doctorsSaved } from './doctorsText'
import { doctorsAccess } from './doctorsAccess'
import { useDoctors } from './hooks'

/**
 * The row «Doctores» of «Lo demás» on the home (mock G): «N doctores guardados», or «Guarda a los doctores de tu familia» when there
 * are none. Nothing is said until the list answers. The caller gives the row's classes so it looks like its neighbours.
 */
export function DoctorsEntry({ account, className, titleClass, valueClass }: { account: Account; className: string; titleClass: string; valueClass: string }) {
  const access = doctorsAccess(account)
  const doctors = useDoctors(access.ownerId, access.canView).data?.doctors
  const count = Array.isArray(doctors) ? doctors.length : undefined
  if (!access.canView) return null
  return (
    <Link to="/doctores" className={className}>
      <span className={titleClass}>{DOCTORS.title}</span>
      <span className={valueClass}>{count === undefined ? '' : doctorsSaved(count)}</span>
    </Link>
  )
}
