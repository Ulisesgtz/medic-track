import { isConnectionFailure } from '../../shared/offline/offlineGuard'
import type { ValidationErrorDetail } from '../../shared/apiError'
import { IllnessLogApiError } from './api'

/** Why saving or deleting an entry did not work, in the few ways the page tells apart. */
export type EntryFailure =
  | { kind: 'connection' }
  | { kind: 'conflict'; currentVersion?: number }
  | { kind: 'limit' }
  | { kind: 'validation'; details: ValidationErrorDetail[] }
  | { kind: 'other' }

/** Reads a failed request once, where it comes in; the page then only switches on the kind. */
export function failureOf(error: unknown): EntryFailure {
  if (isConnectionFailure(error)) return { kind: 'connection' }
  if (!(error instanceof IllnessLogApiError)) return { kind: 'other' }
  if (error.kind === 'conflict') return { kind: 'conflict', currentVersion: error.currentVersion }
  if (error.kind === 'limit') return { kind: 'limit' }
  if (error.kind === 'validation_error' && error.details?.length) return { kind: 'validation', details: error.details }
  return { kind: 'other' }
}
