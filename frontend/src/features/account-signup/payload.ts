import type { LegalAcceptance } from '../legal/api'
import type { CreateAccountPayload } from './api'
import type { AccountSignupFormValues } from './types'

/**
 * What `POST /accounts` takes from a signup form. The password never reaches PediTrack's own backend (FR-010) — Clerk is the only one
 * who ever sees it — and `email` is not sent: the backend takes it from the Clerk session, never from client input
 * (specs/008-autenticacion-cuenta, research.md punto 6).
 */
export function toSignupPayload(values: Omit<AccountSignupFormValues, 'email' | 'password'>, legalAcceptance: LegalAcceptance): CreateAccountPayload {
  return {
    legalAcceptance,
    firstName: values.firstName,
    lastName: values.lastName,
    countryCode: values.countryCode || undefined,
    stateCode: values.stateCode || undefined,
    children: values.children.map((c) => ({
      firstName: c.firstName,
      lastName: c.lastName,
      birthDate: c.birthDate,
      height: c.height ? Number(c.height) : undefined,
      weight: c.weight ? Number(c.weight) : undefined,
    })),
  }
}
