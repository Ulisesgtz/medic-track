import { useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '@clerk/react'
import { OfflineError } from '../../shared/offline/connectivity'
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog'
import { pageHeaderButton } from '../../shared/ui/pageHeaderButton'
import { DocumentApiError } from './api'
import { FileTile } from './FileTile'
import { LinkRow } from './LinkRow'
import { DOCS, addedLine, correctedLine, fileKindLine, typeDateLine } from './documentText'
import { useDeleteDocument, useDocument } from './hooks'
import { openDocumentFile } from './openDocumentFile'
import type { DocumentDetail, DocumentFile } from './types'
import { useDocumentScope } from './useDocumentScope'
import { useSidebarSession } from '../home/useSidebarSession'
import { RoutinePageFrame } from '../supplements/RoutineFormPage'

const card = 'flex flex-col gap-3 rounded-[22px] bg-surface p-4 shadow-[0_8px_20px_rgba(4,37,43,0.07)]'
const heading = 'text-[13px] font-extrabold tracking-[0.08em] text-action uppercase'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2.5">
      <h2 className={heading}>{title}</h2>
      {children}
    </section>
  )
}

/** What opening a file says when it could not: «necesita conexión» offline, else the neutral sentence. */
export function openFailureText(e: unknown): string {
  if (e instanceof OfflineError || (e instanceof DocumentApiError && e.message === 'offline')) return DOCS.offlineFile
  return DOCS.openFailed
}

function FileRow({ file, onOpen, busy }: { file: DocumentFile; onOpen: (f: DocumentFile) => void; busy: boolean }) {
  return (
    <li className="flex items-center gap-3 rounded-2xl bg-surface px-3 py-2.5 shadow-[0_8px_20px_rgba(4,37,43,0.07)]">
      <FileTile kind={file.kind} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[15px] font-bold text-ink">{file.name}</span>
        <span className="text-[13px] text-body">{fileKindLine(file.kind, file.size)}</span>
      </span>
      <button
        type="button"
        disabled={busy}
        onClick={() => onOpen(file)}
        aria-label={`${DOCS.openFile} ${file.name}`}
        className="min-h-11 cursor-pointer rounded-2xl border-2 border-action px-4 text-[14px] font-extrabold text-action hover:bg-hint disabled:cursor-not-allowed disabled:opacity-60"
      >
        {DOCS.openFile}
      </button>
    </li>
  )
}

function Facts({ doc }: { doc: DocumentDetail }) {
  return (
    <div className={card}>
      {doc.place && <p className="text-[15px] font-bold text-ink">{doc.place}</p>}
      {doc.note && <p className="text-[15px] leading-normal break-words whitespace-pre-line text-ink">{doc.note}</p>}
      <p className="text-[13px] text-body">{addedLine(doc.createdAt, doc.createdBy)}</p>
      {doc.corrected && <p className="text-[13px] text-body">{correctedLine(doc.corrected.at, doc.corrected.by)}</p>}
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
  const query = useDocument(scope.subject ?? { kind: 'child', childId: '' }, documentId, !!scope.subject)
  const [opening, setOpening] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const deleteRef = useRef<HTMLButtonElement>(null)
  const navigate = useNavigate()
  const remove = useDeleteDocument(scope.subject ?? { kind: 'child', childId: '' })
  const doc = query.data
  const variant = isDesktop ? 'desktop' : 'phone'

  const confirmDelete = () => {
    setDeleteError(null)
    remove.mutate(documentId, {
      onSuccess: () => navigate(scope.basePath, { replace: true }),
      onError: (e) => setDeleteError(e instanceof OfflineError ? DOCS.offlineEdit : DOCS.deleteFailed),
    })
  }

  const open = async (file: DocumentFile) => {
    setProblem(null)
    setOpening(file.id)
    try {
      await openDocumentFile(scope.subject!, documentId, file, await getToken())
    } catch (e) {
      setProblem(openFailureText(e))
    } finally {
      setOpening(null)
    }
  }

  const gone = query.isError && query.error instanceof DocumentApiError && query.error.kind === 'notFound'
  return (
    <RoutinePageFrame
      isDesktop={isDesktop}
      childId={scope.childId}
      backLabel={DOCS.backList}
      backTo={scope.basePath}
      title={doc?.title ?? DOCS.title}
      subtitle={doc ? typeDateLine(doc.type, doc.studyDate) : scope.subtitle}
      state={query.isError ? 'error' : query.isPending || !scope.subject ? 'loading' : undefined}
      errorWhat="el documento"
      onRetry={() => void query.refetch()}
    >
      {gone && (
        <p role="alert" className="text-[16px] font-bold text-ink">
          {DOCS.gone}
        </p>
      )}
      {doc && (
        <>
          <Facts doc={doc} />
          {problem && (
            <p role="alert" className="rounded-2xl border-[1.5px] border-hint-border bg-surface px-4 py-3.5 text-[14px] text-body">
              {problem}
            </p>
          )}
          {doc.files.length > 0 && (
            <Section title="Archivos">
              <ul className="flex flex-col gap-2">
                {doc.files.map((f) => (
                  <FileRow key={f.id} file={f} onOpen={(file) => void open(file)} busy={opening === f.id} />
                ))}
              </ul>
              <p className="text-[13px] leading-normal text-body">{DOCS.filesDetail}</p>
            </Section>
          )}
          {doc.links.length > 0 && (
            <Section title="Ligas">
              <ul className="flex flex-col gap-2">
                {doc.links.map((l) => (
                  <LinkRow key={l.id} link={l} />
                ))}
              </ul>
              <p className="text-[13px] leading-normal text-body">{DOCS.linkNotice}</p>
            </Section>
          )}
          {doc.canWrite && (
            <div className="flex flex-col items-start gap-2">
              <Link to={`${scope.basePath}/${doc.id}/editar`} className={pageHeaderButton('secondary', variant)}>
                {DOCS.edit}
              </Link>
              <button
                ref={deleteRef}
                type="button"
                onClick={() => {
                  setDeleteError(null)
                  setConfirming(true)
                }}
                className="min-h-11 cursor-pointer text-[15px] font-extrabold text-error hover:underline"
              >
                {DOCS.deleteDoc}
              </button>
            </div>
          )}
          {!doc.canWrite && <p className="text-[13px] leading-normal text-body">{DOCS.caregiver}</p>}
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
