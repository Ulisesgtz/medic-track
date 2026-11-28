import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@clerk/react'
import { useQuery } from '@tanstack/react-query'
import { RoutinePageFrame } from '../supplements/RoutineFormPage'
import { fetchConsultations } from '../consultations/api'
import { dayKeyOf } from '../consultations/treatmentDays'
import { isConnectionFailure } from '../../shared/offline/offlineGuard'
import { useUnsavedWork } from '../../shared/appVersion/unsavedWork'
import { subjectKey } from '../../shared/subject'
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog'
import { useDiscardGuard } from '../../shared/ui/useDiscardGuard'
import { StickyActionBar } from '../../shared/ui/StickyActionBar'
import { pageHeaderButton } from '../../shared/ui/pageHeaderButton'
import { useSidebarSession } from '../home/useSidebarSession'
import { IllnessLogApiError } from './api'
import { useDeleteEntry, useSaveEntry } from './hooks'
import { EntryRow } from './EntryRow'
import { IllnessLogForm } from './IllnessLogForm'
import { blankValues, isDirty, serverErrors, toInput, validate, valuesOf, type FormErrors, type FormValues } from './illnessForm'
import { ILLNESS } from './illnessLogText'
import type { IllnessScope } from './useIllnessScope'
import type { IllnessEntry } from './types'

const NO_SUBJECT = { kind: 'child', childId: '' } as const
const notice = 'rounded-2xl border-[1.5px] border-hint-border bg-surface px-4 py-3.5 text-[14px] leading-normal text-body'

interface IllnessEntryEditorProps {
  scope: IllnessScope
  /** Correcting: the saved entry. Absent = writing a new one. */
  entry?: IllnessEntry
  /** Reads the log again and answers the entry as it is saved now (for «Ver la versión nueva»). */
  reread?: () => Promise<IllnessEntry | undefined>
}

/**
 * The page of «Anotar» and «Corregir» (specs/082, contracts/ui.md): one component for both, so the form, its checks, its words and its
 * way out live in one place. Writing: the day and hour of now, nothing else filled in. Correcting: what was saved, the version it was
 * read at, «Eliminar anotación» with a neutral confirmation, and — if another person corrected it first — a notice that keeps what was
 * typed and lets the parent see the new version apart before saving on top of it. Leaving with something typed asks first.
 */
