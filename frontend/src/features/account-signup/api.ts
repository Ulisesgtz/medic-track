import { ApiError, type ValidationErrorDetail } from '../../shared/apiError'
import { withAuthHeader } from '../../shared/auth/withAuthHeader'
import type { LegalAcceptance } from '../legal/api'
import { LEGAL } from '../legal/legalText'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080'

export interface CreateChildPayload {
  firstName: string
  lastName: string
  birthDate: string
  height?: number
  weight?: number
}

// `email` isn't sent here anymore: the backend takes it from the caller's
// verified Clerk session, never from client input (specs/008-autenticacion-cuenta,
// contracts/post-accounts.md).
export interface CreateAccountPayload {
  firstName: string
  lastName: string
  countryCode?: string
  stateCode?: string
  children: CreateChildPayload[]
  /** The versions read and the three boxes (specs/111). */
  legalAcceptance: LegalAcceptance
}

export interface CreateAccountResponse {
  id: string
  firstName: string
  lastName: string
  email: string
  countryCode: string | null
  stateCode: string | null
  plan: string
  children: Array<CreateChildPayload & { id: string }>
}

export type { ValidationErrorDetail }

/** Discriminated error thrown by createAccount so callers can branch on `kind`. */
export class CreateAccountError extends ApiError<
  | 'validation_error'
  | 'email_already_exists'
  | 'legal_version_outdated'
  | 'legal_acceptance_rejected'
  | 'legal_acceptance_pending'
  | 'freemium_child_limit_exceeded'
  | 'unknown'
> {}

export async function createAccount(
  payload: CreateAccountPayload,
  token: string | null,
): Promise<CreateAccountResponse> {
  const res = await fetch(`${API_BASE_URL}/accounts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...withAuthHeader(token) },
    body: JSON.stringify(payload),
  })

  const body = await res.json()
  if (res.ok) return body as CreateAccountResponse
  throw failure(res.status, body)
}

interface ErrorBody {
  error?: string
  message?: string
  details?: ValidationErrorDetail[]
}

/** What each refusal is, by `error` where one status means several things (contracts/api.md of specs/111), else by status. */
function failure(status: number, body: ErrorBody): CreateAccountError {
  const byError = LEGAL_FAILURES[body.error ?? '']
  if (byError) return new CreateAccountError(byError.kind, byError.message(body))
  const [kind, fallback] = FAILURES[status] ?? ['unknown', 'Unexpected error creating account']
  return new CreateAccountError(kind, body.message ?? fallback, status === 400 ? body.details : undefined)
}

type Kind = CreateAccountError['kind']

const LEGAL_FAILURES: Record<string, { kind: Kind; message: (body: ErrorBody) => string }> = {
  legal_version_outdated: { kind: 'legal_version_outdated', message: (body) => body.message ?? LEGAL.fields.changed },
  // The server's own words ask to update the app.
  legal_acceptance_required: { kind: 'legal_acceptance_rejected', message: (body) => body.message ?? LEGAL.fields.rejected },
  legal_acceptance_incomplete: { kind: 'legal_acceptance_rejected', message: () => LEGAL.fields.rejected },
  // The session already had an account, and it owes an acceptance.
  legal_acceptance_pending: { kind: 'legal_acceptance_pending', message: (body) => body.message ?? LEGAL.fields.rejected },
}

const FAILURES: Record<number, [Kind, string]> = {
  400: ['validation_error', 'Validation error'],
  401: ['unknown', 'A valid session is required'],
  409: ['email_already_exists', 'Email already in use'],
  422: ['freemium_child_limit_exceeded', 'Free plan limit exceeded'],
}
