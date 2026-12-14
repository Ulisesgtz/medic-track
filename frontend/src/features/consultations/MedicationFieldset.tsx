import type { FieldErrors, UseFormRegister } from 'react-hook-form'
import { errorClass, fieldMedication, fieldMultiline, labelClass } from '../../shared/ui/formStyles'
import { selectedFill } from '../../shared/ui/selection'
import { AS_NEEDED } from '../asNeeded/asNeededText'
import type { ConsultationFormValues } from './ConsultationForm'
import { parsePositiveInt } from './parsePositiveInt'
import { EDIT_TEXT } from './editText'

const validPositive = (value: string) => parsePositiveInt(value) !== null

/** The longest indication the server keeps, and from where the counter shows (specs/095). */
export const INDICATION_MAX = 200
const INDICATION_COUNTER_FROM = 160

/** The schedule's rules only apply to a medication with a schedule: an «en caso de» has none (specs/095). */
const scheduled = (form: ConsultationFormValues, index: number) => form.medications[index]?.kind !== 'as_needed'
const validIndication = (value: string) => value.trim().length > 0 && value.trim().length <= INDICATION_MAX

const segment = 'min-h-11 flex-1 cursor-pointer rounded-xl border-[1.5px] px-3 text-[14px] font-extrabold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60'
const segmentOff = 'border-slate-300 bg-surface text-ink'

const field = fieldMedication
const plain = `${field} border-[1.5px] border-slate-300`
const suggestedBorder = `${field} border-2 border-bright`
const label = labelClass
const error = errorClass
const START_TIME_MESSAGE = 'Elige la hora de la primera toma.'

// Required, except on a record-only consultation (specs/024). A function, not `required`, because the field is not
// drawn while it is marked but stays registered (its typed value is kept): the rule must read the mark when it runs.
const startTimeRule = (value: string, form: ConsultationFormValues) => form.recordOnly || value.trim() !== ''

interface MedicationFieldsetProps {
  index: number
  register: UseFormRegister<ConsultationFormValues>
  errors: FieldErrors<ConsultationFormValues>
  onRemove: () => void
  /** "Quitar" only shows when there is more than one medication (mocks 04/14). */
  canRemove: boolean
  removeDisabled?: boolean
  /** Field paths the OCR filled in — rendered with the bright "to review" border. */
  suggested?: ReadonlySet<string>
  variant: 'phone' | 'desktop'
  /** A record-only consultation (specs/024) has no schedule: "Primera toma" is not drawn. */
  recordOnly?: boolean
  /**
   * Specs/051: a saved medication whose treatment was ended — its schedule (frequency, duration, first dose) can't change, its
   * name can. Read-only rather than disabled, so the saved values are still sent.
   */
  ended?: boolean
  /** Specs/051: a saved medication with a marked dose — it can't be removed, and says so where «Quitar» would be. */
  hasMarks?: boolean
  /** Specs/095: the kind chosen for this medication: with a schedule or «en caso de». */
  kind?: 'scheduled' | 'as_needed'
  onKindChange?: (kind: 'scheduled' | 'as_needed') => void
  /** Specs/095: a saved medication keeps its kind (the server answers 400 kind_change). */
  kindLocked?: boolean
  /** The indication as typed so far, for its counter. */
  indicationValue?: string
}

/**
 * One repeatable medication, built from mockups 04 (phone) and 14 (desktop):
 * a white card with the "Medicamento N" badge, "Quitar", and the fields
 * "Nombre y dosis", frequency ("c/8 h"), duration ("7 días") and — an addition
 * to the mock, because doses can't be scheduled without it — the start time
 * "Primera toma", which is required: a consultation is immutable once saved, so a
 * missing start time could never be filled in later (and without it no doses
 * or active treatment exist). Frequency and duration accept free text; the
 * first number in them is what's sent. On the web they hold a couple of digits
 * ("c/12 h", "14 días"), so they have a fixed narrow width and the name takes
 * the rest; on the phone frequency and duration take half the row each, as the
 * mock 04, and "Primera toma" (label above) is as wide as the frequency, right
 * under it.
 */
