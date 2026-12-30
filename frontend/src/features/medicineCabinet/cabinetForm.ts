import type { Reading, Target } from './boxReader/types'
import { CABINET, MONTHS } from './cabinetText'
import type { CabinetInput, CabinetItem, CabinetUnit } from './types'

// specs/062: the pure part of the cabinet's form — its values, the client's checks (the same the server makes) and what an accepted
// reading of the box's photo changes. Tested apart.

export interface CabinetValues {
  name: string
  strength: string
  quantity: string
  unit: CabinetUnit | ''
  month: string
  year: string
  day: string
  note: string
}

/** A field the photo can fill. */
export type ProposedField = Target

/** Lower case without Spanish accents: «paracet» finds «Paracetamol», «acido» finds «Ácido». */
export const fold = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')

export const EMPTY_VALUES: CabinetValues = { name: '', strength: '', quantity: '', unit: '', month: '', year: '', day: '', note: '' }

export function valuesOf(item: CabinetItem): CabinetValues {
  return {
    name: item.name,
    strength: item.strength,
    quantity: String(item.quantity),
    unit: item.unit,
    month: String(item.expires.month),
    year: String(item.expires.year),
    day: item.expires.day ? String(item.expires.day) : '',
    note: item.note,
  }
}

/** The years offered: three back (a box bought long ago) to ten ahead, plus the saved one. */
export function yearOptions(now: Date, saved?: string): number[] {
  const first = now.getFullYear() - 3
  const years = Array.from({ length: 14 }, (_, i) => first + i)
  const keep = Number(saved)
  if (keep && !years.includes(keep)) years.push(keep)
  return years.sort((a, b) => a - b)
}

export type CabinetErrors = Partial<Record<'name' | 'quantity' | 'unit' | 'expires' | 'strength' | 'note' | 'photoBase64', string>>

export function validate(v: CabinetValues): CabinetErrors {
  const errors: CabinetErrors = {}
  if (!v.name.trim()) errors.name = CABINET.required.name
  const q = Number(v.quantity)
  if (v.quantity.trim() === '' || !Number.isInteger(q) || q < 0 || q > 999) errors.quantity = CABINET.required.quantity
  if (!v.unit) errors.unit = CABINET.required.unit
  if (!v.month || !v.year) errors.expires = CABINET.required.expires
  else if (v.day) {
    const d = new Date(Date.UTC(Number(v.year), Number(v.month) - 1, Number(v.day)))
    if (d.getUTCMonth() !== Number(v.month) - 1) errors.expires = CABINET.required.day
  }
  return errors
}

export function toInput(v: CabinetValues): CabinetInput {
  return {
    name: v.name.trim(),
    strength: v.strength.trim(),
    quantity: Number(v.quantity),
    unit: v.unit as CabinetUnit,
    expires: { year: Number(v.year), month: Number(v.month), day: v.day ? Number(v.day) : null },
    note: v.note.trim(),
  }
}

/** What the parent accepted from the photo replaces its field; never the quantity, the unit or the note. */
export function acceptReading(v: CabinetValues, reading: Reading): CabinetValues {
  if (reading.target === 'name') return { ...v, name: reading.text.slice(0, 120) }
  if (reading.target === 'strength') return { ...v, strength: reading.text.slice(0, 60) }
  const date = reading.expires
  if (!date) return v
  return { ...v, month: String(date.month), year: String(date.year), day: date.day ? String(date.day) : '' }
}

/** What the three fields the photo can fill say now, as text. */
export function shownValues(v: CabinetValues): Record<Target, string> {
  const expires = [v.day, v.month && MONTHS[Number(v.month) - 1], v.year].filter(Boolean).join(' ')
  return { name: v.name, strength: v.strength, expires }
}

export const isDirty = (v: CabinetValues, initial: CabinetValues) => (Object.keys(v) as (keyof CabinetValues)[]).some((k) => v[k] !== initial[k])
