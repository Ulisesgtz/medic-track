import { ApiError, type ValidationErrorDetail } from '../../shared/apiError'
import { PHOTO_STORAGE_ERROR } from '../../shared/photoStorage'
import { withAuthHeader } from '../../shared/auth/withAuthHeader'
import { apiBase, type SubjectRef } from '../../shared/subject'
import type { HistorySearchRequest } from './historyCriteria'
import type { ChildOverview, ConsultationDetail, ConsultationSummary, Dose, HistoryOptions, Medication } from './types'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080'

export type { ValidationErrorDetail }

/** Discriminated error thrown by this feature's api functions. */
export class ConsultationApiError extends ApiError<
  'child_not_found' | 'consultation_not_found' | 'dose_not_found' | 'medication_not_found' | 'nothing_to_extend' | 'validation_error' | 'symptom_not_available' | 'plan_limit_active_treatment' | 'plan_limit_record_only' | 'plan_limit_history_search' | 'plan_limit_own_consultations' | 'photo_limit_exceeded' | 'photo_storage_unavailable' | 'edit_conflict' | 'medication_has_marks' | 'unknown'
> {}

// contracts/get-consultations.md — a child's, or a person's own (specs/058: a `Subject` of kind person).
export async function fetchConsultations(subject: SubjectRef, token: string | null): Promise<ConsultationSummary[]> {
  const res = await fetch(`${API_BASE_URL}${apiBase(subject)}/consultations`, { headers: withAuthHeader(token) })
  const body = await res.json()

  if (res.ok) {
    return body.consultations as ConsultationSummary[]
  }
  if (res.status === 404 || res.status === 403) {
    throw new ConsultationApiError('child_not_found', body.message ?? 'Child not found')
  }
  throw new ConsultationApiError('unknown', body.message ?? 'Unexpected error fetching consultations')
}

// contracts/get-overview.md — the doses inside [from, to) (the parent's local
// "today") and the treatment still running.
export async function fetchChildOverview(subject: SubjectRef, from: Date, to: Date, token: string | null): Promise<ChildOverview> {
  const query = new URLSearchParams({ from: from.toISOString(), to: to.toISOString() })
  const res = await fetch(`${API_BASE_URL}${apiBase(subject)}/overview?${query}`, { headers: withAuthHeader(token) })
  const body = await res.json()

  if (res.ok) {
    return body as ChildOverview
  }
  if (res.status === 404 || res.status === 403) {
    throw new ConsultationApiError('child_not_found', body.message ?? 'Child not found')
  }
  throw new ConsultationApiError('unknown', body.message ?? 'Unexpected error fetching the overview')
}

export interface CreateMedicationPayload {
  name: string
  /** Specs/095: `scheduled` (the default) or `as_needed`: «en caso de», with an indication and no schedule. */
  kind?: 'scheduled' | 'as_needed'
  indication?: string
  /** The schedule is left out of an `as_needed` medication. */
  frequencyHours?: number
  durationDays?: number
  /** `null` on a record-only consultation (specs/024): it has no schedule. */
  startTime?: string | null
}

export interface CreateConsultationPayload {
  doctorName: string
  /** A doctor of the family's directory (specs/099); the server keeps it only if it is a valid link. */
  doctorId?: string | null
  consultDate: string
  /** Left out when the account already keeps its most photos (specs/043): the consultation is saved without one. */
  photoBase64?: string
  notes?: string
  /** Catalog codes of the marked symptoms (specs/012). */
  symptomCodes?: string[]
  medications: CreateMedicationPayload[]
  /** Save only as a record (specs/024): no start times, no doses, no reminders. */
  recordOnly?: boolean
  /** The parent's UTC offset, so each medication's start time is read in their own time zone. */
  utcOffsetMinutes: number
}

