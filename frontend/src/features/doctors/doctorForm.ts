import { isHttpsLink } from '../appointments/appointmentValues'
import { DOCTORS } from './doctorsText'
import type { Doctor, DoctorInput } from './types'

// The form of a doctor as pure functions (specs/099): what is typed, what is checked at the door and what is sent. The server checks
// the same limits and its codes never carry the value written (contracts/api.md).

export interface PhoneValues {
  number: string
  label: string
}

export interface DoctorValues {
  name: string
  specialty: string
  phones: PhoneValues[]
  place: string
  address: string
  mapsUrl: string
  note: string
}

/** The field names an error is shown under: the plain ones, `phone0`, `phone1` and `phone0Label`, `phone1Label`. */
export type DoctorField = 'name' | 'specialty' | 'place' | 'address' | 'mapsUrl' | 'note' | 'phone0' | 'phone1' | 'phone0Label' | 'phone1Label'
export type DoctorErrors = Partial<Record<DoctorField, string>>

export const MAX_PHONES = 2
export const LIMITS = { name: 200, specialty: 80, phone: 30, label: 30, place: 200, address: 300, mapsUrl: 500, note: 500 } as const

export const EMPTY_VALUES: DoctorValues = { name: '', specialty: '', phones: [{ number: '', label: '' }], place: '', address: '', mapsUrl: '', note: '' }

const PHONE_PATTERN = /^\+?[\d\s\-().]+$/
const MIN_DIGITS = 7
const MAX_DIGITS = 15

const textOf = (value: string | null | undefined) => value ?? ''

/** A saved doctor as the form starts: always at least one phone row. */
export function valuesOf(doctor: Doctor): DoctorValues {
  const phones = doctor.phones.map((p) => ({ number: p.number, label: textOf(p.label) }))
  return {
    name: doctor.name,
    specialty: textOf(doctor.specialty),
    phones: phones.length > 0 ? phones : [{ number: '', label: '' }],
    place: textOf(doctor.place),
    address: textOf(doctor.address),
    mapsUrl: textOf(doctor.mapsUrl),
    note: textOf(doctor.note),
  }
}

/** A number the phone can dial: digits, spaces and `- ( ) .`, a leading `+`, 7 to 15 digits. */
export function isDialable(number: string): boolean {
  const text = number.trim()
  if (!PHONE_PATTERN.test(text)) return false
  const digits = text.replace(/\D/g, '').length
  return digits >= MIN_DIGITS && digits <= MAX_DIGITS
}

const tooLong = (text: string, max: number) => [...text.trim()].length > max

function checkPhones(phones: PhoneValues[], errors: DoctorErrors) {
  phones.forEach((p, i) => {
    const number = p.number.trim()
    if (number === '' && p.label.trim() === '') return
    if (number === '' || tooLong(number, LIMITS.phone) || !isDialable(number)) errors[`phone${i}` as DoctorField] = DOCTORS.errorPhone
    if (tooLong(p.label, LIMITS.label)) errors[`phone${i}Label` as DoctorField] = DOCTORS.errorTooLong
  })
}

/** What is wrong with the typed values, by field. Empty = good to send. */
export function validate(values: DoctorValues): DoctorErrors {
  const errors: DoctorErrors = {}
  if (values.name.trim() === '') errors.name = DOCTORS.errorName
  else if (tooLong(values.name, LIMITS.name)) errors.name = DOCTORS.errorTooLong
  for (const field of ['specialty', 'place', 'address', 'note'] as const) {
    if (tooLong(values[field], LIMITS[field])) errors[field] = DOCTORS.errorTooLong
  }
  const url = values.mapsUrl.trim()
  if (url !== '' && (!isHttpsLink(url) || tooLong(url, LIMITS.mapsUrl))) errors.mapsUrl = DOCTORS.errorMapsUrl
  checkPhones(values.phones, errors)
  return errors
}

/** The body: every text trimmed and the empty phone rows dropped. */
export function toInput(values: DoctorValues): DoctorInput {
  return {
    name: values.name.trim(),
    specialty: values.specialty.trim(),
    phones: values.phones.filter((p) => p.number.trim() !== '').map((p) => ({ number: p.number.trim(), label: p.label.trim() })),
    place: values.place.trim(),
    address: values.address.trim(),
    mapsUrl: values.mapsUrl.trim(),
    note: values.note.trim(),
  }
}

/** Something was typed that the saved doctor (or the empty form) does not have. */
export function isDirty(values: DoctorValues, initial: DoctorValues): boolean {
  return JSON.stringify(typed(values)) !== JSON.stringify(typed(initial))
}

/** What was typed: the body plus the labels of phone rows with no number yet (the body drops those rows, but the parent wrote them). */
const typed = (values: DoctorValues) => ({
  ...toInput(values),
  loneLabels: values.phones.filter((p) => p.number.trim() === '' && p.label.trim() !== '').map((p) => p.label.trim()),
})

const SERVER_PHONE_FIELD = /^phones\[(\d)\]\.(number|label)$/

type FieldError = [DoctorField, string]

// The server answers with fixed codes («required», «too_long», «invalid»): each field of the body has the form field and the sentence it
// shows, the same ones the checks above give.
const SERVER_FIELDS: Record<string, (code: string) => FieldError> = {
  name: (code) => ['name', code === 'required' ? DOCTORS.errorName : DOCTORS.errorTooLong],
  mapsUrl: () => ['mapsUrl', DOCTORS.errorMapsUrl],
  phones: () => ['phone1', DOCTORS.errorTooLong],
  specialty: () => ['specialty', DOCTORS.errorTooLong],
  place: () => ['place', DOCTORS.errorTooLong],
  address: () => ['address', DOCTORS.errorTooLong],
  note: () => ['note', DOCTORS.errorTooLong],
}

function serverFieldError(field: string, code: string): FieldError | null {
  const phone = SERVER_PHONE_FIELD.exec(field)
  if (!phone) return Object.hasOwn(SERVER_FIELDS, field) ? SERVER_FIELDS[field](code) : null
  return phone[2] === 'label' ? [`phone${phone[1]}Label` as DoctorField, DOCTORS.errorTooLong] : [`phone${phone[1]}` as DoctorField, DOCTORS.errorPhone]
}

/** The server's `details` mapped to the form's fields, in this form's own sentences (the server's text and values are never shown). */
export function errorsFromServer(details: { field: string; message: string }[]): DoctorErrors {
  const errors: DoctorErrors = {}
  for (const { field, message } of details) {
    const found = serverFieldError(field, message)
    if (found) errors[found[0]] = found[1]
  }
  return errors
}

/** What the «Buscar … en Google Maps» link searches: the name, the place and the address the parent wrote, nothing else. */
export const mapsQuery = (values: Pick<DoctorValues, 'name' | 'place' | 'address'>) =>
  [values.name, values.place, values.address]
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .join(', ')

/** Where «Abrir en Maps» goes in the detail: the saved link, else a search of the place and the address; null with neither. */
export function mapsTarget(doctor: Pick<Doctor, 'mapsUrl' | 'place' | 'address'>, search: (query: string) => string): string | null {
  const url = textOf(doctor.mapsUrl).trim()
  if (url !== '') return url
  const query = [doctor.place, doctor.address].map(textOf).map((part) => part.trim()).filter((part) => part !== '').join(', ')
  return query === '' ? null : search(query)
}
