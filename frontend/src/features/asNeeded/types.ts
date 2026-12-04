// specs/095: a medication «en caso de» (as needed) has an indication and no schedule; the family registers each time it was
// given. The app records these and never works out when the next one could be (Principio I).

/** One time an as-needed medication was given, as the family registered it. */
export interface GivenDose {
  id: string
  /** The instant it was given (RFC 3339). */
  givenAt: string
  note: string | null
  /** First name of who registered it; null once that account was purged. */
  recordedByName: string | null
  /** The viewer registered it, or can do everything. */
  canEdit: boolean
  /** The viewer's own account registered it (like `takenBy.mine`): what the form compares, never the first name. */
  mine: boolean
  updatedAt: string | null
}

/** What was registered about an as-needed medication: how many times, the last one and all of them (most recent first). */
export interface AsNeededInfo {
  count: number
  last: GivenDose | null
  doses: GivenDose[]
}

/** A row of the «En caso de» block of a child or a person (GET …/as-needed). */
export interface AsNeededItem {
  medicationId: string
  consultationId: string
  doctorName: string
  consultationDate: string
  name: string
  indication: string
  last: GivenDose | null
  count: number
}