// contracts/post-consultations.md
export async function createConsultation(
  subject: SubjectRef,
  payload: CreateConsultationPayload,
  token: string | null,
): Promise<ConsultationDetail> {
  const res = await fetch(`${API_BASE_URL}${apiBase(subject)}/consultations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...withAuthHeader(token) },
    body: JSON.stringify(payload),
  })
  const body = await res.json()

  if (res.ok) {
    return body as ConsultationDetail
  }
  if (res.status === 404 || res.status === 403) {
    throw new ConsultationApiError('child_not_found', body.message ?? 'Child not found')
  }
  if (res.status === 400 && body.details?.some((d: ValidationErrorDetail) => d.message === 'symptom_not_available')) {
    // A chosen symptom was retired from the catalog meanwhile (specs/012 FR-010).
    throw new ConsultationApiError('symptom_not_available', body.message ?? 'Symptom not available', body.details)
  }
  if (res.status === 400) {
    throw new ConsultationApiError('validation_error', body.message ?? 'Validation error', body.details)
  }
  if (res.status === 503 && body.error === PHOTO_STORAGE_ERROR) {
    // The photo storage did not answer (specs/084): nothing was saved.
    throw new ConsultationApiError('photo_storage_unavailable', body.message ?? 'The photo storage did not respond')
  }
  if (res.status === 422 && body.error === 'photo_limit_exceeded') {
    // The account keeps as many prescription photos as it can (specs/043): save without one.
    throw new ConsultationApiError('photo_limit_exceeded', body.message ?? 'The account reached its limit of photos')
  }
  if (res.status === 422 && body.error === 'freemium_consultation_limit_exceeded') {
    // The free plan: another treatment is still active, or "solo registro" (specs/030), or one's own consultations (specs/058).
    throw new ConsultationApiError(
      body.reason === 'record_only'
        ? 'plan_limit_record_only'
        : body.reason === 'own_consultations'
          ? 'plan_limit_own_consultations'
          : 'plan_limit_active_treatment',
      body.message ?? 'The free plan does not include this',
    )
  }
  throw new ConsultationApiError('unknown', body.message ?? 'Unexpected error creating consultation')
}

export interface UpdateMedicationPayload extends CreateMedicationPayload {
  /** An existing medication of the consultation; left out for a new one. A medication left out of the list is removed. */
  id?: string
}

/** The whole consultation as edited (specs/051, contracts/api.md). Its kind (record only) never changes, so it isn't here. */
export interface UpdateConsultationPayload {
  /** The detail's `edited.at`, or its `createdAt` if it was never edited. */
  expectedVersion: string
  doctorName: string
  doctorId?: string | null
  consultDate: string
  /** A new prescription photo; left out, the saved one stays. */
  photoBase64?: string
  notes: string
  symptomCodes: string[]
  medications: UpdateMedicationPayload[]
  utcOffsetMinutes: number
}

// specs/051-editar-consultas/contracts/api.md
export async function updateConsultation(
  consultationId: string,
  payload: UpdateConsultationPayload,
  token: string | null,
): Promise<ConsultationDetail> {
  const res = await fetch(`${API_BASE_URL}/consultations/${consultationId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...withAuthHeader(token) },
    body: JSON.stringify(payload),
  })
  const body = await res.json()

  if (res.ok) {
    return body as ConsultationDetail
  }
  if (res.status === 404 || res.status === 403) {
    throw new ConsultationApiError('consultation_not_found', body.message ?? 'Consultation not found')
  }
  if (res.status === 409) {
    // Someone saved another edit meanwhile, or a medication taken out got a mark: nothing was saved.
    throw new ConsultationApiError(body.error === 'medication_has_marks' ? 'medication_has_marks' : 'edit_conflict', body.message ?? 'Conflict')
  }
  if (res.status === 400 && body.details?.some((d: ValidationErrorDetail) => d.message === 'symptom_not_available')) {
    throw new ConsultationApiError('symptom_not_available', body.message ?? 'Symptom not available', body.details)
  }
  if (res.status === 400) {
    throw new ConsultationApiError('validation_error', body.message ?? 'Validation error', body.details)
  }
  if (res.status === 503 && body.error === PHOTO_STORAGE_ERROR) {
    throw new ConsultationApiError('photo_storage_unavailable', body.message ?? 'The photo storage did not respond')
  }
  if (res.status === 422 && body.error === 'photo_limit_exceeded') {
    throw new ConsultationApiError('photo_limit_exceeded', body.message ?? 'The account reached its limit of photos')
  }
  if (res.status === 422 && body.error === 'freemium_consultation_limit_exceeded') {
    throw new ConsultationApiError('plan_limit_active_treatment', body.message ?? 'The free plan does not include this')
  }
  throw new ConsultationApiError('unknown', body.message ?? 'Unexpected error editing the consultation')
}

