import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useIsDesktop } from '../../shared/ui/useIsDesktop'
import { useBodyScrollLock } from '../../shared/ui/useBodyScrollLock'
import { EMPTY_VALUES, toInput, validate, type DoctorErrors } from './doctorForm'
import { DOCTORS } from './doctorsText'
import { card, errorStyle, fieldDoctor, fieldInvalid } from './doctorStyles'
import { useSaveDoctor } from './hooks'
import { saveFailure } from './saveFailure'
import type { Doctor } from './types'

interface SaveToDirectoryDialogProps {
  ownerId: string
  /** What was already written in the field: the name starts filled (mock D1b). */
  initialName: string
  /** The doctor was created: the field leaves it chosen, nothing else moves. */
  onSaved: (doctor: Doctor) => void
  onClose: () => void
  /** The consultation or appointment the doctor is made for: saved already linked to it (mock E1 and E2). */
  link?: { consultationIds?: string[]; appointmentIds?: string[] }
  /** The button that opened this: focus goes back to it. */
  opener: RefObject<HTMLElement | null>
}

const labelText = 'text-[13px] font-bold text-ink'
const control = (error: string | undefined) => `${fieldDoctor} ${error ? fieldInvalid : ''}`

/**
 * «Guardar en el directorio» (mock D1b; specs/099): a sheet on the phone, a dialog on the web, over the consultation or the
 * appointment that is being written. It creates the doctor with the name, the specialty and one phone and leaves it chosen; it
 * never navigates away, so nothing captured in the form is lost. «Ahora no» goes back with the written name untouched.
 */
export function SaveToDirectoryDialog({ ownerId, initialName, onSaved, onClose, link, opener }: SaveToDirectoryDialogProps) {
  const id = useId()
  const desktop = useIsDesktop()
  const save = useSaveDoctor(ownerId)
  const dialogRef = useRef<HTMLDivElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(initialName)
  const [specialty, setSpecialty] = useState('')
  const [phone, setPhone] = useState('')
  const [errors, setErrors] = useState<DoctorErrors>({})
  const [notice, setNotice] = useState<string | null>(null)
  const busy = save.isPending
  const busyRef = useRef(busy)
  useEffect(() => {
    busyRef.current = busy
  })
  useBodyScrollLock()

  useEffect(() => {
    const restoreTo = opener.current
    nameRef.current?.focus()
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (!busyRef.current) onClose()
        return
      }
      if (event.key !== 'Tab') return
      const focusable = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('input, button:not([disabled])') ?? [])
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement
      if (event.shiftKey && active === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      restoreTo?.focus()
    }
  }, [onClose, opener])

  const submit = () => {
    const values = { ...EMPTY_VALUES, name, specialty, phones: [{ number: phone, label: '' }] }
    const found = validate(values)
    setErrors(found)
    setNotice(null)
    if (Object.keys(found).length > 0) return
    save.mutate({ ...toInput(values), linkConsultationIds: link?.consultationIds, linkAppointmentIds: link?.appointmentIds }, {
      onSuccess: onSaved,
      onError: (e) => {
        const failure = saveFailure(e)
        if (failure.errors) setErrors(failure.errors)
        setNotice(failure.notice ?? null)
      },
    })
  }

  const field = (suffix: string, label: string, optional: boolean, value: string, set: (v: string) => void, error: string | undefined, extra: object = {}) => (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={`${id}-${suffix}`} className={labelText}>
        {label} <span className="font-semibold text-muted">{optional ? DOCTORS.optional : DOCTORS.required}</span>
      </label>
      <input
        id={`${id}-${suffix}`}
        ref={suffix === 'name' ? nameRef : undefined}
        autoComplete="off"
        value={value}
        onChange={(e) => set(e.target.value)}
        className={control(error)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-${suffix}-error` : undefined}
        {...extra}
      />
      {error && (
        <span id={`${id}-${suffix}-error`} role="alert" className={errorStyle}>
          {error}
        </span>
      )}
    </div>
  )

  return createPortal(
    <div className={`fixed inset-0 z-50 flex bg-ink/70 ${desktop ? 'items-center justify-center p-6' : 'items-end p-4'}`} onClick={() => !busy && onClose()}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-body`}
        className={`${card} flex max-h-[90vh] w-full flex-col gap-4 overflow-y-auto ${desktop ? 'max-w-[560px] p-7' : 'p-6 pb-7'}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-col gap-1.5">
          <h2 id={`${id}-title`} className="text-2xl leading-[1.2] font-black tracking-[-0.02em] text-ink">
            {DOCTORS.saveToDirectory}
          </h2>
          <p id={`${id}-body`} className="text-[15px] leading-normal text-body">
            {DOCTORS.saveToDirectoryBody}
          </p>
        </div>
        {field('name', DOCTORS.nameLabel, false, name, (v) => setName(v), errors.name)}
        {field('specialty', DOCTORS.specialtyLabel, true, specialty, setSpecialty, errors.specialty, { placeholder: DOCTORS.specialtyPlaceholder })}
        {field('phone', DOCTORS.phoneLabel, true, phone, setPhone, errors.phone0, { type: 'tel', inputMode: 'tel', placeholder: DOCTORS.numberPlaceholder })}
        {notice && (
          <p role="alert" className={errorStyle}>
            {notice}
          </p>
        )}
        <div className={`mt-1.5 flex gap-3 ${desktop ? 'justify-end' : 'flex-col-reverse gap-2.5'}`}>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className={`min-h-12 cursor-pointer rounded-2xl border-2 border-action text-base font-extrabold text-action transition-colors duration-200 hover:bg-hint focus:outline-none focus-visible:ring-2 focus-visible:ring-confirmed focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${desktop ? 'px-6' : ''}`}
          >
            {DOCTORS.notNow}
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={busy}
            className={`min-h-12 cursor-pointer rounded-2xl bg-confirmed text-base font-extrabold text-white transition-opacity duration-200 hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${desktop ? 'px-6' : 'w-full'}`}
          >
            {busy ? DOCTORS.saving : DOCTORS.save}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