export function IllnessEntryEditor({ scope, entry, reread }: IllnessEntryEditorProps) {
  const { subject } = scope
  const navigate = useNavigate()
  const { isDesktop } = useSidebarSession()
  const variant = isDesktop ? 'desktop' : 'phone'
  const { getToken } = useAuth()
  const consultations = useQuery({
    queryKey: ['consultations', subject ? subjectKey(subject) : undefined],
    queryFn: async () => fetchConsultations(subject!, await getToken()),
    enabled: !!subject,
    retry: false,
  })
  const save = useSaveEntry(subject ?? NO_SUBJECT, entry?.id)
  const remove = useDeleteEntry(subject ?? NO_SUBJECT)
  const [initial] = useState<FormValues>(() => (entry ? valuesOf(entry) : blankValues()))
  const [values, setValues] = useState<FormValues>(initial)
  const [errors, setErrors] = useState<FormErrors>({})
  const [message, setMessage] = useState<string | null>(null)
  const [version, setVersion] = useState(entry?.version ?? 1)
  const [conflict, setConflict] = useState(false)
  const [newer, setNewer] = useState<IllnessEntry | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const deleteOpener = useRef<HTMLButtonElement>(null)

  const dirty = isDirty(values, initial) && !done
  useUnsavedWork(dirty)
  const backTo = scope.basePath
  const guard = useDiscardGuard({ isDirty: () => dirty, title: ILLNESS.leaveTitle, body: ILLNESS.leaveBody })
  const leave = (e: { preventDefault: () => void; currentTarget?: EventTarget | null }) => guard.guardLink(e, backTo)
  const now = new Date()
  const today = dayKeyOf(now.getFullYear(), now.getMonth(), now.getDate())
  const birth = scope.birthDate ? { date: scope.birthDate, name: scope.name ?? '' } : undefined
  const finish = () => {
    setDone(true)
    navigate(backTo, { replace: true })
  }

  const submit = () => {
    if (!subject) return
    const found = validate(values, new Date(), birth)
    setErrors(found)
    setMessage(null)
    if (Object.keys(found).length > 0) return
    save.mutate(toInput(values, entry ? version : undefined), {
      onSuccess: finish,
      onError: (e) => {
        if (isConnectionFailure(e)) setMessage(ILLNESS.needsConnection)
        else if (e instanceof IllnessLogApiError && e.kind === 'conflict') {
          setConflict(true)
          if (e.currentVersion) setVersion(e.currentVersion)
        } else if (e instanceof IllnessLogApiError && e.kind === 'limit') setMessage(ILLNESS.limitReached)
        else if (e instanceof IllnessLogApiError && e.kind === 'validation_error' && e.details?.length) setErrors(serverErrors(e.details, scope.name))
        else setMessage(ILLNESS.saveFailed)
      },
    })
  }

  const seeNewer = async () => {
    const latest = await reread?.()
    if (latest) {
      setNewer(latest)
      setVersion(latest.version)
    }
  }

  const confirmDelete = () => {
    if (!entry) return
    setDeleteError(null)
    remove.mutate(
      { id: entry.id, version },
      {
        onSuccess: finish,
        onError: (e) => {
          if (isConnectionFailure(e)) setDeleteError(ILLNESS.needsConnection)
          else if (e instanceof IllnessLogApiError && e.kind === 'conflict') {
            setDeleting(false)
            setConflict(true)
            if (e.currentVersion) setVersion(e.currentVersion)
          } else setDeleteError(ILLNESS.deleteFailed)
        },
      },
    )
  }

  const saveButton = (
    <button type="button" disabled={save.isPending} onClick={submit} className={`${pageHeaderButton('primary', variant)} disabled:cursor-not-allowed disabled:opacity-60`}>
      {save.isPending ? ILLNESS.saving : ILLNESS.save}
    </button>
  )
  const form = (v: 'phone' | 'desktop') => (
    <IllnessLogForm
      values={values}
      errors={errors}
      onChange={(p) => setValues((prev) => ({ ...prev, ...p }))}
      variant={v}
      today={today}
      birthDate={scope.birthDate}
      personal={scope.personal}
      consultations={consultations.data ?? []}
    />
  )
  const deleteButton = entry && (
    <button
      ref={deleteOpener}
      type="button"
      onClick={() => setDeleting(true)}
      className="inline-flex min-h-11 cursor-pointer items-center self-start text-[15px] font-extrabold text-action hover:underline"
    >
      {ILLNESS.deleteEntry}
    </button>
  )

  return (
    <RoutinePageFrame
      isDesktop={isDesktop}
      childId={scope.childId}
      backLabel={ILLNESS.backLog}
      backTo={backTo}
      backOnClick={leave}
      title={entry ? ILLNESS.editTitle : ILLNESS.addTitle}
      subtitle={scope.subtitle}
      maxWidth="max-w-[904px]"
    >
      {message && (
        <p role="alert" className={notice}>
          {message}
        </p>
      )}
      {conflict && (
        <div role="alert" className={`flex flex-col items-start gap-1 ${notice}`}>
          <p className="font-bold text-ink">{ILLNESS.conflict}</p>
          <button type="button" onClick={() => void seeNewer()} className="min-h-11 cursor-pointer text-[15px] font-extrabold text-action hover:underline">
            {ILLNESS.seeNewer}
          </button>
        </div>
      )}
      {newer && (
        <section aria-label={ILLNESS.newerTitle} className="flex flex-col gap-2">
          <h2 className="text-[13px] font-extrabold tracking-[0.08em] text-action uppercase">{ILLNESS.newerTitle}</h2>
          <ul>
            <EntryRow entry={newer} />
          </ul>
        </section>
      )}
      {isDesktop ? (
        <section className="flex max-w-[600px] flex-col gap-5 rounded-2xl border border-line bg-surface p-7">
          {form('desktop')}
          {deleteButton}
          <StickyActionBar variant="desktop">
            <button
              type="button"
              onClick={(e) => {
                leave(e)
                if (!e.defaultPrevented) navigate(backTo)
              }}
              className={pageHeaderButton('secondary', 'desktop')}
            >
              {ILLNESS.cancel}
            </button>
            {saveButton}
          </StickyActionBar>
        </section>
      ) : (
        <>
          {form('phone')}
          {deleteButton}
          <StickyActionBar variant="phone">{saveButton}</StickyActionBar>
        </>
      )}
      {deleting && (
        <ConfirmDialog
          title={ILLNESS.deleteEntry}
          body={ILLNESS.deleteBody}
          confirmLabel={ILLNESS.deleteConfirm}
          busyLabel={ILLNESS.deleting}
          tone="ink"
          busy={remove.isPending}
          error={deleteError}
          onConfirm={confirmDelete}
          onCancel={() => setDeleting(false)}
          opener={deleteOpener}
        />
      )}
      {guard.dialog}
    </RoutinePageFrame>
  )
}