export function MedicationFieldset({
  index,
  register,
  errors,
  onRemove,
  canRemove,
  removeDisabled = false,
  suggested,
  variant,
  recordOnly = false,
  ended = false,
  hasMarks = false,
  kind = 'scheduled',
  onKindChange,
  kindLocked = false,
  indicationValue = '',
}: MedicationFieldsetProps) {
  const asNeeded = kind === 'as_needed'
  const medErrors = errors.medications?.[index]
  const fixed = ended ? 'cursor-not-allowed bg-slate-50 text-slate-500' : ''
  const cls = (name: string) =>
    `${suggested?.has(`medications.${index}.${name}`) ? suggestedBorder : plain} ${name === 'name' ? '' : fixed}`
  const endedNote = ended ? `medications.${index}.ended` : undefined
  const id = (name: string) => `medications.${index}.${name}`
  const desktop = variant === 'desktop'

  return (
    <fieldset
      data-testid={`medication-fieldset-${index}`}
      aria-labelledby={`medication-title-${index}`}
      className={`flex min-w-0 flex-col rounded-3xl bg-surface shadow-[0_8px_20px_rgba(4,37,43,0.07)] ${
        desktop ? '@container gap-4 p-6' : 'gap-3.5 p-5'
      }`}
    >
      <div className="flex items-center justify-between">
        <span
          id={`medication-title-${index}`}
          className="rounded-full bg-action px-3 py-1.5 text-xs font-extrabold tracking-wider text-on-action uppercase"
        >
          Medicamento {index + 1}
        </span>
        {canRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label="Quitar medicamento"
            disabled={removeDisabled}
            className="min-h-11 cursor-pointer px-1 text-[13px] font-bold text-red-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Quitar
          </button>
        )}
        {hasMarks && <span className="text-right text-[13px] font-semibold text-slate-600">{EDIT_TEXT.cantRemove}</span>}
      </div>

      <div role="group" aria-label={AS_NEEDED.kindLabel} className="flex gap-2">
        {(['scheduled', 'as_needed'] as const).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={kind === option}
            disabled={kindLocked}
            aria-describedby={kindLocked ? `kind-fixed-${index}` : undefined}
            onClick={() => onKindChange?.(option)}
            className={`${segment} ${kind === option ? selectedFill : segmentOff}`}
          >
            {option === 'scheduled' ? AS_NEEDED.scheduledOption : AS_NEEDED.asNeededOption}
          </button>
        ))}
      </div>
      {kindLocked && (
        <p id={`kind-fixed-${index}`} className="-mt-1 text-[13px] font-semibold text-slate-600">
          {AS_NEEDED.kindFixed}
        </p>
      )}

      <div
        className={
          asNeeded
            ? 'flex min-w-0 flex-col gap-3.5'
            : desktop
            ? 'grid min-w-0 gap-4 sm:grid-cols-[minmax(0,1fr)_7rem_7rem] @min-[720px]:grid-cols-[minmax(0,1fr)_7rem_7rem_10rem]'
            : 'flex min-w-0 flex-col gap-3.5'
        }
      >
        <div className="flex min-w-0 flex-col gap-2">
          <label htmlFor={id('name')} className={desktop ? label : 'sr-only'}>
            Nombre y dosis
          </label>
          <input
            id={id('name')}
            placeholder={desktop ? 'Amoxicilina 250 mg' : 'Nombre y dosis'}
            size={1}
            className={`${cls('name')} font-semibold`}
            {...register(`medications.${index}.name`, { required: true })}
          />
          {medErrors?.name && <p className={error}>Escribe el nombre del medicamento.</p>}
        </div>

        {!asNeeded && (
        <div className={desktop ? 'contents' : 'flex gap-2.5'}>
          <div className={`flex min-w-0 flex-col gap-2 ${desktop ? '' : 'flex-1'}`}>
            <label htmlFor={id('frequencyHours')} className={desktop ? label : 'sr-only'}>
              Frecuencia
            </label>
            <input
              id={id('frequencyHours')}
              placeholder="c/8 h"
              size={1}
              inputMode="numeric"
              readOnly={ended}
              aria-describedby={endedNote}
              className={`${cls('frequencyHours')} text-[15px]`}
              {...register(`medications.${index}.frequencyHours`, { validate: (value, form) => !scheduled(form, index) || validPositive(value) })}
            />
            {medErrors?.frequencyHours && <p className={error}>Escribe cada cuántas horas (ej. 8).</p>}
          </div>
          <div className={`flex min-w-0 flex-col gap-2 ${desktop ? '' : 'flex-1'}`}>
            <label htmlFor={id('durationDays')} className={desktop ? label : 'sr-only'}>
              Duración
            </label>
            <input
              id={id('durationDays')}
              placeholder="7 días"
              size={1}
              inputMode="numeric"
              readOnly={ended}
              aria-describedby={endedNote}
              className={`${cls('durationDays')} text-[15px]`}
              {...register(`medications.${index}.durationDays`, { validate: (value, form) => !scheduled(form, index) || validPositive(value) })}
            />
            {medErrors?.durationDays && <p className={error}>Escribe cuántos días (ej. 7).</p>}
          </div>
          {desktop && !recordOnly && (
            // Not in the mock's row of three. With room (the card is 720px wide or more) it is a fourth
            // column of the same row; otherwise it goes to a second row, under "Frecuencia" and "Duración".
            <div className="flex min-w-0 flex-col gap-2 sm:col-span-2 sm:col-start-2 @min-[720px]:col-span-1 @min-[720px]:col-start-auto">
              <label htmlFor={id('startTime')} className={label}>
                Primera toma
              </label>
              <input
                id={id('startTime')}
                type="time"
                size={1}
                readOnly={ended}
                aria-describedby={endedNote}
                className={`${plain} ${fixed} text-[15px]`}
                {...register(`medications.${index}.startTime`, { validate: (value, form) => !scheduled(form, index) || startTimeRule(value, form) })}
              />
              {medErrors?.startTime && <p className={error}>{START_TIME_MESSAGE}</p>}
            </div>
          )}
        </div>
        )}
      </div>

      {asNeeded && (
        <div className="flex min-w-0 flex-col gap-2">
          <label htmlFor={id('indication')} className={label}>
            {AS_NEEDED.indication}
          </label>
          <textarea
            id={id('indication')}
            rows={2}
            maxLength={INDICATION_MAX}
            aria-describedby={`indication-help-${index}`}
            className={`${fieldMultiline} text-[15px] ${suggested?.has(id('indication')) ? 'border-2 border-bright' : ''}`}
            {...register(`medications.${index}.indication`, { validate: (value, form) => scheduled(form, index) || validIndication(value) })}
          />
          <p id={`indication-help-${index}`} className="text-[13px] text-slate-600">
            {AS_NEEDED.indicationHelp}
            {indicationValue.length >= INDICATION_COUNTER_FROM && <span className="ml-2 font-semibold">{AS_NEEDED.indicationCount(indicationValue.length)}</span>}
          </p>
          {medErrors?.indication && <p className={error}>{AS_NEEDED.errIndication}</p>}
        </div>
      )}

      {!desktop && !recordOnly && !asNeeded && (
        // Half the row minus half the 10px gap: exactly the width of the frequency field above.
        <div className="flex w-[calc(50%-5px)] min-w-0 flex-col gap-2">
          <label htmlFor={id('startTime')} className={label}>
            Primera toma
          </label>
          <input
            id={id('startTime')}
            type="time"
            size={1}
            readOnly={ended}
            aria-describedby={endedNote}
            // iOS Safari draws time inputs with their own minimum width and ignores the box's: without
            // appearance-none the field ran past the card's edge on the iPhone.
            className={`${plain} ${fixed} appearance-none text-[15px] [&::-webkit-date-and-time-value]:text-left`}
            {...register(`medications.${index}.startTime`, { validate: (value, form) => !scheduled(form, index) || startTimeRule(value, form) })}
          />
          {medErrors?.startTime && <p className={error}>{START_TIME_MESSAGE}</p>}
        </div>
      )}

      {ended && (
        <p id={endedNote} className="text-[13px] font-semibold text-slate-600">
          {EDIT_TEXT.ended}
        </p>
      )}
    </fieldset>
  )
}
