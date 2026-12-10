// The shapes of the doctor's link API (specs/105, contracts/api.md).

export type DoctorSection = 'consultations' | 'record' | 'vaccinations' | 'growth'
export type DoctorValidity = '24h' | '7d' | '30d'

/** The order the doctor reads them in, and the order of the form's checkboxes. */
export const SECTION_ORDER: readonly DoctorSection[] = ['record', 'consultations', 'vaccinations', 'growth']

/** What the «Crear liga» form holds, kept by the page so it survives the form being replaced (the designs swap at 900 px). */
export interface LinkDraft {
  sections: DoctorSection[]
  validity: DoctorValidity
  note: string
}
export const EMPTY_DRAFT: LinkDraft = { sections: [...SECTION_ORDER], validity: '7d', note: '' }

export interface DoctorLinkInput {
  sections: DoctorSection[]
  validity: DoctorValidity
  note: string | null
}

export interface DoctorLink {
  id: string
  sections: DoctorSection[]
  note: string | null
  createdAt: string
  expiresAt: string
  createdBy: { firstName: string } | null
  lastOpenedAt: string | null
  revokedAt: string | null
}

/** A link that ended: when and why (cut by the family, or expired). */
export interface PreviousDoctorLink extends DoctorLink {
  endedAt: string
  endReason: 'revoked' | 'expired'
}

export interface DoctorLinkListing {
  active: DoctorLink[]
  previous: PreviousDoctorLink[]
}

export interface CreatedDoctorLink {
  link: DoctorLink
  /** The link's identifier: only in this answer. */
  token: string
}

export interface DoctorMedication {
  name: string
  kind: string
  indication: string | null
  frequencyHours: number
  durationDays: number
  startTime: string | null
  endedOn: string | null
}

export interface DoctorConsultation {
  date: string
  doctorName: string
  symptoms: string[]
  notes: string
  recordOnly: boolean
  medications: DoctorMedication[]
}

export interface DoctorRecord {
  bloodType: string | null
  allergies: { name: string; kind: string | null; note: string | null }[]
  conditions: { name: string; note: string | null }[]
  pediatrician?: { name: string | null; phone: string | null; office: string | null }
}

export interface DoctorVaccination {
  name: string
  doseNumber: number | null
  appliedOn: string
  lot: string | null
  place: string | null
  notes: string | null
}

export interface DoctorMeasurement {
  measuredOn: string
  weightKg: number | null
  heightCm: number | null
  note: string | null
}

/** What the doctor sees. A section that was not chosen has no key at all. */
export interface DoctorView {
  child: { firstName: string; lastName: string; birthDate: string }
  viewedAt: string
  expiresAt: string
  sections: DoctorSection[]
  consultations?: DoctorConsultation[]
  record?: DoctorRecord
  vaccinations?: DoctorVaccination[]
  growth?: DoctorMeasurement[]
}
