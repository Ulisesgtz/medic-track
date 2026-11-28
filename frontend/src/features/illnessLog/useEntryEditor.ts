import { useRef, useState } from 'react'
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

/**
 * All the state of the page of «Anotar» / «Corregir»: the form, the save, the deletion and the conflict. The page only draws it.
 */
export function useEntryEditor(scope: IllnessScope, entry: IllnessEntry | undefined, reread?: () => Promise<IllnessEntry | undefined>) {
  const subject = scope.subject
  const form = useEditorForm(scope, entry)
  const conflict = useConflict(entry, reread)
  const save = useSaveEntry(subject ?? NO_SUBJECT, entry?.id)
  const remove = useDeleteEntry(subject ?? NO_SUBJECT)
  const [message, setMessage] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const deleteOpener = useRef<HTMLButtonElement>(null)
  const consultations = useConsultationOptions(subject)

  const onSaveFailure = (failure: EntryFailure) => {
    switch (failure.kind) {
      case 'connection':
        return setMessage(ILLNESS.needsConnection)
      case 'conflict':
        return conflict.markConflict(failure.currentVersion)
      case 'limit':
        return setMessage(ILLNESS.limitReached)
      case 'validation':
        return form.setErrors(serverErrors(failure.details, scope.name))
      default:
        return setMessage(ILLNESS.saveFailed)
    }
  }

  const submit = () => {
    if (!subject) return
    const found = validate(form.values, new Date(), form.birth)
    form.setErrors(found)
    setMessage(null)
    if (Object.keys(found).length > 0) return
    save.mutate(toInput(form.values, entry ? conflict.version : undefined), { onSuccess: form.finish, onError: (e) => onSaveFailure(failureOf(e)) })
  }

  const onDeleteFailure = (failure: EntryFailure) => {
    if (failure.kind === 'connection') return setDeleteError(ILLNESS.needsConnection)
    if (failure.kind !== 'conflict') return setDeleteError(ILLNESS.deleteFailed)
    setDeleting(false)
    conflict.markConflict(failure.currentVersion)
  }

  const confirmDelete = () => {
    if (!entry) return
    setDeleteError(null)
    remove.mutate({ id: entry.id, version: conflict.version }, { onSuccess: form.finish, onError: (e) => onDeleteFailure(failureOf(e)) })
  }

  return {
    form,
    conflict,
    consultations,
    saving: save.isPending,
    removing: remove.isPending,
    message,
    deleting,
    setDeleting,
    deleteError,
    deleteOpener,
    submit,
    confirmDelete,
  }
}
