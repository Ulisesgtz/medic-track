import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useUnsavedWork } from '../../shared/appVersion/unsavedWork'
import { OfflineError, useConnectivity } from '../../shared/offline/connectivity'
import { OfflineMissing } from '../../shared/offline/OfflineMissing'
import { dayKey } from '../consultations/treatmentDays'
import { pageHeaderButton } from '../../shared/ui/pageHeaderButton'
import { StickyActionBar } from '../../shared/ui/StickyActionBar'
import { useDiscardGuard } from '../../shared/ui/useDiscardGuard'
import { FreemiumLimitModal } from '../account-signup/FreemiumLimitModal'
import { useSidebarSession } from '../home/useSidebarSession'
import { RoutinePageFrame } from '../supplements/RoutineFormPage'
import { DocumentApiError } from './api'
import { openButton } from './LinkRow'
import { DocumentFormFields } from './DocumentFormFields'
import { DocumentVersionDialog } from './DocumentVersionDialog'
import { reconcileWithSaved } from './reconcile'
import {
  blankValues,
  isDirty,
  serverErrors,
  toInput,
  toUpdateInput,
  validate,
  valuesOfDetail,
  type FormErrors,
  type FormValues,
} from './documentForm'
import { DOCS, typeDateLine } from './documentText'
import { useCreateDocument, useDocument, useDocuments, useUpdateDocument } from './hooks'
import type { DocumentDetail } from './types'
import { useDocumentScope } from './useDocumentScope'
import { useFileUploads } from './useFileUploads'

/** The first error of the page is brought into view once the form has drawn it. */
function revealFirstError() {
  document.querySelector<HTMLElement>('[role="alert"]')?.scrollIntoView?.({ block: 'center' })
}

/** What a save that was not refused for a field says (a refusal by the plan opens the notice instead). */
function failureText(e: unknown, editing: boolean): string {
  if (!(e instanceof OfflineError)) return DOCS.saveFailed
  return editing ? DOCS.offlineEdit : DOCS.offlineAdd
}

/** D6: somebody saved the document while this one was open. What was typed stays; the saved version is named and can be taken as the base. */
function ConflictBanner({
  saved,
  onSeeNew,
}: {
  saved: DocumentDetail | null
  onSeeNew: () => void
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-2.5 rounded-2xl border-2 border-ink bg-surface px-4 py-3.5"
    >
      <p className="text-[16px] leading-[normal] font-extrabold text-ink">{DOCS.conflictTitle}</p>
      {saved && (
        <p className="text-[14px] leading-normal text-body">
          {saved.title} · {typeDateLine(saved.type, saved.studyDate)}
        </p>
      )}
      <button
        type="button"
        onClick={onSeeNew}
        className="inline-flex min-h-11 cursor-pointer items-center rounded-[14px] border-2 border-action px-[18px] text-[15px] font-extrabold text-action hover:bg-hint"
      >
        {DOCS.conflictAction}
      </button>
    </div>
  )
}

/**
 * `…/documentos/nuevo` and `…/documentos/:documentId/editar` (specs/103 US1 and US3): «Agregar documento» as a page in the phone's and the web's design (never
 * mixed). The files go up as they are chosen; «Guardar» sends the form with their ids. Leaving with something typed or attached asks
 * first. The server decides the plan: a refusal opens the plan notice keeping what was captured.
 */
