import type { SubjectRef } from '../../shared/subject'
import { DocumentApiError, fetchDocumentFile } from './api'
import type { DocumentFile, FileKind } from './types'

/** The only types a file is ever given when it is opened: whatever the server says, the Blob never gets another one (D8). */
export const MIME: Record<FileKind, string> = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' }

/** How long the temporary address of an opened file lives. */
export const REVOKE_AFTER_MS = 60_000

/** A safe name for the download: no path, no control characters (the server's original name is never trusted as a path). */
export function downloadName(file: Pick<DocumentFile, 'name' | 'kind'>): string {
  const clean = file.name.replace(new RegExp('[\\\\/\\p{Cc}]', 'gu'), '').trim()
  return clean === '' ? `documento.${file.kind === 'jpeg' ? 'jpg' : file.kind}` : clean
}

/**
 * Opens one file of a document with the device's own viewer: the bytes are fetched with the session in a header (never in an
 * address), wrapped in a Blob of a type from the closed list and handed to the browser as a download link that is revoked after
 * a minute. Without connection it does not even ask. A failure is a `DocumentApiError`.
 */
export async function openDocumentFile(subject: SubjectRef, documentId: string, file: DocumentFile, token: string | null): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new DocumentApiError('unknown', 'offline')
  const bytes = await fetchDocumentFile(subject, documentId, file.id, token)
  const url = URL.createObjectURL(new Blob([bytes], { type: MIME[file.kind] }))
  const a = document.createElement('a')
  a.href = url
  a.download = downloadName(file)
  a.rel = 'noopener'
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS)
}
