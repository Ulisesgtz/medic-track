import { useEffect, useState, type MouseEvent } from 'react'
import { useNavigate } from 'react-router-dom'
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
import { blankValues, isDirty, serverErrors, toInput, validate, type FormErrors, type FormValues } from './documentForm'
import { DOCS } from './documentText'
import { useCreateDocument } from './hooks'
import { useDocumentScope } from './useDocumentScope'

/** The first error of the page is brought into view once the form has drawn it. */
function revealFirstError() {
  document.querySelector<HTMLElement>('[role="alert"]')?.scrollIntoView?.({ block: 'center' })
}

/** What a save that was not refused for a field says (a refusal by the plan opens the notice instead). */
function failureText(e: unknown): string {
  return e instanceof OfflineError ? DOCS.offlineAdd : DOCS.saveFailed
}

/**
 * `/children/:childId/documentos/nuevo` (specs/103 US1): «Agregar documento» as a page in the phone's and the web's design (never
 * mixed). The files go up as they are chosen; «Guardar» sends the form with their ids. Leaving with something typed or attached asks
 * first. The server decides the plan: a refusal opens the plan notice keeping what was captured.
 */
export function DocumentEditorPage() {
  const scope = useDocumentScope()
  const { isDesktop } = useSidebarSession()
  const navigate = useNavigate()
  const variant = isDesktop ? 'desktop' : 'phone'
  const [initial] = useState<FormValues>(() => blankValues())
  const [values, setValues] = useState<FormValues>(initial)
  const [errors, setErrors] = useState<FormErrors>({})
  const [message, setMessage] = useState<string | null>(null)
  const [planOpen, setPlanOpen] = useState(false)
  const [refusals, setRefusals] = useState(0)
  const [done, setDone] = useState(false)
  const create = useCreateDocument(scope.subject ?? { kind: 'child', childId: '' })
  const dirty = isDirty(values, initial) && !done
  useUnsavedWork(dirty)
  const guard = useDiscardGuard({ isDirty: () => dirty, title: DOCS.leaveTitle, body: DOCS.leaveBody })
  const today = dayKey(new Date())

  useEffect(() => {
    if (refusals > 0) revealFirstError()
  }, [refusals])

  const refuse = (found: FormErrors) => {
    setErrors(found)
    setRefusals((n) => n + 1)
  }

  const onFailure = (e: unknown) => {
    if (e instanceof DocumentApiError && e.kind === 'plan') return setPlanOpen(true)
    if (e instanceof DocumentApiError && e.kind === 'validation') return refuse(serverErrors(e.details, values, new Date(), scope.birthDate, scope.name))
    setMessage(failureText(e))
  }

  const submit = () => {
    if (!scope.subject || create.isPending) return
    setMessage(null)
    const found = validate(values, new Date(), scope.birthDate, scope.name)
    if (Object.keys(found).length > 0) return refuse(found)
    setErrors({})
    create.mutate(toInput(values), {
      onSuccess: (doc) => {
        setDone(true)
        navigate(`${scope.basePath}/${doc.id}`, { replace: true })
      },
      onError: onFailure,
    })
  }

  const leave = (e: MouseEvent) => guard.guardLink(e, scope.basePath)
  const save = (
    <button type="button" disabled={create.isPending} onClick={submit} className={`${pageHeaderButton('primary', variant)} disabled:cursor-not-allowed disabled:opacity-60`}>
      {create.isPending ? DOCS.saving : DOCS.save}
    </button>
  )
  const fields = (
    <DocumentFormFields
      subject={scope.subject ?? { kind: 'child', childId: '' }}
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
      title={DOCS.addTitle}
      subtitle={scope.subtitle}
      maxWidth="max-w-[904px]"
    >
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
      {planOpen && <FreemiumLimitModal reason="documents" onStayFree={() => setPlanOpen(false)} onViewPlans={() => navigate('/planes')} />}
      {guard.dialog}
    </RoutinePageFrame>
  )
}
