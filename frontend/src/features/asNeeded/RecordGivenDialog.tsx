import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog'
import { fieldModal, fieldMultiline, labelClass } from '../../shared/ui/formStyles'
import { TimeField } from '../../shared/ui/TimeField'
import { useBodyScrollLock } from '../../shared/ui/useBodyScrollLock'
import { useIsDesktop } from '../../shared/ui/useIsDesktop'
import { formatTime } from '../../shared/date'
import type { GivenInput } from './api'
import { failureText } from './failureText'
import { useDeleteGiven, useRecordGiven, useUpdateGiven } from './hooks'
import { AS_NEEDED } from './asNeededText'
import { defaultGivenAt, givenAtOf, localDay, recentByOther } from './logic'
import type { AsNeededInfo, GivenDose } from './types'

interface RecordGivenDialogProps {
  consultationId: string
  medicationId: string
  /** Registering a new one, or correcting this one (then «Borrar toma» is offered too). */
  editing?: GivenDose
  /** What is already registered: a recent one by somebody else asks «¿Registrar otra?» before saving. */
  info?: AsNeededInfo | null
  onClose: () => void
  /** The button that opened this: the focus goes back to it. */
  opener: RefObject<HTMLElement | null>
}

function initialValues(editing: GivenDose | undefined) {
  const at = editing ? new Date(editing.givenAt) : new Date()
  return { ...defaultGivenAt(at), note: editing?.note ?? '' }
}

type Values = ReturnType<typeof initialValues>
type Step = 'form' | 'ask' | 'delete'

const FOCUSABLE = 'input, textarea, button:not([disabled])'

/** Tab at the last control goes to the first and Shift+Tab at the first to the last, so the focus never leaves the dialog. */
function trapTab(event: KeyboardEvent, dialog: HTMLElement | null) {
  const focusable = Array.from(dialog?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])
  if (focusable.length === 0) return
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  const edge = event.shiftKey ? first : last
  if (document.activeElement !== edge) return
  event.preventDefault()
  ;(event.shiftKey ? last : first).focus()
}

/**
 * Escape closes (unless saving), Tab stays inside, the focus goes to the first field and comes back to the opener when the form
 * closes. `busy` and `onClose` change while it is open: they are read through a ref so the effect (and its first-field focus) runs
 * only when the form appears or goes away.
 */
function useFormFocus(active: boolean, busy: boolean, onClose: () => void, opener: RefObject<HTMLElement | null>, dialogRef: RefObject<HTMLDivElement | null>) {
  const latest = useRef({ busy, onClose })
  useEffect(() => {
    latest.current = { busy, onClose }
  })
  useEffect(() => {
    if (!active) return
    const restoreTo = opener.current
    dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus()
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && !latest.current.busy) latest.current.onClose()
      else if (event.key === 'Tab') trapTab(event, dialogRef.current)
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      restoreTo?.focus()
    }
  }, [active, opener, dialogRef])
}

/** What is wrong with the values, in the app's words, or null. A note over 200 characters is checked as the server does. */
function problemWith(givenAt: Date | null, note: string): string | null {
  if (!givenAt) return AS_NEEDED.errDate
  if (givenAt.getTime() > Date.now()) return AS_NEEDED.errFuture
  if (note.trim().length > 200) return AS_NEEDED.errNote
  return null
}

/** The three calls the dialog makes (register, correct, delete) and whether one is running. */
function useGivenCalls(consultationId: string, medicationId: string, editing: GivenDose | undefined) {
  const record = useRecordGiven(consultationId, medicationId)
  const update = useUpdateGiven(consultationId, medicationId, editing?.id ?? '')
  const remove = useDeleteGiven(consultationId, medicationId, editing?.id ?? '')
  return { save: editing ? update : record, remove, busy: record.isPending || update.isPending || remove.isPending }
}

interface FieldsProps {
  id: string
  desktop: boolean
  values: Values
  onChange: (patch: Partial<Values>) => void
  error: string | null
}

