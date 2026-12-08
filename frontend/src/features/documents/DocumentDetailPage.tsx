import { useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '@clerk/react'
import { formatDateShortNoPad } from '../../shared/date'
import { OfflineError, useConnectivity } from '../../shared/offline/connectivity'
import { OfflineMissing } from '../../shared/offline/OfflineMissing'
import { needsConnection, showsLoadError } from '../../shared/offline/queryView'
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog'
import { DocumentApiError } from './api'
import { DocTypeIcon } from './DocTypeIcon'
import { FileTile } from './FileTile'
import { LinkRow, openButton } from './LinkRow'
import {
  DOCS,
  TYPE_NAMES,
  addedLine,
  correctedLine,
  fileKindLine,
  typeDateLine,
} from './documentText'
import { useDeleteDocument, useDocument } from './hooks'
import { openDocumentFile } from './openDocumentFile'
import type { DocumentDetail, DocumentFile } from './types'
import { useDocumentScope } from './useDocumentScope'
import { useSidebarSession } from '../home/useSidebarSession'
import { RoutinePageFrame } from '../supplements/RoutineFormPage'

const card = 'rounded-[22px] bg-surface shadow-[0_8px_20px_rgba(4,37,43,0.07)]'
const h2 = 'text-[18px] leading-[normal] font-black tracking-[-0.02em] text-ink'
const rule = <div className="h-px bg-hint-edge" />

/** What opening a file says when it could not: «necesita conexión» offline, else the neutral sentence. */
export function openFailureText(e: unknown): string {
  if (e instanceof OfflineError || (e instanceof DocumentApiError && e.message === 'offline'))
    return DOCS.offlineFile
  return DOCS.openFailed
}

/** The mock's note under a row that could not open (offline): a pale bubble with the sentence. */
export const rowNote =
  'self-start rounded-xl border-[1.5px] border-hint-border bg-hint px-3 py-2 text-[14px] leading-[normal] font-bold text-ink'

function FileRow({
  file,
  onOpen,
  busy,
  note,
}: {
  file: DocumentFile
  onOpen: (f: DocumentFile) => void
  busy: boolean
  note: string | null
}) {
  return (
    <li className="flex flex-col gap-2">
      <div className="flex min-h-[60px] items-center gap-3">
        <FileTile kind={file.kind} />
        <span className="flex min-w-0 flex-1 flex-col gap-px">
          <span className="text-[16px] leading-[normal] font-extrabold break-words text-ink">
            {file.name}
          </span>
          <span className="text-[14px] leading-[normal] text-body">
            {fileKindLine(file.kind, file.size)}
          </span>
        </span>
        <button
          type="button"
          disabled={busy}
          onClick={() => onOpen(file)}
          aria-label={`${DOCS.openFile} ${file.name}`}
          className={openButton}
        >
          {DOCS.openFile}
        </button>
      </div>
      {note && (
        <span role="status" className={rowNote}>
          {note}
        </span>
      )}
    </li>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-px">
      <span className="text-[13px] leading-[normal] font-bold text-ink">{label}</span>
      <span className="text-[16px] leading-normal break-words whitespace-pre-line text-body">
        {children}
      </span>
    </div>
  )
}

/** The facts card: the type with its icon, the date, the place, the note and who added or corrected it. */
function Facts({ doc, desktop }: { doc: DocumentDetail; desktop: boolean }) {
  const authorship = [
    addedLine(doc.createdAt, doc.createdBy),
    doc.corrected ? correctedLine(doc.corrected.at, doc.corrected.by) : null,
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <div className={`${card} ${desktop ? 'p-6' : 'p-[18px]'} flex flex-col gap-3.5`}>
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex size-12 flex-none items-center justify-center rounded-xl border-[1.5px] border-hint-edge bg-hint text-action"
        >
          <DocTypeIcon type={doc.type} />
        </span>
        <div className="flex flex-col gap-px">
          <span className="text-[13px] leading-[normal] font-bold text-ink">{DOCS.labelType}</span>
          <span className="text-[16px] leading-[normal] font-extrabold text-ink">
            {TYPE_NAMES[doc.type]}
          </span>
        </div>
      </div>
      {rule}
      <Field label={DOCS.labelDate}>{formatDateShortNoPad(doc.studyDate)}</Field>
      {doc.place && <Field label={DOCS.labelPlace}>{doc.place}</Field>}
      {doc.note && <Field label={DOCS.labelNote}>{doc.note}</Field>}
      {rule}
      <span className="text-[14px] leading-[normal] text-muted">{authorship}</span>
    </div>
  )
}

/**
 * `/children/:childId/documentos/:documentId` (specs/103 US1 and US2): the document as it was saved — its files, each opened with the
 * device's own viewer, and its links with the real domain and the fixed notice. It shows what the family kept and never reads or
 * judges it (Principio I). A person who can only see (a Caregiver) gets the note that writing is for the owner and the Tutors.
 */
export function DocumentDetailPage() {
  const { documentId = '' } = useParams<{ documentId: string }>()
  const scope = useDocumentScope()
  const { isDesktop } = useSidebarSession()
  const { getToken } = useAuth()
  const query = useDocument(
    scope.subject ?? { kind: 'child', childId: '' },
    documentId,
    !!scope.subject,
  )
  const [opening, setOpening] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [fileNote, setFileNote] = useState<{ id: string; text: string } | null>(null)
  const offline = useConnectivity() === 'offline'
  const [confirming, setConfirming] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const deleteRef = useRef<HTMLButtonElement>(null)
  const navigate = useNavigate()
  const remove = useDeleteDocument(scope.subject ?? { kind: 'child', childId: '' })
  const doc = query.data

  const confirmDelete = () => {
    setDeleteError(null)
    remove.mutate(documentId, {
      onSuccess: () => navigate(scope.basePath, { replace: true }),
      onError: (e) =>
        setDeleteError(e instanceof OfflineError ? DOCS.offlineEdit : DOCS.deleteFailed),
    })
  }

  const open = async (file: DocumentFile) => {
    setProblem(null)
    setFileNote(null)
    if (offline) return setFileNote({ id: file.id, text: DOCS.offlineFile })
    setOpening(file.id)
    try {
      await openDocumentFile(scope.subject!, documentId, file, await getToken())
    } catch (e) {
      const text = openFailureText(e)
      if (text === DOCS.offlineFile) setFileNote({ id: file.id, text })
      else setProblem(text)
    } finally {
      setOpening(null)
    }
  }

  const gone =
    query.isError && query.error instanceof DocumentApiError && query.error.kind === 'notFound'
  const disabledButton =
    'inline-flex min-h-12 cursor-not-allowed items-center justify-center rounded-2xl border-2 border-disabled-edge bg-disabled px-7 text-[16px] font-extrabold text-placeholder'
  const editLink =
    doc?.canWrite &&
    (offline ? (
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            aria-disabled="true"
            className={`${disabledButton} min-h-11! rounded-[14px]! px-[18px]! text-[15px]!`}
          >
            {DOCS.edit}
          </button>
          <button
            type="button"
            aria-disabled="true"
            className={`${disabledButton} min-h-11! rounded-[14px]! px-[18px]! text-[15px]!`}
          >
            {DOCS.deleteDoc}
          </button>
        </div>
        <span className="text-[14px] leading-[normal] text-body">{DOCS.offlineEdit}</span>
      </div>
    ) : (
      <div className="flex flex-wrap items-center gap-2.5">
        <Link
          to={`${scope.basePath}/${doc.id}/editar`}
          className={`${openButton} min-h-12! rounded-2xl! px-7! text-[16px]!`}
        >
          {DOCS.edit}
        </Link>
        <button
          ref={deleteRef}
          type="button"
          onClick={() => {
            setDeleteError(null)
            setConfirming(true)
          }}
          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 px-3 text-[15px] font-extrabold text-action underline underline-offset-[3px]"
        >
          {DOCS.deleteDoc}
        </button>
      </div>
    ))
  const attachments = doc && (doc.files.length > 0 || doc.links.length > 0) && (
    <div className={`${card} ${isDesktop ? 'p-6' : 'p-[18px]'} flex flex-col gap-4`}>
      {doc.files.length > 0 && (
        <section aria-label="Archivos" className="flex flex-col gap-4">
          <h2 className={h2}>Archivos</h2>
          <p className="-mt-2 text-[14px] leading-[normal] text-body">{DOCS.filesDetail}</p>
          <ul className="flex flex-col gap-2">
            {doc.files.map((f) => (
              <FileRow
                key={f.id}
                file={f}
                onOpen={(file) => void open(file)}
                busy={opening === f.id}
                note={fileNote?.id === f.id ? fileNote.text : null}
              />
            ))}
          </ul>
        </section>
      )}
      {doc.files.length > 0 && doc.links.length > 0 && rule}
      {doc.links.length > 0 && (
        <section aria-label="Ligas" className="flex flex-col gap-4">
          <h2 className={h2}>Ligas</h2>
          <ul className="flex flex-col gap-2">
            {doc.links.map((l) => (
              <LinkRow key={l.id} link={l} />
            ))}
          </ul>
          <p className="text-[14px] leading-normal text-muted">{DOCS.linkNotice}</p>
        </section>
      )}
    </div>
  )
  if (needsConnection(query)) return <OfflineMissing />
  return (
    <RoutinePageFrame
      isDesktop={isDesktop}
      childId={scope.childId}
      backLabel={scope.personal ? DOCS.backMine : DOCS.backList(scope.name)}
      backTo={scope.basePath}
      title={doc?.title ?? DOCS.title}
      subtitle={doc ? typeDateLine(doc.type, doc.studyDate) : undefined}
      state={showsLoadError(query) ? 'error' : query.isPending || !scope.subject ? 'loading' : undefined}
      errorWhat="el documento"
      onRetry={() => void query.refetch()}
      phoneContent="gap-4"
    >
      {gone && (
        <p role="alert" className="text-[16px] font-bold text-ink">
          {DOCS.gone}
        </p>
      )}
      {doc && (
        <>
          {problem && (
            <p
              role="alert"
              className="rounded-2xl border-[1.5px] border-hint-border bg-surface px-4 py-3.5 text-[14px] text-body"
            >
              {problem}
            </p>
          )}
          {isDesktop ? (
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] items-start gap-7">
              <div className="flex flex-col gap-4">
                <Facts doc={doc} desktop />
                {editLink}
                {!doc.canWrite && (
                  <p className="rounded-[14px] border-[1.5px] border-hint-border bg-hint px-3.5 py-3 text-[14px] leading-[1.5] text-body">
                    {DOCS.caregiver}
                  </p>
                )}
              </div>
              {attachments}
            </div>
          ) : (
            <>
              <Facts doc={doc} desktop={false} />
              {attachments}
              {editLink}
              {!doc.canWrite && (
                <p className="rounded-[14px] border-[1.5px] border-hint-border bg-hint px-3.5 py-3 text-[14px] leading-[1.5] text-body">
                  {DOCS.caregiver}
                </p>
              )}
            </>
          )}
        </>
      )}
      {confirming && (
        <ConfirmDialog
          title={DOCS.deleteTitle}
          body={DOCS.deleteBody}
          confirmLabel={DOCS.deleteConfirm}
          cancelLabel={DOCS.deleteCancel}
          busyLabel={DOCS.deleting}
          tone="confirmed"
          busy={remove.isPending}
          error={deleteError}
          onConfirm={confirmDelete}
          onCancel={() => setConfirming(false)}
          opener={deleteRef}
        />
      )}
    </RoutinePageFrame>
  )
}
