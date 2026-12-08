import { useState } from 'react'
import { useAuth } from '@clerk/react'
import type { SubjectRef } from '../../shared/subject'
import type { AttachedFile } from './documentForm'
import { uploadFile } from './upload'
import { uploadMessage } from './uploadProblems'
import type { UploadIntent } from './types'

let nextKey = 0

export interface Sending {
  key: number
  name: string
  progress: number
}

/** The state of the uploads of a form: kept by the page, above its phone and web layouts, so a window that crosses 900 px mid-upload keeps it. */
export interface FileUploads {
  /** The chosen files that are still being scaled down or uploaded. */
  sending: Sending[]
  /** Why the last file was refused, under the buttons. */
  problem: string | null
  setProblem: (problem: string | null) => void
  /** `prepare` (scaling a photo down) runs inside the pending state: a file is pending from the moment it is chosen. */
  send: (prepare: () => Promise<Blob>, name: string, intent: UploadIntent) => Promise<void>
}

/** Owns the uploads of a form; `onFiles` gets a function from the files to the new files, so two uploads that end together never lose one. */
export function useFileUploads(
  subject: SubjectRef,
  onFiles: (update: (files: AttachedFile[]) => AttachedFile[]) => void,
): FileUploads {
  const { getToken } = useAuth()
  const [sending, setSending] = useState<Sending[]>([])
  const [problem, setProblem] = useState<string | null>(null)

  const send = async (prepare: () => Promise<Blob>, name: string, intent: UploadIntent) => {
    const key = nextKey++
    const patch = (progress: number) =>
      setSending((all) => all.map((s) => (s.key === key ? { ...s, progress } : s)))
    setSending((all) => [...all, { key, name, progress: 0 }])
    try {
      const blob = await prepare()
      const done = await uploadFile(subject, blob, name, intent, await getToken(), patch).promise
      onFiles((all) => [
        ...all,
        { uploadId: done.uploadId, kind: done.kind, name: done.name, size: done.size },
      ])
    } catch (e) {
      setProblem(uploadMessage(e))
    } finally {
      setSending((all) => all.filter((s) => s.key !== key))
    }
  }

  return { sending, problem, setProblem, send }
}
