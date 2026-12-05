import { DoctorsApiError } from './api'
import { errorsFromServer, type DoctorErrors } from './doctorForm'
import { DOCTORS } from './doctorsText'

/** What the form shows when saving failed: fields under their inputs (the server rejected them) or one notice for the form. */
export interface SaveFailure {
  notice?: string
  errors?: DoctorErrors
}

const NOTICES: Record<string, string> = { limit: DOCTORS.limitReached, offline: DOCTORS.addNeedsConnection }

/** The words for a failed save. Never the server's text and never what was typed: only the form's own sentences. */
export function saveFailure(error: unknown): SaveFailure {
  if (!(error instanceof DoctorsApiError)) return { notice: DOCTORS.saveFailed }
  if (error.kind === 'validation_error' && error.details?.length) return { errors: errorsFromServer(error.details) }
  return { notice: NOTICES[error.kind] ?? DOCTORS.saveFailed }
}