/** Date (native), hour (`TimeField`), the optional note with its counter and the error sentence. */
function GivenFields({ id, desktop, values, onChange, error }: FieldsProps) {
  const noteLength = values.note.length
  return (
    <>
      <div className={`flex gap-3 ${desktop ? 'flex-row' : 'flex-col'}`}>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <label htmlFor={`${id}-date`} className={labelClass}>
            {AS_NEEDED.date}
          </label>
          <input id={`${id}-date`} type="date" max={localDay(new Date())} value={values.date} onChange={(e) => onChange({ date: e.target.value })} className={`${fieldModal} appearance-none`} />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor={`${id}-time`} className={labelClass}>
            {AS_NEEDED.time}
          </label>
          <TimeField id={`${id}-time`} value={values.time} onChange={(time) => onChange({ time })} panelWidth={desktop ? 372 : 314} />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-note`} className={labelClass}>
          {AS_NEEDED.note} <span className="font-medium text-muted">{AS_NEEDED.optional}</span>
        </label>
        <textarea
          id={`${id}-note`}
          rows={2}
          maxLength={200}
          placeholder={AS_NEEDED.notePlaceholder}
          value={values.note}
          onChange={(e) => onChange({ note: e.target.value })}
          className={`${fieldMultiline} text-[15px]`}
        />
        {noteLength >= 160 && <p className="text-[13px] font-semibold text-slate-600">{AS_NEEDED.noteCount(noteLength)}</p>}
      </div>

      {error && (
        <p role="alert" className="text-[13px] font-semibold text-red-700">
          {error}
        </p>
      )}
    </>
  )
}

const solid =
  'min-h-12 cursor-pointer rounded-2xl bg-confirmed text-base font-extrabold text-white transition-opacity duration-200 hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60'
const outline =
  'min-h-12 cursor-pointer rounded-2xl border-2 border-action text-base font-extrabold text-action transition-colors duration-200 hover:bg-hint focus:outline-none focus-visible:ring-2 focus-visible:ring-confirmed focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60'

interface ActionsProps {
  desktop: boolean
  busy: boolean
  editing: boolean
  onDelete: () => void
  onCancel: () => void
  onSave: () => void
}

/** «Borrar toma» (only when correcting), «Cancelar» and the one solid «Guardar». */
function GivenActions({ desktop, busy, editing, onDelete, onCancel, onSave }: ActionsProps) {
  return (
    <div className={`mt-1.5 flex gap-3 ${desktop ? 'justify-end' : 'flex-col-reverse gap-2.5'}`}>
      {editing && (
        <button type="button" disabled={busy} onClick={onDelete} className={`${outline} ${desktop ? 'mr-auto px-6' : ''}`}>
          {AS_NEEDED.deleteDose}
        </button>
      )}
      <button type="button" disabled={busy} onClick={onCancel} className={`${outline} ${desktop ? 'px-6' : ''}`}>
        {AS_NEEDED.cancel}
      </button>
      <button type="button" disabled={busy} onClick={onSave} className={`${solid} ${desktop ? 'px-6' : 'w-full'}`}>
        {busy ? AS_NEEDED.saving : AS_NEEDED.save}
      </button>
    </div>
  )
}

interface FrameProps {
  id: string
  desktop: boolean
  busy: boolean
  title: string
  onClose: () => void
  dialogRef: RefObject<HTMLDivElement | null>
  children: ReactNode
}

/** The sheet (phone) or dialog (web) frame with its title and «×». */
function DialogFrame({ id, desktop, busy, title, onClose, dialogRef, children }: FrameProps) {
  return createPortal(
    <div className={`fixed inset-0 z-50 flex bg-band/70 ${desktop ? 'items-center justify-center p-6' : 'items-end p-4'}`} onClick={() => !busy && onClose()}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        className={`flex max-h-[90vh] w-full flex-col gap-4 overflow-y-auto rounded-3xl bg-surface shadow-2xl ${desktop ? 'max-w-[560px] p-7' : 'p-6 pb-7'}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id={`${id}-title`} className="mt-2 text-2xl leading-[1.2] font-black tracking-[-0.02em] text-ink">
            {title}
          </h2>
          <button
            type="button"
            aria-label={AS_NEEDED.close}
            onClick={onClose}
            disabled={busy}
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-[26px] leading-none font-bold text-ink hover:bg-hint focus:outline-none focus-visible:ring-2 focus-visible:ring-action disabled:opacity-60"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

/**
 * Registers, or corrects, one time an «en caso de» medication was given (specs/095): the date (native) and the hour (the app's
 * `TimeField`) start with now, and a note. A sheet from the bottom on the phone, a dialog on the web. Saving asks first if somebody
 * else registered one in the last 10 minutes; it never blocks (two real doses are valid). Words only say what was registered.
 */
export function RecordGivenDialog({ consultationId, medicationId, editing, info = null, onClose, opener }: RecordGivenDialogProps) {
  const id = useId()
  const desktop = useIsDesktop()
  const dialogRef = useRef<HTMLDivElement>(null)
  const [values, setValues] = useState(() => initialValues(editing))
  const [step, setStep] = useState<Step>('form')
  const [error, setError] = useState<string | null>(null)
  const calls = useGivenCalls(consultationId, medicationId, editing)
  useBodyScrollLock()
  useFormFocus(step === 'form', calls.busy, onClose, opener, dialogRef)

  const givenAt = givenAtOf(values.date, values.time)
  const change = (patch: Partial<Values>) => {
    setError(null)
    setValues((v) => ({ ...v, ...patch }))
  }

  function send(at: Date) {
    const input: GivenInput = { givenAt: at.toISOString(), note: values.note.trim() || null, utcOffsetMinutes: -at.getTimezoneOffset() }
    calls.save.mutate(input, {
      onSuccess: onClose,
      onError: (e) => {
        setStep('form')
        setError(failureText(e, AS_NEEDED.saveFailed))
      },
    })
  }

  function save() {
    const problem = problemWith(givenAt, values.note)
    if (problem || !givenAt) return setError(problem)
    if (!editing && recentByOther(info, new Date())) return setStep('ask')
    send(givenAt)
  }

  const recent = step === 'ask' ? recentByOther(info, new Date()) : null
  if (recent && givenAt) {
    return (
      <ConfirmDialog
        title={AS_NEEDED.recentTitle(recent.recordedByName ?? '', formatTime(recent.givenAt))}
        confirmLabel={AS_NEEDED.recentConfirm}
        busyLabel={AS_NEEDED.saving}
        tone="ink"
        busy={calls.busy}
        error={error}
        onConfirm={() => send(givenAt)}
        onCancel={() => setStep('form')}
        opener={opener}
      />
    )
  }
  if (step === 'delete') {
    return (
      <ConfirmDialog
        title={AS_NEEDED.deleteDose}
        body={AS_NEEDED.deleteBody}
        confirmLabel={AS_NEEDED.deleteConfirm}
        busyLabel={AS_NEEDED.saving}
        tone="ink"
        busy={calls.busy}
        error={error}
        onConfirm={() => calls.remove.mutate(undefined, { onSuccess: onClose, onError: (e) => setError(failureText(e, AS_NEEDED.deleteFailed)) })}
        onCancel={() => setStep('form')}
        opener={opener}
      />
    )
  }

  return (
    <DialogFrame id={id} desktop={desktop} busy={calls.busy} title={editing ? AS_NEEDED.dialogEditTitle : AS_NEEDED.dialogTitle} onClose={onClose} dialogRef={dialogRef}>
      <GivenFields id={id} desktop={desktop} values={values} onChange={change} error={error} />
      <GivenActions desktop={desktop} busy={calls.busy} editing={!!editing} onDelete={() => setStep('delete')} onCancel={onClose} onSave={save} />
    </DialogFrame>
  )
}
