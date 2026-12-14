import { TimeField } from '../../shared/ui/TimeField'
import { fieldGrowth, fieldGrowthError, fieldGrowthInput } from '../../shared/ui/formStyles'
import { selectedFill } from '../../shared/ui/selection'
import { SymptomPicker } from '../consultations/SymptomPicker'
import type { ConsultationSummary } from '../consultations/types'
import { formatDateShortNoPad } from '../../shared/date'
import type { FormErrors, FormValues } from './illnessForm'
import { ILLNESS, siteName } from './illnessLogText'
import { MEASURE_SITES, type MeasureSite } from './types'

const label = 'text-[15px] font-extrabold text-ink'
const optional = <span className="font-medium text-body"> {ILLNESS.optional}</span>
const siteChip =
  'min-h-11 cursor-pointer rounded-full border-[1.5px] px-4 text-[15px] font-bold transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50'
const siteOff = 'border-field-border bg-surface text-ink hover:border-action hover:bg-hint'
const input =
  'min-h-12 w-full min-w-0 rounded-[14px] border-[1.5px] bg-surface px-4 text-[17px] text-ink focus:border-2 focus:border-ink focus:outline-none'

function ErrorLine({ id, text }: { id: string; text: string | undefined }) {
  if (!text) return null
  return (
    <p id={id} role="alert" tabIndex={-1} className="flex items-start gap-1.5 text-[14px] leading-[1.4] font-semibold text-error focus:outline-none">
      <span aria-hidden="true" className="mt-px flex size-[18px] flex-none items-center justify-center rounded-full bg-error text-[12px] font-black text-on-error">
        !
      </span>
      {text}
    </p>
  )
}

interface IllnessLogFormProps {
  values: FormValues
  errors: FormErrors
  onChange: (patch: Partial<FormValues>) => void
  variant: 'phone' | 'desktop'
  /** The latest day that can be chosen (the device's today). */
  today: string
  /** The earliest day (the child's birth). */
  birthDate?: string
  /** Of the person themself (the question changes its person). */
  personal?: boolean
  /** The consultations that can be linked, newest first; none = the choice is not drawn. */
  consultations: ConsultationSummary[]
}

interface FieldProps {
  values: FormValues
  errors: FormErrors
  onChange: (patch: Partial<FormValues>) => void
  desktop: boolean
}

/**
 * The fields of «Anotar» and «Corregir» (specs/082, contracts/ui.md): the day and hour (now by default), the temperature with the
 * place it was taken, the symptoms of the catalog, a note and the consultation it is linked to. Controlled: the page owns the values.
 */
export function IllnessLogForm({ values, errors, onChange, variant, today, birthDate, personal = false, consultations }: IllnessLogFormProps) {
  const field = { values, errors, onChange, desktop: variant === 'desktop' }
  return (
    <div className="flex flex-col gap-[18px]">
      <DateTimeFields {...field} today={today} birthDate={birthDate} />
      <TemperatureField {...field} />
      <SiteField {...field} />
      <SymptomPicker value={values.symptoms} onChange={(symptoms) => onChange({ symptoms })} variant={variant} legend={personal ? ILLNESS.symptomsPerson : ILLNESS.symptoms} />
      <NoteField {...field} />
      <ConsultationField {...field} consultations={consultations} />
      <ErrorLine id="illness-entry-error" text={errors.entry} />
    </div>
  )
}

function DateTimeFields({ values, errors, onChange, desktop, today, birthDate }: FieldProps & { today: string; birthDate?: string }) {
  const describedBy = errors.recordedAt ? 'illness-recorded-error' : undefined
  return (
    <>
      <div className={`grid items-start gap-3 ${desktop ? 'grid-cols-[220px_160px] gap-4' : 'grid-cols-1'}`}>
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor="illness-date" className={label}>
            {ILLNESS.date}
          </label>
          <input
            id="illness-date"
            type="date"
            min={birthDate || undefined}
            max={today}
            value={values.date}
            onChange={(e) => onChange({ date: e.target.value })}
            className={`${input} appearance-none ${errors.recordedAt ? 'border-error' : 'border-field-edge'}`}
            aria-invalid={!!errors.recordedAt}
            aria-describedby={describedBy}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor="illness-time" className={label}>
            {ILLNESS.time}
          </label>
          <TimeField id="illness-time" value={values.time} onChange={(time) => onChange({ time })} invalid={!!errors.recordedAt} describedBy={describedBy} />
        </div>
      </div>
      <ErrorLine id="illness-recorded-error" text={errors.recordedAt} />
    </>
  )
}

