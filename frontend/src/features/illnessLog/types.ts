// specs/082: the illness log's shapes, as the API answers them (contracts/api.md).

export type MeasureSite = 'axillary' | 'oral' | 'rectal' | 'ear' | 'forehead'

export const MEASURE_SITES: MeasureSite[] = ['axillary', 'oral', 'rectal', 'ear', 'forehead']

export interface IllnessSymptom {
  code: string
  name: string
}

export interface IllnessEntry {
  id: string
  /** The instant, RFC 3339 (UTC). */
  recordedAt: string
  /** The zone of who wrote it down, to show the hour as they saw it. */
  utcOffsetMinutes: number
  /** °C with one decimal; null when none was written. */
  temperature: number | null
  measureSite: MeasureSite | null
  symptoms: IllnessSymptom[]
  note: string | null
  consultation: { id: string; doctorName: string; date: string } | null
  createdByName: string | null
  createdAt: string
  correctedByName: string | null
  correctedAt: string | null
  version: number
  /** The session can correct and delete it (it can do everything, or it wrote it). */
  canEdit: boolean
}

export interface IllnessList {
  entries: IllnessEntry[]
  nextCursor: string | null
  total: number
}

export interface IllnessInput {
  recordedAt: string
  utcOffsetMinutes: number
  temperature: number | null
  measureSite: MeasureSite | null
  symptomCodes: string[]
  note: string
  consultationId: string | null
  /** Only when correcting. */
  expectedVersion?: number
}

export interface ChartPoint {
  id: string
  recordedAt: string
  utcOffsetMinutes: number
  temperature: number
  measureSite: MeasureSite | null
}

export interface IllnessChart {
  points: ChartPoint[]
  first: string | null
  last: string | null
}

export interface ListOptions {
  before?: string
  limit?: number
  consultationId?: string
}
