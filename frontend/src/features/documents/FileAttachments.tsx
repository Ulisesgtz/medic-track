import { useRef, useState } from 'react'
import { useAuth } from '@clerk/react'
import type { SubjectRef } from '../../shared/subject'
import { shrinkPhoto } from '../consultations/shrinkPhoto'
import { FileTile } from './FileTile'
import { MAX_FILES, fileKey, type AttachedFile } from './documentForm'
import { DOCS, counterLine, fileKindLine } from './documentText'
import { useDeleteUpload } from './hooks'
import { uploadFile } from './upload'
import { pdfProblem, uploadMessage } from './uploadProblems'
import type { UploadIntent } from './types'

interface FileAttachmentsProps {
  subject: SubjectRef
  files: AttachedFile[]
  /** Gets a function from the files to the new files, so two uploads that end together never lose one. */
  onChange: (update: (files: AttachedFile[]) => AttachedFile[]) => void
  /** The error under the group («Agrega al menos un archivo o una liga»). */
  error?: string
  errorId?: string
  /** When set, adding is not allowed (the plan): the buttons call this instead of choosing a file. */
  onBlocked?: () => void
}

let nextKey = 0

interface Sending {
  key: number
  name: string
  progress: number
}

const button =
  'inline-flex min-h-11 cursor-pointer items-center justify-center rounded-2xl border-2 border-action px-4 text-[15px] font-extrabold text-action hover:bg-hint disabled:cursor-not-allowed disabled:border-disabled-edge disabled:text-disabled'

/**
 * The files of a document in the form (specs/103, contracts/ui.md): «Archivos N de 10», «Agregar foto» (a hidden `image/*` input with
 * NO `capture`, so the phone offers library, camera and files; the photo is scaled down before it goes) and «Agregar PDF». Each file
 * goes to the waiting zone at once with its progress («Subiendo · 64 %»); «Quitar» takes it back from there. A refused file says why,
 * under the buttons, and nothing else changes.
 */
export function FileAttachments({ subject, files, onChange, error, errorId, onBlocked }: FileAttachmentsProps) {
  const { getToken } = useAuth()
  const remove = useDeleteUpload(subject)
  const photoInput = useRef<HTMLInputElement>(null)
  const pdfInput = useRef<HTMLInputElement>(null)
  const [sending, setSending] = useState<Sending[]>([])
  const [problem, setProblem] = useState<string | null>(null)
  const full = files.length + sending.length >= MAX_FILES

  const send = async (blob: Blob, name: string, intent: UploadIntent) => {
    const key = nextKey++
    const patch = (progress: number) => setSending((all) => all.map((s) => (s.key === key ? { ...s, progress } : s)))
    setSending((all) => [...all, { key, name, progress: 0 }])
    try {
      const done = await uploadFile(subject, blob, name, intent, await getToken(), patch).promise
      onChange((all) => [...all, { uploadId: done.uploadId, kind: done.kind, name: done.name, size: done.size }])
    } catch (e) {
      setProblem(uploadMessage(e))
    } finally {
      setSending((all) => all.filter((s) => s.key !== key))
    }
  }

  const pick = (intent: UploadIntent) => async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    setProblem(null)
    if (!file) return
    if (intent === 'pdf') {
      const refused = pdfProblem(file)
      if (refused) return setProblem(refused)
      return void send(file, file.name, 'pdf')
    }
    await send(await shrinkPhoto(file), file.name, 'photo')
  }

  const take = (file: AttachedFile) => {
    setProblem(null)
    // A saved file is only left out of the list: «Guardar» is what deletes it.
    if (file.fileId) return onChange((all) => all.filter((f) => f.fileId !== file.fileId))
    remove.mutate(file.uploadId, {
      onSuccess: () => onChange((all) => all.filter((f) => f.uploadId !== file.uploadId)),
      onError: () => setProblem(DOCS.saveFailed),
    })
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[15px] font-extrabold text-ink">{counterLine('Archivos', files.length, MAX_FILES)}</span>
      </div>
      <p className="text-[13px] leading-normal text-body">{DOCS.filesForm}</p>
      <ul className="flex flex-col gap-2">
        {files.map((f) => (
          <li key={fileKey(f)} className="flex items-center gap-3 rounded-2xl bg-surface px-3 py-2.5 shadow-[0_8px_20px_rgba(4,37,43,0.07)]">
            <FileTile kind={f.kind} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[15px] font-bold text-ink">{f.name}</span>
              <span className="text-[13px] text-body">{fileKindLine(f.kind, f.size)}</span>
            </span>
            <button type="button" onClick={() => take(f)} aria-label={`Quitar ${f.name}`} className="min-h-11 cursor-pointer px-2 text-[14px] font-extrabold text-error hover:underline">
              Quitar
            </button>
          </li>
        ))}
        {sending.map((s) => (
          <li key={s.key} className="flex items-center gap-3 rounded-2xl bg-surface px-3 py-2.5 shadow-[0_8px_20px_rgba(4,37,43,0.07)]">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[15px] font-bold text-ink">{s.name}</span>
              <span role="status" className="text-[13px] text-body">{`Subiendo · ${Math.round(s.progress * 100)} %`}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={full} onClick={() => (onBlocked ? onBlocked() : photoInput.current?.click())} className={button}>
          Agregar foto
        </button>
        <button type="button" disabled={full} onClick={() => (onBlocked ? onBlocked() : pdfInput.current?.click())} className={button}>
          Agregar PDF
        </button>
      </div>
      <input ref={photoInput} type="file" accept="image/*" hidden aria-label="Elegir foto" onChange={pick('photo')} data-testid="photo-input" />
      <input ref={pdfInput} type="file" accept="application/pdf" hidden aria-label="Elegir PDF" onChange={pick('pdf')} data-testid="pdf-input" />
      {problem && (
        <p role="alert" className="flex items-start gap-1.5 text-[14px] leading-[1.4] font-semibold text-error">
          <span aria-hidden="true" className="mt-px flex size-[18px] flex-none items-center justify-center rounded-full bg-error text-[12px] font-black text-white">
            !
          </span>
          {problem}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-[14px] leading-[1.4] font-semibold text-error">
          {error}
        </p>
      )}
    </div>
  )
}
