import type { ValidationErrorDetail } from '../../shared/apiError'
import { ILLNESS } from './illnessLogText'
import type { IllnessEntry, IllnessInput, MeasureSite } from './types'

// specs/082: the form's values, the checks (the same ones the server makes: a check of the capture, never a medical threshold) and
// the request body. Pure, so the form and its tests share it.

export interface FormValues {
  date: string // YYYY-MM-DD, the device's day
  time: string // HH:MM, the device's clock
  temperature: string
  site: MeasureSite | ''
  symptoms: string[]
  note: string
  consultationId: string
}

export type FormField = 'entry' | 'recordedAt' | 'temperature' | 'note' | 'site' | 'consultationId'
export type FormErrors = Partial<Record<FormField, string>>

const pad = (n: number) => String(n).padStart(2, '0')

export const dayOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const clockOf = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

/** A new entry starts with the day and hour of now (editable), nothing else filled in. */
export function blankValues(now: Date = new Date()): FormValues {
  return { date: dayOf(now), time: clockOf(now), temperature: '', site: '', symptoms: [], note: '', consultationId: '' }
}

/** The values of a saved entry, read in the device's own zone (the form writes them back the same way). */
export function valuesOf(entry: IllnessEntry): FormValues {
  const at = new Date(entry.recordedAt)
  return {
    date: dayOf(at),
    time: clockOf(at),
    temperature: entry.temperature === null ? '' : entry.temperature.toFixed(1),
    site: entry.measureSite ?? '',
    symptoms: entry.symptoms.map((s) => s.code),
    note: entry.note ?? '',
    consultationId: entry.consultation?.id ?? '',
  }
}

export function isDirty(values: FormValues, initial: FormValues): boolean {
  return JSON.stringify(values) !== JSON.stringify(initial)
}

/** The temperature as written («38,5» or «38.5»): null when empty, NaN when it is not a number with at most one decimal. */
export function parseTemperature(text: string): number | null {
  const t = text.trim().replace(',', '.')
  if (t === '') return null
  if (!/^\d{1,3}(\.\d)?$/.test(t)) return Number.NaN
  return Number(t)
}

/** The instant the date and hour name, in the device's zone; null while either is missing. */
export function instantOf(values: FormValues): Date | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(values.date)
  const t = /^(\d{2}):(\d{2})$/.exec(values.time)
  if (!d || !t) return null
  return new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2]))
}

const CLOCK_SLACK_MS = 5 * 60_000

type Birth = { date: string; name: string }

function temperatureError(temperature: number | null): string | undefined {
  if (temperature === null) return undefined
  return Number.isNaN(temperature) || temperature < 30 || temperature > 45 ? ILLNESS.errTemperature : undefined
}

const birthError = (name: string) => (name ? ILLNESS.errBirth(name) : ILLNESS.errBirthGeneric)

function recordedAtError(values: FormValues, now: Date, birth?: Birth): string | undefined {
  const at = instantOf(values)
  if (!at) return ILLNESS.errDate
  if (at.getTime() > now.getTime() + CLOCK_SLACK_MS) return ILLNESS.errFuture
  if (birth && values.date < birth.date) return birthError(birth.name)
  return undefined
}

/** The client's checks, with the contract's words. `birth` (YYYY-MM-DD and the name) only for a child. */
export function validate(values: FormValues, now: Date, birth?: Birth): FormErrors {
  const errors: FormErrors = {}
  const temperature = parseTemperature(values.temperature)
  const found: FormErrors = {
    temperature: temperatureError(temperature),
    recordedAt: recordedAtError(values, now, birth),
    note: [...values.note.trim()].length > 500 ? ILLNESS.errNote : undefined,
    entry: temperature === null && values.symptoms.length === 0 && values.note.trim() === '' ? ILLNESS.errNothing : undefined,
  }
  for (const [field, text] of Object.entries(found) as [FormField, string | undefined][]) {
    if (text !== undefined) errors[field] = text
  }
  return errors
}

/** The body of the request. The place is only sent with a temperature. */
export function toInput(values: FormValues, expectedVersion?: number): IllnessInput {
  const at = instantOf(values) ?? new Date()
  const temperature = parseTemperature(values.temperature)
  const withTemperature = temperature !== null && !Number.isNaN(temperature)
  return {
    recordedAt: at.toISOString(),
    utcOffsetMinutes: -at.getTimezoneOffset(),
    temperature: withTemperature ? temperature : null,
    measureSite: withTemperature && values.site ? values.site : null,
    symptomCodes: values.symptoms,
    note: values.note.trim(),
    consultationId: values.consultationId || null,
    ...(expectedVersion === undefined ? {} : { expectedVersion }),
  }
}

/** The words for a field the server refused: a fixed code in, the form's field and text out. */
function serverFieldError(d: ValidationErrorDetail, birthName?: string): [FormField, string] | null {
  switch (d.field) {
    case 'entry':
      return ['entry', ILLNESS.errNothing]
    case 'recordedAt':
      return ['recordedAt', serverDateError(d.message, birthName)]
    case 'temperature':
      return ['temperature', ILLNESS.errTemperature]
    case 'note':
      return ['note', ILLNESS.errNote]
    case 'measureSite':
      return ['site', ILLNESS.errSite]
    case 'consultationId':
      return ['consultationId', ILLNESS.errConsultation]
    default:
      return null
  }
}

function serverDateError(code: string, birthName?: string): string {
  if (code === 'future') return ILLNESS.errFuture
  return code === 'before_birth' ? birthError(birthName ?? '') : ILLNESS.errDate
}

/** The server's field errors (fixed codes) in the form's words. */
export function serverErrors(details: ValidationErrorDetail[] | undefined, birthName?: string): FormErrors {
  const errors: FormErrors = {}
  for (const d of details ?? []) {
    const found = serverFieldError(d, birthName)
    if (found) errors[found[0]] = found[1]
  }
  return errors
}
