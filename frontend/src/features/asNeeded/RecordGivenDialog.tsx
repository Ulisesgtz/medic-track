import { useEffect, useId, useRef, useState, type RefObject } from 'react'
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
  const [step, setStep] = useState<'form' | 'ask' | 'delete'>('form')
  const [error, setError] = useState<string | null>(null)
  const record = useRecordGiven(consultationId, medicationId)
  const update = useUpdateGiven(consultationId, medicationId, editing?.id ?? '')
  const remove = useDeleteGiven(consultationId, medicationId, editing?.id ?? '')
  const busy = record.isPending || update.isPending || remove.isPending
  const showingForm = step === 'form'
  useBodyScrollLock()

  useEffect(() => {
    if (!showingForm) return
    const restoreTo = opener.current
    dialogRef.current?.querySelector<HTMLElement>('input, textarea, button')?.focus()
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      restoreTo?.focus()
    }
  }, [showingForm, busy, onClose, opener])

  const givenAt = givenAtOf(values.date, values.time)
  const set = (patch: Partial<typeof values>) => {
    setError(null)
    setValues((v) => ({ ...v, ...patch }))
  }

  function save() {
    if (!givenAt) return setError(AS_NEEDED.errDate)
    if (givenAt.getTime() > Date.now()) return setError(AS_NEEDED.errFuture)
    if (values.note.trim().length > 200) return setError(AS_NEEDED.errNote)
    if (!editing && recentByOther(info, new Date())) return setStep('ask')
    send(givenAt)
  }

  function send(at: Date) {
    const input: GivenInput = { givenAt: at.toISOString(), note: values.note.trim() || null, utcOffsetMinutes: -at.getTimezoneOffset() }
    const mutation = editing ? update : record
    mutation.mutate(input, {
      onSuccess: onClose,
      onError: (e) => {
        setStep('form')
        setError(failureText(e, AS_NEEDED.saveFailed))
      },
    })
  }

  const recent = step === 'ask' ? recentByOther(info, new Date()) : null
  if (step === 'ask' && recent && givenAt) {
    return (
      <ConfirmDialog
        title={AS_NEEDED.recentTitle(recent.recordedByName ?? '', formatTime(recent.givenAt))}
        confirmLabel={AS_NEEDED.recentConfirm}
        busyLabel={AS_NEEDED.saving}
        tone="ink"
        busy={busy}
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
        busy={busy}
        error={error}
        onConfirm={() =>
          remove.mutate(undefined, {
            onSuccess: onClose,
            onError: (e) => setError(failureText(e, AS_NEEDED.deleteFailed)),
          })
        }
        onCancel={() => setStep('form')}
        opener={opener}
      />
    )
  }

  const solid =
    'min-h-12 cursor-pointer rounded-2xl bg-confirmed text-base font-extrabold text-white transition-opacity duration-200 hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60'
  const outline =
    'min-h-12 cursor-pointer rounded-2xl border-2 border-action text-base font-extrabold text-action transition-colors duration-200 hover:bg-hint focus:outline-none focus-visible:ring-2 focus-visible:ring-confirmed focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60'
  const noteLength = values.note.length

  return createPortal(
    <div className={`fixed inset-0 z-50 flex bg-ink/70 ${desktop ? 'items-center justify-center p-6' : 'items-end p-4'}`} onClick={() => !busy && onClose()}>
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
            {editing ? AS_NEEDED.dialogEditTitle : AS_NEEDED.dialogTitle}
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

        <div className={`flex gap-3 ${desktop ? 'flex-row' : 'flex-col'}`}>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <label htmlFor={`${id}-date`} className={labelClass}>
              {AS_NEEDED.date}
            </label>
            <input id={`${id}-date`} type="date" max={localDay(new Date())} value={values.date} onChange={(e) => set({ date: e.target.value })} className={`${fieldModal} appearance-none`} />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor={`${id}-time`} className={labelClass}>
              {AS_NEEDED.time}
            </label>
            <TimeField id={`${id}-time`} value={values.time} onChange={(time) => set({ time })} panelWidth={desktop ? 372 : 314} />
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
            onChange={(e) => set({ note: e.target.value })}
            className={`${fieldMultiline} text-[15px]`}
          />
          {noteLength >= 160 && <p className="text-[13px] font-semibold text-slate-600">{AS_NEEDED.noteCount(noteLength)}</p>}
        </div>

        {error && (
          <p role="alert" className="text-[13px] font-semibold text-red-700">
            {error}
          </p>
        )}

        <div className={`mt-1.5 flex gap-3 ${desktop ? 'justify-end' : 'flex-col-reverse gap-2.5'}`}>
          {editing && (
            <button type="button" disabled={busy} onClick={() => setStep('delete')} className={`${outline} ${desktop ? 'mr-auto px-6' : ''}`}>
              {AS_NEEDED.deleteDose}
            </button>
          )}
          <button type="button" disabled={busy} onClick={onClose} className={`${outline} ${desktop ? 'px-6' : ''}`}>
            {AS_NEEDED.cancel}
          </button>
          <button type="button" disabled={busy} onClick={save} className={`${solid} ${desktop ? 'px-6' : 'w-full'}`}>
            {busy ? AS_NEEDED.saving : AS_NEEDED.save}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
