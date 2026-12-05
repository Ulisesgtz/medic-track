import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useUnsavedWork } from '../../shared/appVersion/unsavedWork'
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

/** The next element to focus when Tab leaves the dialog's first or last control, or null when Tab goes on its way. */
function tabTarget(focusable: HTMLElement[], active: Element | null, backwards: boolean): HTMLElement | null {
  if (focusable.length === 0) return null
  if (backwards && active === focusable[0]) return focusable[focusable.length - 1]
  if (!backwards && active === focusable[focusable.length - 1]) return focusable[0]
  return null
}

/**
 * A real dialog's keyboard: focus starts on `first`, Escape closes (never while it works), Tab stays inside and focus goes back to the
 * button that opened it.
 */
function useDialogKeyboard(dialog: RefObject<HTMLElement | null>, first: RefObject<HTMLElement | null>, opener: RefObject<HTMLElement | null>, busy: boolean, onClose: () => void) {
  const busyRef = useRef(busy)
  useEffect(() => {
    busyRef.current = busy
  })
  useEffect(() => {
    const restoreTo = opener.current
    first.current?.focus()
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (!busyRef.current) onClose()
        return
      }
      if (event.key !== 'Tab') return
      const focusable = Array.from(dialog.current?.querySelectorAll<HTMLElement>('input, button:not([disabled])') ?? [])
      const target = tabTarget(focusable, document.activeElement, event.shiftKey)
      if (!target) return
      event.preventDefault()
      target.focus()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      restoreTo?.focus()
    }
  }, [onClose, opener, dialog, first])
}

interface FieldProps {
  id: string
  label: string
  optional: boolean
  value: string
  onChange: (value: string) => void
  error?: string
  inputRef?: RefObject<HTMLInputElement | null>
  type?: string
  placeholder?: string
}

function DialogField({ id, label, optional, value, onChange, error, inputRef, type, placeholder }: FieldProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className={labelText}>
        {label} <span className="font-semibold text-muted">{optional ? DOCTORS.optional : DOCTORS.required}</span>
      </label>
      <input
        id={id}
        ref={inputRef}
        type={type}
        inputMode={type === 'tel' ? 'tel' : undefined}
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={control(error)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      {error && (
        <span id={`${id}-error`} role="alert" className={errorStyle}>
          {error}
        </span>
      )}
    </div>
  )
}

function DialogButtons({ desktop, busy, onClose, onSubmit }: { desktop: boolean; busy: boolean; onClose: () => void; onSubmit: () => void }) {
  return (
    <div className={`mt-1.5 flex ${desktop ? 'justify-end gap-3' : 'gap-2.5'}`}>
      <button
        type="button"
        onClick={onClose}
        disabled={busy}
        className={`min-h-12 cursor-pointer rounded-2xl border-2 border-action text-base font-extrabold text-action transition-colors duration-200 hover:bg-hint focus:outline-none focus-visible:ring-2 focus-visible:ring-confirmed focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${desktop ? 'px-6' : 'shrink-0 px-6'}`}
      >
        {DOCTORS.notNow}
      </button>
      <button
        type="button"
        onClick={onSubmit}
        disabled={busy}
        className={`min-h-12 cursor-pointer rounded-2xl bg-confirmed text-base font-extrabold text-white transition-opacity duration-200 hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${desktop ? 'px-6' : 'min-w-0 flex-1'}`}
      >
        {busy ? DOCTORS.saving : DOCTORS.save}
      </button>
    </div>
  )
}

