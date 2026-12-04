import { isConnectionFailure } from '../../shared/offline/offlineGuard'
import { AsNeededApiError } from './api'
import { AS_NEEDED } from './asNeededText'

/** The sentence a failed write says: by what the server refused, or that it needs a connection (specs/095 contracts/ui.md). */
export function failureText(error: unknown, fallback: string): string {
  if (isConnectionFailure(error)) return AS_NEEDED.needsConnection
  if (!(error instanceof AsNeededApiError)) return fallback
  const byKind: Partial<Record<AsNeededApiError['kind'], string>> = {
    future: AS_NEEDED.errFuture,
    before_consultation: AS_NEEDED.errBeforeConsultation,
    note_too_long: AS_NEEDED.errNote,
    invalid_date: AS_NEEDED.errDate,
    medication_ended: AS_NEEDED.errEnded,
    limit: AS_NEEDED.errLimit,
    forbidden: AS_NEEDED.errForbidden,
    record_only: AS_NEEDED.errRecordOnly,
  }
  return byKind[error.kind] ?? fallback
}
