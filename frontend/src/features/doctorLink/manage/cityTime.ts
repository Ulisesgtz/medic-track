// The dates of a doctor's link are shown in Mexico City's time, the product's one zone (specs/105): a Tutor whose phone is set to
// another zone still reads the same «vence el 16 dic, 17:40» the family does. Apart from the app's own `shared/date`, which
// reads the phone's local time.

const ZONE = 'America/Mexico_City'
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

const parts = new Intl.DateTimeFormat('en-US', { timeZone: ZONE, day: '2-digit', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

function read(iso: string): { day: string; month: string; hour: string; minute: string } {
  const found: Record<string, string> = {}
  for (const p of parts.formatToParts(new Date(iso))) found[p.type] = p.value
  return { day: found.day, month: MONTHS[Number(found.month) - 1], hour: found.hour, minute: found.minute }
}

/** «10 dic» of an instant, in Mexico City's time; with `withTime`, «10 dic, 17:40». */
export function cityDay(iso: string, withTime = false): string {
  const { day, month, hour, minute } = read(iso)
  return `${day} ${month}${withTime ? `, ${hour}:${minute}` : ''}`
}

/** «10 dic, 17:40» of an instant, in Mexico City's time. */
export const cityDayTime = (iso: string): string => cityDay(iso, true)