/** What the dialog writes and what saving does: checks like the directory's own form, creates the doctor (already linked) and answers. */
function useDoctorDraft({ ownerId, initialName, link, onSaved }: Pick<SaveToDirectoryDialogProps, 'ownerId' | 'initialName' | 'link' | 'onSaved'>) {
  const save = useSaveDoctor(ownerId)
  const [name, setName] = useState(initialName)
  const [specialty, setSpecialty] = useState('')
  const [phone, setPhone] = useState('')
  const [errors, setErrors] = useState<DoctorErrors>({})
  const [notice, setNotice] = useState<string | null>(null)
  // The name the dialog opens with is not something the parent typed here.
  useUnsavedWork(name !== initialName || specialty !== '' || phone !== '')

  const submit = () => {
    const values = { ...EMPTY_VALUES, name, specialty, phones: [{ number: phone, label: '' }] }
    const found = validate(values)
    setErrors(found)
    setNotice(null)
    if (Object.keys(found).length > 0) return
    save.mutate(
      { ...toInput(values), linkConsultationIds: link?.consultationIds, linkAppointmentIds: link?.appointmentIds },
      {
        onSuccess: onSaved,
        onError: (e) => {
          const failure = saveFailure(e)
          if (failure.errors) setErrors(failure.errors)
          setNotice(failure.notice ?? null)
        },
      },
    )
  }
  return { name, setName, specialty, setSpecialty, phone, setPhone, errors, notice, busy: save.isPending, submit }
}

/**
 * «Guardar en el directorio» (mock D1b; specs/099): a sheet on the phone, a dialog on the web, over the consultation or the
 * appointment that is being written. It creates the doctor with the name, the specialty and one phone and leaves it chosen; it
 * never navigates away, so nothing captured in the form is lost. «Ahora no» goes back with the written name untouched.
 */
export function SaveToDirectoryDialog({ ownerId, initialName, onSaved, onClose, link, opener }: SaveToDirectoryDialogProps) {
  const id = useId()
  const desktop = useIsDesktop()
  const draft = useDoctorDraft({ ownerId, initialName, link, onSaved })
  const dialogRef = useRef<HTMLDivElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  useBodyScrollLock()
  useDialogKeyboard(dialogRef, nameRef, opener, draft.busy, onClose)

  return createPortal(
    <div className={`fixed inset-0 z-50 flex bg-ink/70 ${desktop ? 'items-center justify-center p-6' : 'items-end'}`} onClick={() => !draft.busy && onClose()}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-body`}
        className={`${card} flex max-h-[90vh] w-full flex-col gap-4 overflow-y-auto leading-[normal] ${desktop ? 'max-w-[560px] p-7' : 'rounded-b-none rounded-t-[28px] px-5 pt-3 pb-6'}`}
        onClick={(e) => e.stopPropagation()}
      >
        {!desktop && <span aria-hidden="true" className="mx-auto h-[5px] w-10 rounded-full bg-ink/20" />}
        <div className="flex flex-col gap-1.5">
          <h2 id={`${id}-title`} className="text-[22px] leading-[1.2] font-black tracking-[-0.02em] text-ink">
            {DOCTORS.saveToDirectory}
          </h2>
          <p id={`${id}-body`} className="text-[15px] leading-normal text-body">
            {DOCTORS.saveToDirectoryBody}
          </p>
        </div>
        <DialogField id={`${id}-name`} label={DOCTORS.nameLabel} optional={false} value={draft.name} onChange={draft.setName} error={draft.errors.name} inputRef={nameRef} />
        <DialogField id={`${id}-specialty`} label={DOCTORS.specialtyLabel} optional value={draft.specialty} onChange={draft.setSpecialty} error={draft.errors.specialty} placeholder={DOCTORS.specialtyPlaceholder} />
        <DialogField id={`${id}-phone`} label={DOCTORS.phoneLabel} optional value={draft.phone} onChange={draft.setPhone} error={draft.errors.phone0} type="tel" placeholder={DOCTORS.numberPlaceholder} />
        {draft.notice && (
          <p role="alert" className={errorStyle}>
            {draft.notice}
          </p>
        )}
        <DialogButtons desktop={desktop} busy={draft.busy} onClose={onClose} onSubmit={draft.submit} />
      </div>
    </div>,
    document.body,
  )
}
