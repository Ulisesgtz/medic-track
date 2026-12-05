import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog'
import { isConnectionFailure } from '../../shared/offline/offlineGuard'
import { DoctorsApiError } from './api'
import { DOCTORS, removeBody, removeTitle } from './doctorsText'
import { useDeleteDoctor } from './hooks'

/** What a failed removal says: only the form's own sentences, never the server's text. */
const removeFailure = (error: unknown) =>
  isConnectionFailure(error) || (error instanceof DoctorsApiError && error.kind === 'offline') ? DOCTORS.removeNeedsConnection : DOCTORS.removeFailed

/**
 * «Quitar del directorio» (mock B2): a text button that opens a confirmation. What was written in consultations and appointments stays
 * as text (the numbers are the ones this person sees in the lists). A removed doctor is gone for good, but can be added again.
 */
export function RemoveDoctor({ doctorId, name, consultations, appointments }: { doctorId: string; name: string; consultations: number; appointments: number }) {
  const navigate = useNavigate()
  const opener = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const remove = useDeleteDoctor()
  const close = () => {
    setOpen(false)
    setError(null)
  }
  const confirm = () =>
    remove.mutate(doctorId, {
      onSuccess: () => navigate('/doctores', { replace: true }),
      onError: (e) => setError(removeFailure(e)),
    })
  return (
    <>
      <button
        ref={opener}
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 cursor-pointer items-center px-3 text-[15px] font-extrabold text-action underline underline-offset-[3px]"
      >
        {DOCTORS.remove}
      </button>
      {open && (
        <ConfirmDialog
          title={removeTitle(name)}
          body={removeBody(consultations, appointments)}
          confirmLabel={DOCTORS.remove}
          busyLabel={DOCTORS.removing}
          tone="confirmed"
          busy={remove.isPending}
          error={error}
          onConfirm={confirm}
          onCancel={close}
          opener={opener}
        />
      )}
    </>
  )
}
