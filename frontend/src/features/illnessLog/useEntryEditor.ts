import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@clerk/react'
import { useQuery } from '@tanstack/react-query'
import { fetchConsultations } from '../consultations/api'
import { dayKeyOf } from '../consultations/treatmentDays'
import { useUnsavedWork } from '../../shared/appVersion/unsavedWork'
import { subjectKey, type Subject } from '../../shared/subject'
import { useDiscardGuard } from '../../shared/ui/useDiscardGuard'
import { useDeleteEntry, useSaveEntry } from './hooks'
import { failureOf, type EntryFailure } from './entryFailure'
import { blankValues, isDirty, serverErrors, toInput, validate, valuesOf, type FormErrors, type FormValues } from './illnessForm'
import { ILLNESS } from './illnessLogText'
import { revealFirstError } from './revealError'
import type { IllnessScope } from './useIllnessScope'
import type { IllnessEntry } from './types'

const NO_SUBJECT = { kind: 'child', childId: '' } as const

/** The consultations the entry can be linked to (the subject's own, read once). */
function useConsultationOptions(subject: Subject | undefined) {
  const { getToken } = useAuth()
  const query = useQuery({
    queryKey: ['consultations', subject ? subjectKey(subject) : undefined],
    queryFn: async () => fetchConsultations(subject!, await getToken()),
    enabled: !!subject,
    retry: false,
  })
  return query.data ?? []
}

/** The version an entry is corrected on top of, and the conflict when somebody else saved first. */
function useConflict(entry: IllnessEntry | undefined, reread: (() => Promise<IllnessEntry | undefined>) | undefined) {
  const [version, setVersion] = useState(entry?.version ?? 1)
  const [conflict, setConflict] = useState(false)
  const [newer, setNewer] = useState<IllnessEntry | null>(null)
  const markConflict = (currentVersion?: number) => {
    setConflict(true)
    if (currentVersion) setVersion(currentVersion)
  }
  const seeNewer = async () => {
    const latest = await reread?.()
    if (latest) {
      setNewer(latest)
      setVersion(latest.version)
    }
  }
  return { version, conflict, newer, markConflict, seeNewer }
}

/** What the form holds, whether it was touched, and the way out (asking first when something is typed). */
function useEditorForm(scope: IllnessScope, entry: IllnessEntry | undefined) {
  const navigate = useNavigate()
  const [initial] = useState<FormValues>(() => (entry ? valuesOf(entry) : blankValues()))
  const [values, setValues] = useState<FormValues>(initial)
  const [errors, setErrors] = useState<FormErrors>({})
  const [done, setDone] = useState(false)
  const dirty = isDirty(values, initial) && !done
  useUnsavedWork(dirty)
  const guard = useDiscardGuard({ isDirty: () => dirty, title: ILLNESS.leaveTitle, body: ILLNESS.leaveBody })
  const backTo = scope.basePath
  const finish = () => {
    setDone(true)
    navigate(backTo, { replace: true })
  }
  const now = new Date()
  const today = dayKeyOf(now.getFullYear(), now.getMonth(), now.getDate())
  const birth = scope.birthDate ? { date: scope.birthDate, name: scope.name ?? '' } : undefined
  const leave = (e: { preventDefault: () => void; currentTarget?: EventTarget | null }) => guard.guardLink(e, backTo)
  return { values, setValues, errors, setErrors, today, birth, backTo, finish, guard, leave, navigate }
}

/** What the page says for a failure that has a sentence of its own (a conflict and the field errors are drawn apart). */
const SAVE_MESSAGES: Record<EntryFailure['kind'], string> = {
  connection: ILLNESS.needsConnection,
  limit: ILLNESS.limitReached,
  other: ILLNESS.saveFailed,
  conflict: ILLNESS.saveFailed,
  validation: ILLNESS.saveFailed,
}

type Form = ReturnType<typeof useEditorForm>
type Conflict = ReturnType<typeof useConflict>

/** Validates and saves; every failure becomes a sentence or the field errors, never the server's own words. */
function useEntrySave(scope: IllnessScope, entry: IllnessEntry | undefined, form: Form, conflict: Conflict) {
  const subject = scope.subject
  const save = useSaveEntry(subject ?? NO_SUBJECT, entry?.id)
  const [message, setMessage] = useState<string | null>(null)
  // Each time the form is refused (here or by the server) the first error is brought into view once the page has drawn it.
  const [refusals, setRefusals] = useState(0)
  useEffect(() => {
    if (refusals > 0) revealFirstError()
  }, [refusals])

  const onFailure = (failure: EntryFailure) => {
    if (failure.kind === 'conflict') return conflict.markConflict(failure.currentVersion)
    if (failure.kind === 'validation') {
      form.setErrors(serverErrors(failure.details, scope.name))
      return setRefusals((n) => n + 1)
    }
    setMessage(SAVE_MESSAGES[failure.kind])
  }

  const submit = () => {
    if (!subject) return
    const found = validate(form.values, new Date(), form.birth)
    form.setErrors(found)
    setMessage(null)
    if (Object.keys(found).length > 0) return setRefusals((n) => n + 1)
    save.mutate(toInput(form.values, entry ? conflict.version : undefined), { onSuccess: form.finish, onError: (e) => onFailure(failureOf(e)) })
  }
  return { saving: save.isPending, message, submit }
}

/** «Eliminar anotación»: the confirmation, the request and what a failure says. */
function useEntryDelete(subject: Subject | undefined, entry: IllnessEntry | undefined, form: Form, conflict: Conflict) {
  const remove = useDeleteEntry(subject ?? NO_SUBJECT)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const deleteOpener = useRef<HTMLButtonElement>(null)

  const onFailure = (failure: EntryFailure) => {
    if (failure.kind === 'connection') return setDeleteError(ILLNESS.needsConnection)
    if (failure.kind !== 'conflict') return setDeleteError(ILLNESS.deleteFailed)
    setDeleting(false)
    conflict.markConflict(failure.currentVersion)
  }

  const confirmDelete = () => {
    if (!entry) return
    setDeleteError(null)
    remove.mutate({ id: entry.id, version: conflict.version }, { onSuccess: form.finish, onError: (e) => onFailure(failureOf(e)) })
  }
  return { removing: remove.isPending, deleting, setDeleting, deleteError, deleteOpener, confirmDelete }
}

/**
 * All the state of the page of «Anotar» / «Corregir»: the form, the save, the deletion and the conflict. The page only draws it.
 */
export function useEntryEditor(scope: IllnessScope, entry: IllnessEntry | undefined, reread?: () => Promise<IllnessEntry | undefined>) {
  const form = useEditorForm(scope, entry)
  const conflict = useConflict(entry, reread)
  const consultations = useConsultationOptions(scope.subject)
  return { form, conflict, consultations, ...useEntrySave(scope, entry, form, conflict), ...useEntryDelete(scope.subject, entry, form, conflict) }
}
