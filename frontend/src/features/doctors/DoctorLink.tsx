import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import type { Account } from '../home/types'
import { DOCTORS } from './doctorsText'
import { doctorsAccess } from './doctorsAccess'
import { CallLink } from './DoctorParts'
import { SaveToDirectoryDialog } from './SaveToDirectoryDialog'
import type { DoctorRef } from './types'

interface DoctorLinkProps {
  /** The name the parent wrote: always shown, linked or not. */
  name: string
  /** The directory doctor while the link is valid (specs/099); absent, null or an older answer = only the name. */
  doctor?: DoctorRef | null
  /** What «Guardar en el directorio» links the new doctor to. */
  target: { kind: 'consultation' | 'appointment'; id: string }
  /** The screen allows changing this consultation or appointment (the directory's own rule is applied on top). */
  canSave: boolean
  /** The name's text classes (each screen has its own size). */
  nameClassName?: string
  /** Shows the small «Doctor» label above (the consultation's data). */
  labeled?: boolean
}

/**
 * The doctor of a consultation or of an appointment (specs/099, mock E, E1 and E2). With a doctor of the directory: the name is a
 * 44 px link to its detail (when the person can open the directory) with the specialty and «Llamar» when there is a phone. With a name
 * written by hand: plain text, and «Guardar en el directorio» for who can add doctors, which creates the doctor already linked to this
 * consultation or appointment. Never any judgment of the doctor (Principio I).
 */
export function DoctorLink({ name, doctor, target, canSave, nameClassName = 'text-[17px] font-extrabold text-ink', labeled = false }: DoctorLinkProps) {
  // Reads the account the screen already loaded; it never asks for it.
  const account = useQuery<Account>({ queryKey: ['accounts', 'me'], enabled: false }).data
  const access = doctorsAccess(account)
  const [saving, setSaving] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)

  const label = labeled && <span className="text-[13px] font-bold text-muted">{DOCTORS.doctorLabel}</span>
  if (doctor) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex min-w-0 flex-col">
          {label}
          {access.canView ? (
            <Link to={`/doctores/${doctor.id}`} className={`inline-flex min-h-11 items-center self-start hover:underline ${nameClassName} [overflow-wrap:anywhere]`}>
              {name}
            </Link>
          ) : (
            <span className={`${nameClassName} [overflow-wrap:anywhere]`}>{name}</span>
          )}
          {doctor.specialty && <span className="text-[14px] text-body [overflow-wrap:anywhere]">{doctor.specialty}</span>}
        </div>
        {doctor.phone && <CallLink number={doctor.phone} name={name} />}
      </div>
    )
  }

  const showSave = canSave && access.canEdit && access.ownerId !== undefined && name.trim() !== ''
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <div className="flex min-w-0 flex-col">
        {label}
        <span className={`${nameClassName} [overflow-wrap:anywhere]`}>{name}</span>
      </div>
      {showSave && (
        <button
          ref={opener}
          type="button"
          onClick={() => setSaving(true)}
          className="min-h-11 cursor-pointer rounded-xl border-2 border-action px-4 text-[14px] font-extrabold text-action transition-colors duration-200 hover:bg-hint focus:outline-none focus-visible:ring-2 focus-visible:ring-action"
        >
          {DOCTORS.saveToDirectory}
        </button>
      )}
      {saving && access.ownerId && (
        <SaveToDirectoryDialog
          ownerId={access.ownerId}
          initialName={name.trim()}
          opener={opener}
          link={target.kind === 'consultation' ? { consultationIds: [target.id] } : { appointmentIds: [target.id] }}
          onClose={() => setSaving(false)}
          // The doctor lists and the consultation or appointment are asked again by the save itself (hooks.ts), so the name becomes the link.
          onSaved={() => setSaving(false)}
        />
      )}
    </div>
  )
}
