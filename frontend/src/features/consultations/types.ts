import type { Symptom } from '../../shared/catalog/api'
import type { DoctorRef } from '../doctors/types'
import type { AsNeededInfo } from '../asNeeded/types'

export type { Symptom }

// Mirrors contracts/get-consultations.md's response shape (+ specs/012: notes, symptomNames).
/** The names already registered for a child, for the history's choice lists (specs/031). */
export interface HistoryOptions {
  doctors: string[]
  medications: string[]
}

export interface ConsultationSummary {
  id: string
  doctorName: string
  /** The directory doctor, while the link is valid (specs/099). */
  doctor?: DoctorRef | null
  consultDate: string
  /** "Notas previas a la consulta" — the old free-text symptoms of earlier consultations. */
  notes: string
  /** The marked symptoms' names, in catalog order ([] when none). */
  symptomNames: string[]
  medicationCount: number
  /** Saved only as a record (specs/024): no schedule, no doses. Optional: a backend that predates it doesn't send it. */
  recordOnly?: boolean
}

/**
 * specs/013: pending (its time hasn't come), due ("por marcar"), taken, or unregistered ("sin registrar": the next dose
 * of its medication came and nobody marked it), or canceled (specs/016: the treatment was ended before its time
 * came). Computed by the server with its own clock.
 */
export type DoseStatus = 'pending' | 'due' | 'taken' | 'unregistered' | 'canceled'

// Mirrors contracts/get-consultation-detail.md's response shape.
/** Who marked a dose and when (specs/032): the first name of the person, never their e-mail. */
export interface TakenBy {
  name: string
  at: string
  /** The session's own account marked it: it may take its own mark back (anybody else's only who can do everything may). */
  mine?: boolean
}

export interface Dose {
  id: string
  scheduledAt: string
  taken: boolean
  status: DoseStatus
  /** Who marked it; null if it isn't marked or was marked before the family could share. Optional: an older backend doesn't send it. */
  takenBy?: TakenBy | null
}

/** One time the parent added doses to the end of a medication (specs/020). */
export interface MedicationExtension {
  createdAt: string
  /** What the app proposed: the unregistered doses not covered yet. */
  proposedDoses: number
  /** What the parent confirmed. */
  addedDoses: number
  /** True when the parent typed a number other than the proposed one. */
  manual: boolean
}

export interface Medication {
  id: string
  name: string
  /** specs/095: `scheduled` (frequency, duration, doses) or `as_needed` («en caso de»: an indication and no schedule). Optional: an older backend doesn't send it (= scheduled). */
  kind?: 'scheduled' | 'as_needed'
  /** What the doctor said, as written; null for a scheduled medication. */
  indication?: string | null
  /** Null for an as-needed medication. */
  frequencyHours: number | null
  durationDays: number | null
  startTime: string | null
  /** The registry of the times an as-needed medication was given; null for a scheduled one. */
  asNeeded?: AsNeededInfo | null
  /** When the parent ended the treatment early (specs/016); null while it runs. */
  endedAt: string | null
  doses: Dose[]
  /** Unregistered doses not covered by an extension yet (specs/020): the number proposed; 0 once ended. */
  extendableDoses: number
  /** The parent's extensions, oldest first. */
  extensions: MedicationExtension[]
}

export interface ConsultationDetail {
  /** Saved only as a record (specs/024): no schedule, no doses. Optional: a backend that predates it doesn't send it. */
  recordOnly?: boolean
  id: string
  /** Null for a person's own consultation (specs/058). */
  childId: string | null
  /** The account it belongs to: the child's, or the person whose own consultation it is (specs/058). Absent from an older backend. */
  accountId?: string
  doctorName: string
  /** The directory doctor, while the link is valid (specs/099). */
  doctor?: DoctorRef | null
  consultDate: string
  photoBase64: string
  /** Only on the phone's offline copy (specs/067): the prescription was there and wasn't kept (FR-010). Never from the server. */
  photoOmitted?: boolean
  /** The photo is saved but the storage did not answer this time (specs/084): photoBase64 is empty. Absent otherwise. */
  photoUnavailable?: boolean
  notes: string
  /** The marked symptoms in catalog order, retired ones included ([] when none). */
  symptoms: Symptom[]
  medications: Medication[]
  /** When it was saved (specs/051). With `edited`, the version an edit sends back. Optional: an older backend doesn't send it. */
  createdAt?: string
  /** The last edit (specs/051): when, and the first name of who made it; null if never edited. */
  edited?: { at: string; by: string } | null
  /** Only for someone who sees another person's own consultation (specs/058): whether they asked for its reminders. */
  myReminders?: boolean
}

// Mirrors specs/006-resumen-detalle-hijo/contracts/get-overview.md.
export interface OverviewDose {
  id: string
  /** "medication" (a consultation's dose) or "supplement" (a routine's, specs/033). Absent from a backend that predates it: a medication. */
  kind?: 'medication' | 'supplement'
  /** Only for a supplement dose: the routine it belongs to (its name is in `medicationName`). */
  routineId?: string
  /** Empty for a supplement dose. */
  consultationId: string
  medicationName: string
  scheduledAt: string
  taken: boolean
  status: DoseStatus
  takenBy?: TakenBy | null
}

export interface ActiveTreatment {
  medicationName: string
  endsAt: string
  otherCount: number
}

export interface ChildOverview {
  /** The child's; a person's own overview (specs/058) answers `accountId` instead. */
  childId?: string
  accountId?: string
  doses: OverviewDose[]
  activeTreatment: ActiveTreatment | null
}