export function DocumentEditorPage() {
  const scope = useDocumentScope()
  const { isDesktop } = useSidebarSession()
  const navigate = useNavigate()
  const variant = isDesktop ? 'desktop' : 'phone'
  const { documentId } = useParams<{ documentId: string }>()
  const editing = documentId !== undefined
  const subject = scope.subject ?? { kind: 'child' as const, childId: '' }
  const saved = useDocument(subject, documentId ?? '', editing && !!scope.subject)
  const list = useDocuments(subject, !!scope.subject)
  const [initial, setInitial] = useState<FormValues>(() => blankValues())
  const [version, setVersion] = useState<number | null>(null)
  const [conflict, setConflict] = useState(false)
  const [values, setValues] = useState<FormValues>(initial)
  const [errors, setErrors] = useState<FormErrors>({})
  const [message, setMessage] = useState<string | null>(null)
  const [planOpen, setPlanOpen] = useState(false)
  const [refusals, setRefusals] = useState(0)
  const [done, setDone] = useState(false)
  const create = useCreateDocument(subject)
  const update = useUpdateDocument(subject, documentId ?? '')
  const saving = create.isPending || update.isPending
  const blocked = list.data !== undefined && !list.data.planAllowsAdd
  const [savedView, setSavedView] = useState<DocumentDetail | null>(null)
  // «Ver la versión nueva» is gone (with the banner) by the time its window opens, so focus returns to Guardar, which stays.
  const saveRef = useRef<HTMLButtonElement>(null)
  // The uploads live here, above the phone and web layouts: a window that crosses 900 px remounts the form, never the upload.
  const uploads = useFileUploads(subject, (update) => setValues((v) => ({ ...v, files: update(v.files) })))
  const pendingFiles = uploads.sending.length
  const offline = useConnectivity() === 'offline'
  // A file that was chosen and has not finished going up is work too: leaving then asks first.
  const dirty = (isDirty(values, initial) || pendingFiles > 0) && !done
  useUnsavedWork(dirty)
  const guard = useDiscardGuard({
    isDirty: () => dirty,
    title: DOCS.leaveTitle,
    body: DOCS.leaveBody,
  })
  const today = dayKey(new Date())

  useEffect(() => {
    if (refusals > 0) revealFirstError()
  }, [refusals])

  // The saved document is the base of an edit: it fills the form once (a later read never overwrites what was typed). A copy kept on
  // the phone has its links' addresses emptied (D10): the form never starts from one, it waits for a server answer whose links have their addresses (a failed read does not count).
  const [seeded, setSeeded] = useState(false)
  const usable = !!saved.data && !saved.data.links.some((l) => l.url === '')
  if (editing && !seeded && saved.data && usable) {
    const base = valuesOfDetail(saved.data)
    setSeeded(true)
    setInitial(base)
    setValues(base)
    setVersion(saved.data.version)
  }

  const seeNew = async () => {
    const fresh = await saved.refetch()
    const detail = fresh.data
    if (!detail || fresh.isError) return setMessage(DOCS.saveFailed)
    // What was typed stays; the attachments are made to match the saved revision and the next save is made on top of its version.
    setValues((v) => reconcileWithSaved(v, initial, detail))
    setInitial(valuesOfDetail(detail))
    setVersion(detail.version)
    setConflict(false)
    setMessage(null)
    setSavedView(detail)
  }

  const refuse = (found: FormErrors) => {
    setErrors(found)
    setRefusals((n) => n + 1)
  }

  const onFailure = (e: unknown) => {
    if (e instanceof DocumentApiError && e.kind === 'plan') return setPlanOpen(true)
    if (e instanceof DocumentApiError && e.kind === 'conflict') return setConflict(true)
    if (e instanceof DocumentApiError && e.kind === 'validation')
      return refuse(serverErrors(e.details, values, new Date(), scope.birthDate, scope.name))
    setMessage(failureText(e, editing))
  }

  const submit = () => {
    if (!scope.subject || saving || (editing && version === null)) return
    if (pendingFiles > 0) return setMessage(DOCS.uploadsPending)
    setMessage(null)
    const found = validate(values, new Date(), scope.birthDate, scope.name)
    if (Object.keys(found).length > 0) return refuse(found)
    setErrors({})
    const handlers = {
      onSuccess: (doc: DocumentDetail) => {
        setDone(true)
        navigate(`${scope.basePath}/${doc.id}`, { replace: true })
      },
      onError: onFailure,
    }
    if (editing) update.mutate(toUpdateInput(values, version ?? 0), handlers)
    else create.mutate(toInput(values), handlers)
  }

  // Correcting goes back to the document (the mock's «← Radiografía de tórax»); adding, to the list.
  const backTo = editing ? `${scope.basePath}/${documentId}` : scope.basePath
  const backLabel = editing
    ? `← ${saved.data?.title ?? DOCS.title}`
    : scope.personal
      ? DOCS.backMine
      : DOCS.backList(scope.name)
  const leave = (e: MouseEvent) => guard.guardLink(e, backTo)
  const save = (
    <button
      ref={saveRef}
      type="button"
      disabled={saving}
      onClick={submit}
      className={`${pageHeaderButton('primary', variant, { tall: true, large: true })} ${isDesktop ? 'min-w-40' : ''} disabled:cursor-not-allowed disabled:opacity-60`}
    >
      {saving ? DOCS.saving : DOCS.save}
    </button>
  )
  const fields = (
    <DocumentFormFields
      subject={subject}
      onBlocked={blocked ? () => setPlanOpen(true) : undefined}
      values={values}
      errors={errors}
      onChange={(patch) => setValues((v) => ({ ...v, ...patch }))}
      onFiles={(update) => setValues((v) => ({ ...v, files: update(v.files) }))}
      uploads={uploads}
      disabled={saving}
      today={today}
      birthDate={scope.birthDate}
    />
  )

  const formCard =
    'flex flex-col gap-5 rounded-[22px] bg-surface shadow-[0_8px_20px_rgba(4,37,43,0.07)]'
  const topNotes = (
    <>
      {conflict && <ConflictBanner saved={saved.data ?? null} onSeeNew={() => void seeNew()} />}
      {message && (
        <p
          role="alert"
          className="rounded-2xl border-2 border-ink bg-surface px-4 py-3.5 text-[16px] leading-[normal] font-extrabold text-ink"
        >
          {message}
        </p>
      )}
    </>
  )
  const cancel = (
    <button
      type="button"
      onClick={(e) => {
        leave(e)
        if (!e.defaultPrevented) navigate(backTo)
      }}
      className={`${openButton} min-h-[52px]! min-w-[118px]! rounded-2xl! px-5! text-[16px]!`}
    >
      {DOCS.cancel}
    </button>
  )
  if (editing && offline && version === null) return <OfflineMissing />
  return (
    <RoutinePageFrame
      isDesktop={isDesktop}
      childId={scope.childId}
      backLabel={backLabel}
      backTo={backTo}
      backOnClick={leave}
      title={editing ? DOCS.editTitle : DOCS.addTitle}
      state={
        editing && saved.isError ? 'error' : editing && version === null ? 'loading' : undefined
      }
      errorWhat="el documento"
      onRetry={() => void saved.refetch()}
      phoneContent="gap-4"
    >
      {isDesktop ? (
        <div className="flex max-w-[720px] flex-col gap-[18px]">
          <section className={`${formCard} p-[26px]`}>
            {topNotes}
            {fields}
          </section>
          <div className="flex justify-end gap-3">
            {cancel}
            {save}
          </div>
        </div>
      ) : (
        <>
          <section className={`${formCard} p-[18px]`}>
            {topNotes}
            {fields}
          </section>
          <StickyActionBar variant="phone" row>
            {cancel}
            {save}
          </StickyActionBar>
        </>
      )}
      {(planOpen || (!editing && blocked)) && (
        <FreemiumLimitModal
          reason="documents"
          onStayFree={() =>
            planOpen ? setPlanOpen(false) : navigate(scope.basePath, { replace: true })
          }
          onViewPlans={() => navigate('/planes')}
        />
      )}
      {guard.dialog}
      {savedView && (
        <DocumentVersionDialog
          doc={savedView}
          variant={variant}
          opener={saveRef}
          onClose={() => setSavedView(null)}
        />
      )}
    </RoutinePageFrame>
  )
}
