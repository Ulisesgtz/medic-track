import { dayKey } from '../consultations/treatmentDays'
import { parseLink } from '../../shared/links/safeLink'
import { DOCS } from './documentText'
import type { CreateDocumentInput, DocumentType, FileKind } from './types'

export const MAX_FILES = 10
export const MAX_LINKS = 5
export const MAX_PDF_BYTES = 10 * 1024 * 1024

/** A file already in the waiting zone, waiting for «Guardar». */
export interface AttachedFile {
  uploadId: string
  kind: FileKind
  name: string
  size: number
}

export interface LinkValue {
  url: string
  name: string
}

export interface FormValues {
  title: string
  type: DocumentType | ''
  studyDate: string
  place: string
  note: string
  files: AttachedFile[]
  links: LinkValue[]
}

export interface FormErrors {
  title?: string
  type?: string
  studyDate?: string
  attachments?: string
  /** A refusal that has no field of its own (a text too long, a file that is no longer waiting). */
  general?: string
  /** By position in `links`. */
  links?: Record<number, string>
}

/** A new document: today's date, nothing else filled in. */
export function blankValues(today: Date = new Date()): FormValues {
  return { title: '', type: '', studyDate: dayKey(today), place: '', note: '', files: [], links: [] }
}

/** Whether something was typed or attached (leaving then asks first). */
export function isDirty(values: FormValues, initial: FormValues): boolean {
  return JSON.stringify(values) !== JSON.stringify(initial)
}

function dateError(studyDate: string, today: Date, name: string | undefined, birthDate: string | undefined): string | undefined {
  const todayKey = dayKey(today)
  if (studyDate > todayKey) return DOCS.dateFuture(todayKey)
  if (birthDate && studyDate < birthDate) return DOCS.dateBeforeBirth(name ?? '', birthDate)
  return undefined
}

function linkErrors(links: LinkValue[]): Record<number, string> | undefined {
  const found: Record<number, string> = {}
  links.forEach((l, i) => {
    if (!parseLink(l.url).ok) found[i] = DOCS.linkInvalid
  })
  return Object.keys(found).length > 0 ? found : undefined
}

/** The checks the server repeats; a refused form shows each error under its own field. */
export function validate(values: FormValues, today: Date, birthDate?: string, name?: string): FormErrors {
  const errors: FormErrors = {}
  if (values.title.trim() === '') errors.title = DOCS.titleRequired
  if (values.type === '') errors.type = DOCS.typeRequired
  const date = dateError(values.studyDate, today, name, birthDate)
  if (date) errors.studyDate = date
  const links = linkErrors(values.links)
  if (links) errors.links = links
  if (values.files.length + values.links.length === 0) errors.attachments = DOCS.noAttachments
  return errors
}

const orNull = (s: string) => (s.trim() === '' ? null : s.trim())

/** The body of the save; empty optional fields go as null. */
export function toInput(values: FormValues): CreateDocumentInput {
  return {
    title: values.title.trim(),
    type: values.type as DocumentType,
    studyDate: values.studyDate,
    place: orNull(values.place),
    note: orNull(values.note),
    uploads: values.files.map((f) => f.uploadId),
    links: values.links.map((l) => ({ url: l.url.trim(), name: orNull(l.name) })),
  }
}

const FIELD_CODES: Record<string, (code: string, ctx: { today: string; name?: string; birthDate?: string }) => [keyof FormErrors, string]> = {
  title: (code) => ['title', code === 'required' ? DOCS.titleRequired : DOCS.tooLong],
  type: () => ['type', DOCS.typeRequired],
  studyDate: (code, ctx) => ['studyDate', code === 'future' ? DOCS.dateFuture(ctx.today) : code === 'before_birth' ? DOCS.dateBeforeBirth(ctx.name ?? '', ctx.birthDate ?? '') : DOCS.dateInvalid],
  place: () => ['general', DOCS.tooLong],
  note: () => ['general', DOCS.tooLong],
  linkName: () => ['general', DOCS.tooLong],
  attachments: () => ['attachments', DOCS.noAttachments],
}

/**
 * The server's field errors (`{field, message}`, codes only) in the form's words, each under its own field. A link's code has no
 * position, so the ones that fail the local check are marked; anything the form has no field for becomes the general sentence.
 */
export function serverErrors(details: { field: string; message: string }[] | undefined, values: FormValues, today: Date, birthDate?: string, name?: string): FormErrors {
  const errors: FormErrors = {}
  const ctx = { today: dayKey(today), name, birthDate }
  for (const d of details ?? []) {
    if (d.field === 'link') {
      const marked = linkErrors(values.links)
      if (marked) errors.links = marked
      continue
    }
    const [key, text] = (FIELD_CODES[d.field] ?? (() => ['general', DOCS.saveFailed] as [keyof FormErrors, string]))(d.message, ctx)
    ;(errors as Record<string, string>)[key] = text
  }
  return errors
}
