export interface PrescriptionHints {
  doctorName?: string
  consultDate?: string
}

export interface MedicationHint {
  name?: string
  frequencyHours?: string
  durationDays?: string
  /** specs/095: the reading found «en caso de» (or an equivalent): proposes that kind, with `indication`, and no schedule. */
  asNeeded?: boolean
  /** The phrase from the trigger to the end of its line, as written, up to 200 characters. */
  indication?: string
}

const LETTERS = 'A-Za-zÁÉÍÓÚÑáéíóúñ'
const DOCTOR_LINE = new RegExp(`\\bdra?\\.?[ \\t]+([^\\n]+)`, 'i')
// A name token: letters with at most one trailing dot ("Juan", "P."). "D.G.P." is an abbreviation (a license), not a name.
const NAME_TOKEN = new RegExp(`^[${LETTERS}]+\\.?$`)
const MAX_NAME_TOKENS = 4

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const NUMERIC_DATE = '(\\d{1,2})[/.-](\\d{1,2})[/.-](\\d{2,4})'
const NAMED_DATE = `(\\d{1,2})[ \\t]+(?:de[ \\t]+)?(${MONTHS.join('|')})[a-z]*\\.?[ \\t]+(?:de[ \\t]+)?(\\d{4}|\\d{2})\\b`

function doctorFrom(ocrText: string): string | undefined {
  const line = ocrText.match(DOCTOR_LINE)?.[1]
  if (!line) return undefined
  const name: string[] = []
  for (const token of line.trim().split(/[ \t]+/)) {
    if (!NAME_TOKEN.test(token) || name.length === MAX_NAME_TOKENS) break
    name.push(token)
  }
  return name.length >= 2 ? name.join(' ') : undefined
}

function isoDate(day: string, month: string, yearRaw: string): string {
  const year = yearRaw.length === 2 ? `20${yearRaw}` : yearRaw
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
}

function numericDate(text: string, labeled: boolean): string | undefined {
  const m = text.match(new RegExp((labeled ? 'fecha\\s*:?\\s*' : '') + NUMERIC_DATE, 'i'))
  return m ? isoDate(m[1], m[2], m[3]) : undefined
}

function namedDate(text: string, labeled: boolean): string | undefined {
  const m = text.match(new RegExp((labeled ? 'fecha\\s*:?\\s*' : '') + NAMED_DATE, 'i'))
  return m ? isoDate(m[1], String(MONTHS.indexOf(m[2].toLowerCase()) + 1), m[3]) : undefined
}

/**
 * The consult date: one explicitly labeled "fecha" first (numeric or with a Spanish month name), then any
 * date-shaped text (which could also be a birthdate, a license validity, etc.).
 */
function dateFrom(ocrText: string): string | undefined {
  return numericDate(ocrText, true) ?? namedDate(ocrText, true) ?? numericDate(ocrText, false) ?? namedDate(ocrText, false)
}

/**
 * Best-effort doctor/date guesses from OCR-extracted free text (FR-006) —
 * never authoritative. Every hint only ever fills a field the parent left
 * empty, and stays fully editable/overwritable before Guardar (Principio I).
 */
export function extractPrescriptionHints(ocrText: string): PrescriptionHints {
  return { doctorName: doctorFrom(ocrText), consultDate: dateFrom(ocrText) }
}

const FREQUENCY = /cada\s*(\d{1,2})(?:\s*[-–]\s*\d{1,2})?\s*(?:hrs?\.?|horas?)/i
const UNIT = '(d[ií]as?|semanas?|mes(?:es)?)(?![A-Za-zÁÉÍÓÚÑáéíóúñ])'
// A duration follows "por", "durante" or a colon ("...LAVADO NASAL: 3 MESES").
const DURATION_KEYWORD = new RegExp(`(?:\\bpor|\\bdurante|:)\\s*(\\d{1,3})\\s*${UNIT}`, 'i')
// "CADA 12 HRS 8 DIAS": the duration sits right after the frequency.
const DURATION_AFTER_FREQUENCY = new RegExp(
  `cada\\s*\\d{1,2}(?:\\s*[-–]\\s*\\d{1,2})?\\s*(?:hrs?\\.?|horas?)\\s*:?\\s*(\\d{1,3})\\s*${UNIT}`,
  'i',
)
const DAYS_PER_UNIT = { d: 1, s: 7, m: 30 } as const

/** Duration as a day count: months count 30 days and weeks 7. Only an editable suggestion. */
function durationDaysFrom(block: string): string | undefined {
  const m = block.match(DURATION_KEYWORD) ?? block.match(DURATION_AFTER_FREQUENCY)
  if (!m) return undefined
  const unit = m[2].charAt(0).toLowerCase() as keyof typeof DAYS_PER_UNIT
  return String(Number(m[1]) * DAYS_PER_UNIT[unit])
}

