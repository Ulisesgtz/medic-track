import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useUnsavedWork } from '../../shared/appVersion/unsavedWork'
import { OfflineError } from '../../shared/offline/connectivity'
import { dayKey } from '../consultations/treatmentDays'
import { pageHeaderButton } from '../../shared/ui/pageHeaderButton'
import { StickyActionBar } from '../../shared/ui/StickyActionBar'
import { useDiscardGuard } from '../../shared/ui/useDiscardGuard'
import { FreemiumLimitModal } from '../account-signup/FreemiumLimitModal'
import { useSidebarSession } from '../home/useSidebarSession'
import { RoutinePageFrame } from '../supplements/RoutineFormPage'
import { DocumentApiError } from './api'
import { DocumentFormFields } from './DocumentFormFields'
import { blankValues, isDirty, serverErrors, toInput, toUpdateInput, validate, valuesOfDetail, type FormErrors, type FormValues } from './documentForm'
import { DOCS, typeDateLine } from './documentText'
import { useCreateDocument, useDocument, useDocuments, useUpdateDocument } from './hooks'
import type { DocumentDetail } from './types'
import { useDocumentScope } from './useDocumentScope'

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
function ConflictBanner({ saved, onSeeNew }: { saved: DocumentDetail | null; onSeeNew: () => void }) {
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-2xl border-[1.5px] border-hint-border bg-surface px-4 py-3.5 text-[14px] leading-normal text-body">
      <p className="font-extrabold text-ink">{DOCS.conflictTitle}</p>
      {saved && (
        <p>
          {saved.title} · {typeDateLine(saved.type, saved.studyDate)}
        </p>
      )}
      <button type="button" onClick={onSeeNew} className="min-h-11 cursor-pointer self-start rounded-2xl border-2 border-action px-4 text-[14px] font-extrabold text-action hover:bg-hint">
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
  const dirty = isDirty(values, initial) && !done
  useUnsavedWork(dirty)
  const guard = useDiscardGuard({ isDirty: () => dirty, title: DOCS.leaveTitle, body: DOCS.leaveBody })
  const today = dayKey(new Date())

  useEffect(() => {
    if (refusals > 0) revealFirstError()
  }, [refusals])

  // The saved document is the base of an edit: it fills the form once (a later read never overwrites what was typed).
  const filled = useRef(false)
  useEffect(() => {
    if (!editing || filled.current || !saved.data) return
    filled.current = true
    const base = valuesOfDetail(saved.data)
    setInitial(base)
    setValues(base)
    setVersion(saved.data.version)
  }, [editing, saved.data])

  const seeNew = async () => {
    const fresh = await saved.refetch()
    if (!fresh.data) return
    setVersion(fresh.data.version)
    setConflict(false)
    setMessage(null)
  }

  const refuse = (found: FormErrors) => {
    setErrors(found)
    setRefusals((n) => n + 1)
  }

  const onFailure = (e: unknown) => {
    if (e instanceof DocumentApiError && e.kind === 'plan') return setPlanOpen(true)
    if (e instanceof DocumentApiError && e.kind === 'conflict') return setConflict(true)
    if (e instanceof DocumentApiError && e.kind === 'validation') return refuse(serverErrors(e.details, values, new Date(), scope.birthDate, scope.name))
    setMessage(failureText(e, editing))
  }

  const submit = () => {
    if (!scope.subject || saving || (editing && version === null)) return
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

  const leave = (e: MouseEvent) => guard.guardLink(e, scope.basePath)
  const save = (
    <button type="button" disabled={saving} onClick={submit} className={`${pageHeaderButton('primary', variant)} disabled:cursor-not-allowed disabled:opacity-60`}>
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
      today={today}
      birthDate={scope.birthDate}
    />
  )

  return (
    <RoutinePageFrame
      isDesktop={isDesktop}
      childId={scope.childId}
      backLabel={DOCS.backList}
      backTo={scope.basePath}
      backOnClick={leave}
      title={editing ? DOCS.editTitle : DOCS.addTitle}
      state={editing && saved.isError ? 'error' : editing && version === null ? 'loading' : undefined}
      errorWhat="el documento"
      onRetry={() => void saved.refetch()}
      subtitle={scope.subtitle}
      maxWidth="max-w-[904px]"
    >
      {conflict && <ConflictBanner saved={saved.data ?? null} onSeeNew={() => void seeNew()} />}
      {message && (
        <p role="alert" className="rounded-2xl border-[1.5px] border-hint-border bg-surface px-4 py-3.5 text-[14px] leading-normal text-body">
          {message}
        </p>
      )}
      {isDesktop ? (
        <section className="flex max-w-[600px] flex-col gap-5 rounded-2xl border border-line bg-surface p-7">
          {fields}
          <StickyActionBar variant="desktop">
            <button
              type="button"
              onClick={(e) => {
                leave(e)
                if (!e.defaultPrevented) navigate(scope.basePath)
              }}
              className={pageHeaderButton('secondary', 'desktop')}
            >
              {DOCS.cancel}
            </button>
            {save}
          </StickyActionBar>
        </section>
      ) : (
        <>
          {fields}
          <StickyActionBar variant="phone">{save}</StickyActionBar>
        </>
      )}
      {(planOpen || (!editing && blocked)) && (
        <FreemiumLimitModal
          reason="documents"
          onStayFree={() => (planOpen ? setPlanOpen(false) : navigate(scope.basePath, { replace: true }))}
          onViewPlans={() => navigate('/planes')}
        />
      )}
      {guard.dialog}
    </RoutinePageFrame>
  )
}
