import { ApiError, type ValidationErrorDetail } from '../../shared/apiError'
import { withAuthHeader } from '../../shared/auth/withAuthHeader'
import { OfflineError } from '../../shared/offline/connectivity'
import type { CreateDoctorInput, CreatedDoctor, Doctor, DoctorDetail, DoctorInput, DoctorList, UnlinkedName } from './types'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080'

/** The errors of the directory's routes. The name, phones, address and note only ever travel in bodies. */
export class DoctorsApiError extends ApiError<'limit' | 'validation_error' | 'not_found' | 'forbidden' | 'offline' | 'unknown'> {}

interface ErrorBody {
  error?: string
  message?: string
  details?: ValidationErrorDetail[]
}

function errorFor(status: number, body: ErrorBody, fallback: string): DoctorsApiError {
  const message = body.message ?? fallback
  if (status === 403) return new DoctorsApiError('forbidden', message)
  if (status === 404) return new DoctorsApiError('not_found', message)
  if (status === 400 && body.error === 'validation_error') return new DoctorsApiError('validation_error', message, body.details)
  if (status === 422 && body.error === 'doctor_limit_exceeded') return new DoctorsApiError('limit', message)
  return new DoctorsApiError('unknown', message)
}

async function call<T>(method: string, path: string, token: string | null, body?: unknown, fallback = 'Unexpected error'): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...withAuthHeader(token) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }).catch((error: unknown) => {
    if (error instanceof OfflineError) throw new DoctorsApiError('offline', error.message)
    throw error
  })
  const json = res.status === 204 ? undefined : await res.json().catch(() => ({}))
  if (res.ok) return json as T
  throw errorFor(res.status, (json ?? {}) as ErrorBody, fallback)
}

const base = (ownerId: string) => `/accounts/${ownerId}/doctors`

export function fetchDoctors(ownerId: string, token: string | null): Promise<DoctorList> {
  return call('GET', base(ownerId), token, undefined, 'Unexpected error fetching the doctors')
}

export async function fetchUnlinkedNames(ownerId: string, token: string | null): Promise<UnlinkedName[]> {
  const body = await call<{ names: UnlinkedName[] }>('GET', `${base(ownerId)}/unlinked-names`, token, undefined, 'Unexpected error fetching the names')
  return body.names
}

export function fetchDoctor(doctorId: string, token: string | null): Promise<DoctorDetail> {
  return call('GET', `/doctors/${doctorId}`, token, undefined, 'Unexpected error fetching the doctor')
}

export function createDoctor(ownerId: string, input: CreateDoctorInput, token: string | null): Promise<CreatedDoctor> {
  return call('POST', base(ownerId), token, input, 'Unexpected error adding the doctor')
}

export function updateDoctor(doctorId: string, input: DoctorInput, token: string | null): Promise<Doctor> {
  return call('PUT', `/doctors/${doctorId}`, token, input, 'Unexpected error editing the doctor')
}

export function deleteDoctor(doctorId: string, token: string | null): Promise<void> {
  return call('DELETE', `/doctors/${doctorId}`, token, undefined, 'Unexpected error removing the doctor')
}
