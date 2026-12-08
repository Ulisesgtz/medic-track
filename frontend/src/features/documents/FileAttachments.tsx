import { useEffect, useRef, useState } from 'react'
import { useAuth } from '@clerk/react'
import type { SubjectRef } from '../../shared/subject'
import { shrinkPhoto } from '../consultations/shrinkPhoto'
import { CameraIcon, DocTypeIcon } from './DocTypeIcon'
import { FileTile } from './FileTile'
import { MAX_FILES, fileKey, type AttachedFile } from './documentForm'
import { DOCS, countOf, fileKindLine } from './documentText'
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
  /** How many chosen files are still being scaled down or uploaded: the form must not be saved until it is 0. */
  onPendingChange?: (count: number) => void
}

let nextKey = 0

interface Sending {
  key: number
  name: string
  progress: number
}

export const button =
  'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-[14px] border-2 border-action px-[18px] text-[15px] font-extrabold text-action hover:bg-hint disabled:cursor-not-allowed disabled:border-disabled-edge disabled:text-disabled'
const row = 'flex min-h-[60px] items-center gap-3 border-t border-hint-edge py-1.5'
/** «Quitar» of a row: the mock's action-colored text button (44 px). */
export const quitar =
  'inline-flex min-h-11 flex-none cursor-pointer items-center px-3 text-[15px] font-extrabold text-action hover:underline'

/**
 * The files of a document in the form (specs/103, contracts/ui.md): «Archivos N de 10», «Agregar foto» (a hidden `image/*` input with
 * NO `capture`, so the phone offers library, camera and files; the photo is scaled down before it goes) and «Agregar PDF». Each file
 * goes to the waiting zone at once with its progress («Subiendo · 64 %»); «Quitar» takes it back from there. A refused file says why,
 * under the buttons, and nothing else changes.
 */
export function FileAttachments({
  subject,
  files,
  onChange,
  error,
  errorId,
  onBlocked,
  onPendingChange,
}: FileAttachmentsProps) {
  const { getToken } = useAuth()
  const remove = useDeleteUpload(subject)
  const photoInput = useRef<HTMLInputElement>(null)
  const pdfInput = useRef<HTMLInputElement>(null)
  const [sending, setSending] = useState<Sending[]>([])
  const [problem, setProblem] = useState<string | null>(null)
  const full = files.length + sending.length >= MAX_FILES

  const pending = sending.length
  useEffect(() => {
    onPendingChange?.(pending)
  }, [pending, onPendingChange])

  // `prepare` (scaling a photo down) runs inside the pending state: a file is pending from the moment it is chosen.
  const send = async (prepare: () => Promise<Blob>, name: string, intent: UploadIntent) => {
    const key = nextKey++
    const patch = (progress: number) =>
      setSending((all) => all.map((s) => (s.key === key ? { ...s, progress } : s)))
    setSending((all) => [...all, { key, name, progress: 0 }])
    try {
      const blob = await prepare()
      const done = await uploadFile(subject, blob, name, intent, await getToken(), patch).promise
      onChange((all) => [
        ...all,
        { uploadId: done.uploadId, kind: done.kind, name: done.name, size: done.size },
      ])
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
      return void send(async () => file, file.name, 'pdf')
    }
    await send(() => shrinkPhoto(file), file.name, 'photo')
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
    <div className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[18px] leading-[normal] font-black tracking-[-0.02em] text-ink">
          Archivos
        </h2>
        <span className="text-[13px] leading-[normal] font-bold text-muted">
          {countOf(files.length, MAX_FILES)}
        </span>
      </div>
      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          disabled={full}
          onClick={() => (onBlocked ? onBlocked() : photoInput.current?.click())}
          className={button}
        >
          <CameraIcon />
          Agregar foto
        </button>
        <button
          type="button"
          disabled={full}
          onClick={() => (onBlocked ? onBlocked() : pdfInput.current?.click())}
          className={button}
        >
          <DocTypeIcon type="other" className="size-[18px]" />
          Agregar PDF
        </button>
      </div>
      <span className="text-[13px] leading-normal text-muted">{DOCS.filesForm}</span>
      <input
        ref={photoInput}
        type="file"
        accept="image/*"
        hidden
        aria-label="Elegir foto"
        onChange={pick('photo')}
        data-testid="photo-input"
      />
      <input
        ref={pdfInput}
        type="file"
        accept="application/pdf"
        hidden
        aria-label="Elegir PDF"
        onChange={pick('pdf')}
        data-testid="pdf-input"
      />
      {problem && (
        <p
          role="alert"
          className="flex items-start gap-1.5 text-[14px] leading-[1.4] font-semibold text-error"
        >
          <span
            aria-hidden="true"
            className="mt-px flex size-[18px] flex-none items-center justify-center rounded-full bg-error text-[12px] font-black text-white"
          >
            !
          </span>
          {problem}
        </p>
      )}
      {(files.length > 0 || sending.length > 0) && (
        <ul>
          {files.map((f) => (
            <li key={fileKey(f)} className={row}>
              <FileTile kind={f.kind} small />
              <span className="flex min-w-0 flex-1 flex-col gap-px">
                <span className="text-[15px] leading-[normal] font-extrabold break-words text-ink">
                  {f.name}
                </span>
                <span className="text-[13px] leading-[normal] text-body">
                  {fileKindLine(f.kind, f.size)}
                </span>
              </span>
              <button
                type="button"
                onClick={() => take(f)}
                aria-label={`Quitar ${f.name}`}
                className={quitar}
              >
                Quitar
              </button>
            </li>
          ))}
          {sending.map((s) => {
            const percent = Math.round(s.progress * 100)
            return (
              <li key={s.key} className={row}>
                <span className="flex min-w-0 flex-1 flex-col gap-px">
                  <span className="text-[15px] leading-[normal] font-extrabold break-words text-ink">
                    {s.name}
                  </span>
                  <span className="flex flex-col gap-[5px]">
                    <span
                      role="status"
                      className="text-[13px] leading-[normal] font-bold text-ink"
                    >{`Subiendo · ${percent} %`}</span>
                    <span
                      role="progressbar"
                      aria-valuenow={percent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`Subiendo ${s.name}`}
                      className="block h-2 overflow-hidden rounded-full bg-hint-edge"
                    >
                      <span
                        className="block h-full rounded-full bg-action"
                        style={{ width: `${percent}%` }}
                      />
                    </span>
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-[14px] leading-[1.4] font-semibold text-error">
          {error}
        </p>
      )}
    </div>
  )
}