// «en caso de», «si hay», «si presenta», «por razón necesaria», PRN and SOS, as whole words, read without accents or case.
// The OCR may leave several spaces or a tab between the words.
const AS_NEEDED_PHRASE = /\b(?:en[ \t]+caso[ \t]+de|si[ \t]+hay|si[ \t]+presenta|por[ \t]+razon[ \t]+necesaria|prn|sos)\b/
const MAX_INDICATION = 200
const ACCENTS: Record<string, string> = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u', ü: 'u' }

/** Lower case and no accents, character by character, so an index in the result is an index in the original. */
const fold = (text: string) => text.toLowerCase().replace(/[áéíóúü]/g, (c) => ACCENTS[c])

/** Where the as-needed phrase starts in the text, or -1. */
const asNeededAt = (text: string) => fold(text).search(AS_NEEDED_PHRASE)

// The interval the doctor wrote right before the phrase: «C/8 HRS», «cada 6 horas». It stays in the indication as text; the app never reads it.
const INTERVAL_BEFORE = /(?:\bc\/|\bcada)[ \t]*\d{1,2}(?:[ \t]*[-–][ \t]*\d{1,2})?[ \t]*(?:hrs?\.?|horas?)[ \t]*$/i

/** The indication: from the phrase (or the interval written right before it) to the end of its line, as written (specs/095). */
function indicationOf(block: string, start: number): string {
  const lineStart = block.lastIndexOf('\n', start) + 1
  const interval = INTERVAL_BEFORE.exec(block.slice(lineStart, start))
  const from = interval ? lineStart + interval.index : start
  const end = block.indexOf('\n', start)
  return block.slice(from, end === -1 ? undefined : end).trim().slice(0, MAX_INDICATION)
}

/** A name read up to the instructions: without the as-needed phrase or the «C/» of «C/8 HRS» that follows it. */
function cleanName(name: string): string {
  const at = asNeededAt(name)
  return (at === -1 ? name : name.slice(0, at)).replace(/\s+/g, ' ').replace(/\s+c\/$/i, '').trim()
}

/**
 * What the reading says about how to take it: an as-needed medication proposes the kind and the indication and no schedule
 * (specs/095); the rest, the frequency and the duration as before. Only ever a proposal the parent confirms.
 */
function instructionHints(block: string): Omit<MedicationHint, 'name'> {
  const at = asNeededAt(block)
  if (at !== -1) return { asNeeded: true, indication: indicationOf(block, at) }
  return { frequencyHours: block.match(FREQUENCY)?.[1], durationDays: durationDaysFrom(block) }
}

// The name stops at the first digit (a dosage), a colon, a newline or "cada" (start of the instructions), whichever comes first.
const NUMBERED_NAME = /^\d{1,2}\.\s*([A-Za-zÁÉÍÓÚÑáéíóúñ/. ]+?)(?=\d|\n|:|cada\b|$)/i

/** One medication per numbered line ("1. AMOXICILINA 500MG ... cada 8 horas por 7 días"). */
function extractNumberedMedications(ocrText: string): MedicationHint[] {
  const blocks = ocrText.split(/(?=^\d{1,2}\.\s)/m).filter((block) => /^\d{1,2}\.\s/.test(block))
  const meds: MedicationHint[] = []
  for (const block of blocks) {
    const nameMatch = block.match(NUMBERED_NAME)
    if (!nameMatch) continue
    meds.push({ name: cleanName(nameMatch[1]), ...instructionHints(block) })
  }
  return meds
}

/**
 * Fallback for prescriptions with no numbered list — one entry per
 * "NAME ###mg" occurrence found anywhere in the text, so a prescription
 * with several unlisted medications still surfaces all of them.
 */
function extractUnlistedMedications(ocrText: string): MedicationHint[] {
  const nameRegex = /([A-Za-zÁÉÍÓÚÑáéíóúñ]+(?:[ /][A-Za-zÁÉÍÓÚÑáéíóúñ]+){0,2})\s*\d{2,4}\s*mg/gi
  const matches = [...ocrText.matchAll(nameRegex)]
  return matches.map((match, i) => {
    const start = match.index ?? 0
    const end = matches[i + 1]?.index ?? ocrText.length
    return { name: cleanName(match[1]), ...instructionHints(ocrText.slice(start, end)) }
  })
}

/** Best-effort medication guesses (FR-006): numbered list first, else one per unlisted "NAME ###mg". */
export function extractMedications(ocrText: string): MedicationHint[] {
  const numbered = extractNumberedMedications(ocrText)
  return numbered.length > 0 ? numbered : extractUnlistedMedications(ocrText)
}