function TemperatureField({ values, errors, onChange, desktop }: FieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor="illness-temperature" className={label}>
        {ILLNESS.temperature}
        {optional}
      </label>
      <div className={`${errors.temperature ? fieldGrowthError : fieldGrowth} ${desktop ? 'max-w-[220px]' : ''}`}>
        <input
          id="illness-temperature"
          inputMode="decimal"
          value={values.temperature}
          placeholder={ILLNESS.temperatureExample}
          onChange={(e) => onChange({ temperature: e.target.value.replace(/[^\d.,]/g, '').slice(0, 5) })}
          className={fieldGrowthInput}
          aria-invalid={!!errors.temperature}
          aria-describedby={errors.temperature ? 'illness-temperature-error' : undefined}
        />
        <span aria-hidden="true" className="flex-none text-[15px] font-bold text-body">
          {ILLNESS.temperatureUnit}
        </span>
      </div>
      <ErrorLine id="illness-temperature-error" text={errors.temperature} />
    </div>
  )
}

/** Where the temperature was taken: only available with a temperature; tapping the chosen place clears it. */
function SiteField({ values, errors, onChange }: FieldProps) {
  const hasTemperature = values.temperature.trim() !== ''
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className={`${label} mb-2`}>
        {ILLNESS.site}
        {optional}
      </legend>
      <div className="flex flex-wrap gap-2">
        {MEASURE_SITES.map((site: MeasureSite) => {
          const on = hasTemperature && values.site === site
          return (
            <button
              key={site}
              type="button"
              disabled={!hasTemperature}
              aria-pressed={on}
              onClick={() => onChange({ site: on ? '' : site })}
              className={`${siteChip} ${on ? selectedFill : siteOff}`}
            >
              {siteName(site)}
            </button>
          )
        })}
      </div>
      <ErrorLine id="illness-site-error" text={errors.site} />
    </fieldset>
  )
}

function NoteField({ values, errors, onChange }: FieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor="illness-note" className={label}>
        {ILLNESS.note}
        {optional}
      </label>
      <textarea
        id="illness-note"
        value={values.note}
        maxLength={600}
        placeholder={ILLNESS.notePlaceholder}
        onChange={(e) => onChange({ note: e.target.value })}
        aria-describedby={errors.note ? 'illness-note-error' : 'illness-note-count'}
        aria-invalid={!!errors.note}
        className="min-h-24 w-full min-w-0 rounded-[14px] border-[1.5px] border-field-edge bg-surface p-3.5 text-[17px] leading-normal text-ink placeholder:text-calendar-muted focus:border-2 focus:border-ink focus:outline-none"
      />
      <p id="illness-note-count" className="text-right text-[13px] text-body">
        {ILLNESS.noteCount([...values.note].length)}
      </p>
      <ErrorLine id="illness-note-error" text={errors.note} />
    </div>
  )
}

/** The consultation the entry can be linked to; not drawn when there are none. */
function ConsultationField({ values, errors, onChange, desktop, consultations }: FieldProps & { consultations: ConsultationSummary[] }) {
  if (consultations.length === 0) return null
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor="illness-consultation" className={label}>
        {ILLNESS.link}
        {optional}
      </label>
      <select
        id="illness-consultation"
        value={values.consultationId}
        onChange={(e) => onChange({ consultationId: e.target.value })}
        className={`${input} border-field-edge ${desktop ? 'max-w-[420px]' : ''}`}
      >
        <option value="">{ILLNESS.linkNone}</option>
        {consultations.map((c) => (
          <option key={c.id} value={c.id}>
            {c.doctorName} · {formatDateShortNoPad(c.consultDate)}
          </option>
        ))}
      </select>
      <ErrorLine id="illness-consultation-error" text={errors.consultationId} />
    </div>
  )
}