/**
 * What the history's two endpoints answer when it isn't a 200 (specs/031, contracts/history-search.md): the free plan
 * (422 `history_search`), a bad criterion (400, a symptom the catalog never had apart) or a child that isn't there.
 */
function historyError(status: number, body: { error?: string; reason?: string; message?: string; details?: ValidationErrorDetail[] }, fallback: string) {
  if (status === 404 || status === 403) {
    return new ConsultationApiError('child_not_found', body.message ?? 'Child not found')
  }
  if (status === 400 && body.details?.some((d) => d.message === 'symptom_not_available')) {
    return new ConsultationApiError('symptom_not_available', body.message ?? 'Symptom not available', body.details)
  }
  if (status === 400) {
    return new ConsultationApiError('validation_error', body.message ?? 'Validation error', body.details)
  }
  if (status === 422 && body.error === 'freemium_consultation_limit_exceeded' && body.reason === 'history_search') {
    return new ConsultationApiError('plan_limit_history_search', body.message ?? 'The history is part of the paid plan')
  }
  return new ConsultationApiError('unknown', body.message ?? fallback)
}

// contracts/history-search.md — the paid plan's history. A POST so the typed text stays out of the address.
export async function searchConsultations(subject: SubjectRef, request: HistorySearchRequest, token: string | null): Promise<ConsultationSummary[]> {
  const res = await fetch(`${API_BASE_URL}${apiBase(subject)}/consultations/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...withAuthHeader(token) },
    body: JSON.stringify(request),
  })
  const body = await res.json()

  if (res.ok) {
    return body.consultations as ConsultationSummary[]
  }
  throw historyError(res.status, body, 'Unexpected error searching the history')
}

// contracts/history-search.md — the doctors and medications already registered, for the filters' choice lists.
export async function fetchHistoryOptions(subject: SubjectRef, token: string | null): Promise<HistoryOptions> {
  const res = await fetch(`${API_BASE_URL}${apiBase(subject)}/history-options`, { headers: withAuthHeader(token) })
  const body = await res.json()

  if (res.ok) {
    return body as HistoryOptions
  }
  throw historyError(res.status, body, 'Unexpected error fetching the history options')
}

// contracts/get-consultation-detail.md
export async function fetchConsultationDetail(consultationId: string, token: string | null): Promise<ConsultationDetail> {
  const res = await fetch(`${API_BASE_URL}/consultations/${consultationId}`, { headers: withAuthHeader(token) })
  const body = await res.json()

  if (res.ok) {
    return body as ConsultationDetail
  }
  if (res.status === 404 || res.status === 403) {
    throw new ConsultationApiError('consultation_not_found', body.message ?? 'Consultation not found')
  }
  throw new ConsultationApiError('unknown', body.message ?? 'Unexpected error fetching consultation')
}

// contracts/patch-dose.md
// specs/016 contracts/medication-end.md — ends one medication's treatment early (irreversible, idempotent).
export async function endTreatment(consultationId: string, medicationId: string, token: string | null): Promise<Medication> {
  const res = await fetch(`${API_BASE_URL}/consultations/${consultationId}/medications/${medicationId}/end`, {
    method: 'POST',
    headers: withAuthHeader(token),
  })
  const body = await res.json()

  if (res.ok) {
    return body as Medication
  }
  if (res.status === 404 || res.status === 403) {
    throw new ConsultationApiError('medication_not_found', body.message ?? 'Medication not found')
  }
  if (res.status === 400) {
    throw new ConsultationApiError('validation_error', body.message ?? 'Nothing to end', body.details)
  }
  throw new ConsultationApiError('unknown', body.message ?? 'Unexpected error ending the treatment')
}

// specs/020 contracts/medication-extend.md — adds `doses` doses to the end of a medication, because the parent decided so.
export async function extendTreatment(
  consultationId: string,
  medicationId: string,
  doses: number,
  token: string | null,
): Promise<Medication> {
  const res = await fetch(`${API_BASE_URL}/consultations/${consultationId}/medications/${medicationId}/extend`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...withAuthHeader(token) },
    body: JSON.stringify({ doses }),
  })
  const body = await res.json()

  if (res.ok) {
    return body as Medication
  }
  if (res.status === 404 || res.status === 403) {
    throw new ConsultationApiError('medication_not_found', body.message ?? 'Medication not found')
  }
  if (res.status === 400) {
    const nothing = (body.details as { message?: string }[] | undefined)?.some((d) => d.message === 'nothing_to_extend')
    throw new ConsultationApiError(nothing ? 'nothing_to_extend' : 'validation_error', body.message ?? 'Invalid request', body.details)
  }
  if (res.status === 422 && body.error === 'freemium_consultation_limit_exceeded') {
    // A person's own treatment is extended only on the paid plan (specs/058).
    throw new ConsultationApiError('plan_limit_own_consultations', body.message ?? 'The free plan does not include this')
  }
  throw new ConsultationApiError('unknown', body.message ?? 'Unexpected error extending the treatment')
}

/** Why sharing one's own consultations can't be turned on (specs/058): nobody to share with, or the family doesn't pay. */
export type SharingUnavailable = 'no_family' | 'plan'

export class SharingError extends Error {
  readonly reason: SharingUnavailable | 'unknown'
  constructor(reason: SharingUnavailable | 'unknown') {
    super(`sharing: ${reason}`)
    this.reason = reason
  }
}

// specs/058 contracts/api.md — the switch «Compartir mis consultas con los Tutores de mi familia».
export async function setConsultationSharing(accountId: string, shared: boolean, token: string | null): Promise<{ shared: boolean; changedAt: string | null }> {
  const res = await fetch(`${API_BASE_URL}/accounts/${accountId}/consultation-sharing`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...withAuthHeader(token) },
    body: JSON.stringify({ shared }),
  })
  const body = await res.json()
  if (res.ok) return body
  if (res.status === 422 && (body.reason === 'no_family' || body.reason === 'plan')) throw new SharingError(body.reason)
  throw new SharingError('unknown')
}

// specs/058 contracts/api.md — a Tutor's reminders of another person's own consultation, shared with them.
export async function setOwnReminders(consultationId: string, on: boolean, token: string | null): Promise<{ on: boolean }> {
  const res = await fetch(`${API_BASE_URL}/consultations/${consultationId}/my-reminders`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...withAuthHeader(token) },
    body: JSON.stringify({ on }),
  })
  const body = await res.json()
  if (res.ok) return body
  throw new ConsultationApiError('unknown', body.message ?? 'Could not save the reminders')
}

export async function updateDoseStatus(
  consultationId: string,
  doseId: string,
  taken: boolean,
  token: string | null,
): Promise<Dose> {
  const res = await fetch(`${API_BASE_URL}/consultations/${consultationId}/doses/${doseId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...withAuthHeader(token) },
    body: JSON.stringify({ taken }),
  })
  const body = await res.json()

  if (res.ok) {
    return body as Dose
  }
  if (res.status === 404 || res.status === 403) {
    throw new ConsultationApiError('dose_not_found', body.message ?? 'Dose not found')
  }
  throw new ConsultationApiError('unknown', body.message ?? 'Unexpected error updating dose')
}
