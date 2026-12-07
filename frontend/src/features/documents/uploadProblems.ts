import { DocumentApiError } from './api'
import { MAX_PDF_BYTES } from './documentForm'
import { DOCS } from './documentText'

/** What a refused upload says: the server's field code when it named the file, else a neutral «no se pudo guardar». */
export function uploadMessage(error: unknown): string {
  if (error instanceof DocumentApiError) {
    const code = error.details?.find((d) => d.field === 'file')?.message
    if (code === 'too_large') return DOCS.fileTooLarge
    if (code === 'not_allowed') return DOCS.fileNotAllowed
  }
  return DOCS.saveFailed
}

/** A PDF is checked on the phone before it travels (the server checks again by its signature). */
export function pdfProblem(file: File): string | null {
  if (file.size > MAX_PDF_BYTES) return DOCS.fileTooLarge
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) return DOCS.fileNotAllowed
  return null
}
