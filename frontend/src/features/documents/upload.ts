import { withAuthHeader } from '../../shared/auth/withAuthHeader'
import { apiBase, type SubjectRef } from '../../shared/subject'
import { blobToBase64 } from '../consultations/shrinkPhoto'
import { DocumentApiError, errorFor } from './api'
import type { UploadedFile, UploadIntent } from './types'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080'

export interface UploadHandle {
  /** Resolves with the waiting-zone file, or rejects with a `DocumentApiError`. */
  promise: Promise<UploadedFile>
  abort: () => void
}

function parse(text: string): Record<string, unknown> {
  try {
    return text ? (JSON.parse(text) as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/**
 * Sends one file to the waiting zone with an `XMLHttpRequest`, the only way to tell the parent how much has gone up
 * (`upload.onprogress`, 0..1). The name and the bytes travel in the body; the address only names the subject.
 */
export function uploadFile(
  subject: SubjectRef,
  file: Blob,
  name: string,
  intent: UploadIntent,
  token: string | null,
  onProgress: (fraction: number) => void,
): UploadHandle {
  const xhr = new XMLHttpRequest()
  const promise = blobToBase64(file).then(
    (dataBase64) =>
      new Promise<UploadedFile>((resolve, reject) => {
        xhr.open('POST', `${API_BASE_URL}${apiBase(subject)}/document-uploads`)
        xhr.setRequestHeader('Content-Type', 'application/json')
        for (const [key, value] of Object.entries(withAuthHeader(token))) xhr.setRequestHeader(key, String(value))
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable && event.total > 0) onProgress(event.loaded / event.total)
        }
        xhr.onload = () => {
          const body = parse(xhr.responseText)
          if (xhr.status >= 200 && xhr.status < 300) resolve(body as unknown as UploadedFile)
          else reject(errorFor(xhr.status, body, 'Unexpected error uploading the file'))
        }
        xhr.onerror = () => reject(new DocumentApiError('unknown', 'Network error'))
        xhr.onabort = () => reject(new DocumentApiError('unknown', 'Aborted'))
        xhr.send(JSON.stringify({ kind: intent, name, dataBase64 }))
      }),
  )
  return { promise, abort: () => xhr.abort() }
}
