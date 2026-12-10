import type { ReactNode } from 'react'

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** An instant as «9 dic 2026, 17:40» in Mexico City's time: the doctor's reading is always in the same hour, wherever the phone is. */
export function formatMexicoCity(instant: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(instant))
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${Number(get('day'))} ${MONTHS[Number(get('month')) - 1]} ${get('year')}, ${get('hour')}:${get('minute')}`
}

/** The token a link carries in the `#` of its address (empty when there is none). */
export function tokenFromHash(hash: string): string {
  return hash.startsWith('#') ? hash.slice(1) : hash
}

/** Whether a value has something to show: a field with nothing says «Sin anotar». */
export const hasText = (value: ReactNode): boolean =>
  value !== null && value !== undefined && value !== false && value !== ''
