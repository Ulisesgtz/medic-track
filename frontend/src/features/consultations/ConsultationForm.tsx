import { useCallback, useEffect, useRef, useState } from 'react'
import type { SubjectRef } from '../../shared/subject'
import { errorClass, fieldMultiline, fieldProposed, labelClass } from '../../shared/ui/formStyles'
import { useAuth } from '@clerk/react'
import { useNavigate } from 'react-router-dom'
import { Controller, useForm, useFieldArray, useWatch, type Path } from 'react-hook-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchSymptoms, type Symptom } from '../../shared/catalog/api'
import { SYMPTOMS_QUERY_KEY } from '../../shared/catalog/useCatalog'
import { MedicationFieldset } from './MedicationFieldset'

import { useOcrSuggestion } from './useOcrSuggestion'
import { extractMedications, extractPrescriptionHints } from './prescriptionText'
import { AppointmentFields } from '../appointments/AppointmentFields'
import { createAppointment } from '../appointments/api'
import {
  emptyAppointmentValues,
  hasAppointment,
  toAppointmentInput,
  validateAppointment,
  type AppointmentErrors,
} from '../appointments/appointmentValues'
import { blobToBase64, shrinkPhoto } from './shrinkPhoto'
import { Notice } from '../../shared/ui/Notice'
import { PHOTO_STORAGE_TEXT } from '../../shared/photoStorage'
import { createConsultation, updateConsultation, ConsultationApiError, type CreateConsultationPayload } from './api'
import { PageHeader } from '../../shared/ui/PageHeader'
import { pageHeaderButton } from '../../shared/ui/pageHeaderButton'
import { StickyActionBar } from '../../shared/ui/StickyActionBar'
import { EDIT_TEXT } from './editText'
import { hasScheduleChange, toMedicationPayload, toUpdatePayload, type MedicationFlags } from './editValues'
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog'
import { missingFieldsText } from './missingFields'
import { SymptomPicker } from './SymptomPicker'
import { DoctorField } from '../doctors/DoctorField'
import { FreemiumLimitModal } from '../account-signup/FreemiumLimitModal'

export interface MedicationFormValues {
  /** The saved medication this row edits (specs/051); absent for a new one. */
  medicationId?: string
  name: string
  /** Specs/095: with a schedule (the default) or «en caso de», which has an indication and no schedule. */
  kind: 'scheduled' | 'as_needed'
  /** What the doctor said, as the parent wrote it; only an «en caso de» medication has one. */
  indication: string
  frequencyHours: string
  durationDays: string
  startTime: string
}

export interface ConsultationFormValues {
  doctorName: string
  /** The family's directory doctor chosen for the name (specs/099), or null while it is only text. */
  doctorId: string | null
  consultDate: string
  /** "Notas previas a la consulta" (specs/012). */
  notes: string
  /** Codes of the symptoms the parent tapped (specs/012). */
  symptomCodes: string[]
  /** Save only as a record (specs/024): no start times, no doses, no reminders. */
  recordOnly: boolean
  medications: MedicationFormValues[]
}

const emptyMedication: MedicationFormValues = {
  name: '',
  kind: 'scheduled',
  indication: '',
  frequencyHours: '',
  durationDays: '',
  startTime: '',
}


/** Editing a saved consultation (specs/051) instead of creating one. */
export interface ConsultationEdit {
  consultationId: string
  /** The consultation as it is saved, as the form's values. */
  values: ConsultationFormValues
  /** What the edit sends back as `expectedVersion`. */
  version: string
  /** Each saved medication, by id: ended, with marks. */
  flags: Record<string, MedicationFlags>
  /** The symptoms it has, retired ones included, so each can be taken off. */
  symptoms: Symptom[]
}

interface ConsultationFormProps {
  /** The child's id, or a person's own subject (specs/058: `{ kind: 'person', accountId }`). */
  childId: SubjectRef
  /** 'phone' = mock 04 (dark header with the OCR panel); 'desktop' = mock 14. */
  variant: 'phone' | 'desktop'
  /** "Para Mateo Morales · 5 años 6 meses" under the desktop title, when the child is known. */
  childLabel?: string
  /** Where "← Cancelar" goes (the child's detail). */
  cancelTo: string
  /** `appointmentFailed`: the consultation was saved but its next appointment was not (specs/033, part 2). */
  onSuccess: (consultationId: string, appointmentFailed?: boolean) => void
  /** Called when "← Cancelar" is followed: return false to stay (e.g. the parent refused to discard). */
  onLeaveClick?: (event: { preventDefault: () => void; currentTarget?: EventTarget | null }) => void
  /** Tells the parent whether the form holds anything the user would lose. */
  onDirtyChange?: (dirty: boolean) => void
  /** False on the free plan (specs/030): "guardar solo como registro" is shown but can't be marked. Default: true. */
  recordOnlyAvailable?: boolean
  /** False on the free plan (specs/033, part 2): the «Próxima cita» fields are shown disabled with a link to the plan. Default: true. */
  appointmentAvailable?: boolean
  /** Specs/051: edit this saved consultation. No «Próxima cita» (it is edited on its own page), the photo is optional. */
  edit?: ConsultationEdit
  /** Specs/051: the edit was refused because the saved consultation changed (another edit, or a mark on a medication taken out). */
  onConflict?: (kind: 'edit_conflict' | 'medication_has_marks') => void
}

const MEDICATION_STAGGER_MS = 180

/** The medication row a form path belongs to, or -1 for a field outside the medications. */
function rowOf(path: string): number {
  const match = /^medications\.(\d+)\./.exec(path)
  return match ? Number(match[1]) : -1
}

// Mocks 04/14: every field of the "Leído de tu receta" group carries the bright
// border ("proposed by the OCR, confirm it"); the notes box is a plain field.
const ocrField = fieldProposed
const plainField = fieldMultiline
const label = labelClass
const errorText = errorClass

/**
 * The "Nueva consulta" screen (FR-003, FR-004), built from mockups 04 (phone)
 * and 14 (desktop): "← Cancelar", the dark "Leyendo receta" panel, the
 * "Leído de tu receta · revisa y confirma" group (doctor, date), the symptoms
 * and "Notas previas a la consulta" (specs/012), the medication cards, "+ Otro medicamento" and "Guardar consulta".
 *
 * The mocks assume the photo was already taken; the form still needs a way to
 * choose it, so the OCR panel shows a "Seleccionar archivo" button until a
 * photo is chosen and then turns into the reading progress. OCR runs in the
 * browser and only ever *suggests*: hints fill empty fields (marked with the
 * bright border) and stay fully editable (Principio I).
 */
export function ConsultationForm({
  childId,
  variant,
  childLabel,
  cancelTo,
  onSuccess,
  onLeaveClick,
  onDirtyChange,
  recordOnlyAvailable = true,
  appointmentAvailable = true,
  edit,
  onConflict,
}: ConsultationFormProps) {
  const navigate = useNavigate()
  // The free plan's pop-up (specs/030) when the server refuses to save: the form and what was typed stay as they are.
  const [planLimit, setPlanLimit] = useState<'active_treatment' | 'record_only' | 'own_consultations' | null>(null)
  const closePlanLimit = useCallback(() => setPlanLimit(null), [])
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  // Set when the server says the account keeps as many prescription photos as it can (specs/043): from then on the
  // photo is optional and saving sends none.
  const [photoLimit, setPhotoLimit] = useState(false)
  // Set when the parent tries to save without a photo; it shows with the other missing-field errors.
  const [photoMissing, setPhotoMissing] = useState(false)
  const { suggestion, isRunning, progress, runOcr } = useOcrSuggestion()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [ocrProgress, setOcrProgress] = useState<{ current: number; total: number } | null>(null)
  const [suggested, setSuggested] = useState<ReadonlySet<string>>(new Set())
  // Medication rows the parent edited after a reading wrote into them: a later reading leaves them alone.
  const protectedRows = useRef<Set<number>>(new Set())
  // Indexes of the rows the current reading appended: a new photo removes exactly these, never one the parent added later.
  const appendedRows = useRef<number[]>([])
  const desktop = variant === 'desktop'
  // Specs/051: an edit that moves doses waits for the parent to confirm it (FR-012); the save button gets the focus back.
  const [pendingSave, setPendingSave] = useState<{ values: ConsultationFormValues; photo: File | null } | null>(null)
  const saveRef = useRef<HTMLButtonElement>(null)

  const {
    register,
    control,
    handleSubmit,
    setValue,
    getValues,
    formState: { errors, isDirty, submitCount },
  } = useForm<ConsultationFormValues>({
    defaultValues: edit?.values ?? {
      doctorName: '',
      doctorId: null,
      consultDate: '',
      notes: '',
      symptomCodes: [],
      recordOnly: false,
      medications: [emptyMedication],
    },
  })
  const { fields, append, remove } = useFieldArray({ control, name: 'medications' })
  // The optional «Próxima cita» (specs/033, part 2): its own state, saved right after the consultation.
  const [appt, setAppt] = useState(emptyAppointmentValues)
  const [apptErrors, setApptErrors] = useState<AppointmentErrors>({})
  const apptTouched = hasAppointment(appt) || appt.note !== '' || JSON.stringify(appt.notices) !== JSON.stringify(emptyAppointmentValues().notices)
  const recordOnly = useWatch({ control, name: 'recordOnly' })
  // The «Doctor» field is controlled (specs/099): what is written, and the directory doctor chosen for it. The name is still
  // required and the OCR still fills it as text when it is empty.
  const doctorRegistration = register('doctorName', { required: true })
  const doctorName = useWatch({ control, name: 'doctorName' })
  const doctorId = useWatch({ control, name: 'doctorId' })
  function chooseDoctor(name: string, id: string | null) {
    setValue('doctorName', name, { shouldDirty: true, shouldValidate: submitCount > 0 })
    setValue('doctorId', id, { shouldDirty: true })
  }
  const watchedMedications = useWatch({ control, name: 'medications' })
  // Specs/095: changing the kind empties what the other kind uses, so nothing stale is sent or kept.
  function changeKind(index: number, kind: 'scheduled' | 'as_needed') {
    setValue(`medications.${index}.kind`, kind, { shouldDirty: true })
    if (kind === 'as_needed') {
      setValue(`medications.${index}.frequencyHours`, '')
      setValue(`medications.${index}.durationDays`, '')
      setValue(`medications.${index}.startTime`, '')
    } else {
      setValue(`medications.${index}.indication`, '')
    }
  }

  // A typed field or a chosen photo (which OCR may have autofilled from) is worth a confirmation.
  const dirty = isDirty || photoFile !== null || apptTouched
  useEffect(() => {
    onDirtyChange?.(dirty)
  }, [dirty, onDirtyChange])

  const { getToken } = useAuth()
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: async ({ values, photo }: { values: ConsultationFormValues; photo: File | null }) => {
      // The OCR already read the original; what is saved is the scaled-down copy (specs/043).
      const photoBase64 = photo ? await blobToBase64(await shrinkPhoto(photo)) : undefined
      if (edit) {
        // Specs/051: the whole consultation; without a new photo the saved one stays.
        const consultation = await updateConsultation(edit.consultationId, toUpdatePayload(values, edit.version, photoBase64), await getToken())
        return { consultation, appointmentFailed: false }
      }
      const payload: CreateConsultationPayload = {
        doctorName: values.doctorName,
        doctorId: values.doctorId,
        consultDate: values.consultDate,
        photoBase64,
        notes: values.notes,
        symptomCodes: values.symptomCodes,
        recordOnly: values.recordOnly,
        medications: values.medications.map(toMedicationPayload(values.recordOnly)),
        // Start times are read in the parent's own time zone (their offset on the consult date).
        utcOffsetMinutes: -new Date(`${values.consultDate}T00:00:00`).getTimezoneOffset(),
      }
      const consultation = await createConsultation(childId, payload, await getToken())
      // The appointment is its own call: if it fails the consultation stays saved and the parent is told to add it from there.
      let appointmentFailed = false
      if (appointmentAvailable && hasAppointment(appt)) {
        try {
          await createAppointment(consultation.id, toAppointmentInput(appt), await getToken())
        } catch {
          appointmentFailed = true
        }
      }
      return { consultation, appointmentFailed }
    },
    onSuccess: ({ consultation, appointmentFailed }) => onSuccess(consultation.id, appointmentFailed),
    onError: async (error) => {
      if (error instanceof ConsultationApiError && (error.kind === 'edit_conflict' || error.kind === 'medication_has_marks')) {
        onConflict?.(error.kind)
        return
      }
      if (error instanceof ConsultationApiError && error.kind === 'photo_limit_exceeded') setPhotoLimit(true)
      if (error instanceof ConsultationApiError && error.kind === 'plan_limit_active_treatment') setPlanLimit('active_treatment')
      if (error instanceof ConsultationApiError && error.kind === 'plan_limit_record_only') setPlanLimit('record_only')
      if (error instanceof ConsultationApiError && error.kind === 'plan_limit_own_consultations') setPlanLimit('own_consultations')
      if (!(error instanceof ConsultationApiError) || error.kind !== 'symptom_not_available') return
      // A chosen symptom was retired meanwhile: reload the catalog and drop what it no longer offers,
      // keeping everything else the parent entered.
      try {
        const fresh = await queryClient.fetchQuery({ queryKey: SYMPTOMS_QUERY_KEY, queryFn: fetchSymptoms, staleTime: 0 })
        const offered = new Set(fresh.map((symptom) => symptom.code))
        setValue('symptomCodes', getValues('symptomCodes').filter((code) => offered.has(code)))
      } catch {
        // The picker shows its own notice when the catalog can't load.
      }
    },
  })

  async function handlePhotoChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null
    setPhotoFile(file)
    if (file) {
      await runOcr(file)
    }
  }

  useEffect(() => {
    if (!suggestion) return
    let cancelled = false
    // The rows THIS run appended are kept in `appendedRows` (kept in step by `removeMedication`), so if it gets superseded
    // (e.g. the parent selects a second photo before the stagger finishes) the cleanup below removes exactly those.
    appendedRows.current = []
    // What this run wrote into fields (path -> value): when the next photo replaces this suggestion, whatever the
    // parent did not touch since is cleared so the new reading can fill it. An edited field is never cleared.
    const written = new Map<Path<ConsultationFormValues>, string>()

    // Fills a field only if the parent left it empty, and marks it as an
    // OCR suggestion (bright border) so it's visibly "to review" (Principio I).
    function fill(path: Path<ConsultationFormValues>, value: string | undefined) {
      if (!value || getValues(path)) return
      setValue(path, value as never)
      written.set(path, value)
      setSuggested((prev) => new Set(prev).add(path))
    }

    // specs/095: «en caso de» is proposed like any other suggestion — only on a row the parent has not used for a schedule, written
    // into `written` so a new photo takes it back, and the parent can switch it to «Con horario» afterwards.
    function proposeAsNeeded(index: number, indication: string | undefined) {
      const row = getValues(`medications.${index}`)
      // A medication already saved on the server never changes kind (the server answers `kind_change`).
      if (row.medicationId !== undefined) return
      if (row.kind !== 'scheduled' || row.frequencyHours || row.durationDays || row.startTime) return
      setValue(`medications.${index}.kind`, 'as_needed')
      written.set(`medications.${index}.kind`, 'as_needed')
      fill(`medications.${index}.indication`, indication)
    }

    async function applyHints() {
      const hints = extractPrescriptionHints(suggestion as string)
      fill('doctorName', hints.doctorName)
      fill('consultDate', hints.consultDate)

      const meds = extractMedications(suggestion as string)
      if (meds.length === 0) return
      const existingCount = getValues('medications').length
      // The reading only uses rows the parent has not touched: empty ones (no name), which includes what an earlier reading
      // wrote and the cleanup already emptied. A row with a name the OCR did not write — typed by hand, or kept after being
      // edited — is theirs and the new reading skips it whole; what does not fit is appended below.
      const open = Array.from({ length: existingCount }, (_, i) => i).filter(
        (i) => !protectedRows.current.has(i) && !getValues(`medications.${i}.name`),
      )
      setOcrProgress({ current: 0, total: meds.length })

      for (let medIndex = 0; medIndex < meds.length; medIndex++) {
        if (cancelled) return
        // Adds each medication with a short pause so a long prescription
        // reveals itself progressively instead of dumping every fieldset
        // at once (UI/UX guidance: visible incremental progress).
        let index = open[medIndex]
        if (index === undefined) {
          index = existingCount + (medIndex - open.length)
          append(emptyMedication)
          appendedRows.current.push(getValues('medications').length - 1)
          await new Promise((resolve) => setTimeout(resolve, MEDICATION_STAGGER_MS))
          if (cancelled) return
        }
        const med = meds[medIndex]
        fill(`medications.${index}.name`, med.name)
        if (med.asNeeded) proposeAsNeeded(index, med.indication)
        fill(`medications.${index}.frequencyHours`, med.frequencyHours ? `c/${med.frequencyHours} h` : undefined)
        fill(`medications.${index}.durationDays`, med.durationDays ? `${med.durationDays} días` : undefined)
        setOcrProgress({ current: medIndex + 1, total: meds.length })
      }
      if (!cancelled) setOcrProgress(null)
    }

    applyHints()
    return () => {
      cancelled = true
      setSuggested(new Set())
      // A row where the parent changed anything this run wrote is theirs: kept whole (name, kind, indication...).
      const edited = new Set<number>()
      for (const [path, value] of written) {
        if (getValues(path) !== value && rowOf(path) >= 0) edited.add(rowOf(path))
      }
      for (const [path, value] of written) {
        if (edited.has(rowOf(path)) || getValues(path) !== value) continue
        // A doctor chosen from the directory is the parent's, even when its name is the very text the reading wrote.
        if (path === 'doctorName' && getValues('doctorId')) continue
        setValue(path, (path.endsWith('.kind') ? 'scheduled' : '') as never)
      }
      const removed = appendedRows.current.filter((i) => !edited.has(i))
      appendedRows.current = []
      if (removed.length > 0) remove(removed)
      const shift = (k: number) => k - removed.filter((r) => r < k).length
      protectedRows.current = new Set([...protectedRows.current, ...edited].map(shift))
    }
  }, [suggestion, getValues, setValue, append, remove])

  // `suggested` is keyed by index-based paths, so removing a medication row
  // must drop that row's entries and shift the ones after it down by one —
  // otherwise the "OCR suggestion" border would stick to whichever row now
  // occupies the old index (including one the parent typed themselves).
  function removeMedication(index: number) {
    remove(index)
    appendedRows.current = appendedRows.current.filter((k) => k !== index).map((k) => (k > index ? k - 1 : k))
    protectedRows.current = new Set([...protectedRows.current].filter((k) => k !== index).map((k) => (k > index ? k - 1 : k)))
    setSuggested((prev) => {
      const next = new Set<string>()
      for (const path of prev) {
        const match = /^medications\.(\d+)\.(.+)$/.exec(path)
        if (!match) {
          next.add(path)
          continue
        }
        const n = Number(match[1])
        if (n === index) continue
        next.add(n > index ? `medications.${n - 1}.${match[2]}` : path)
      }
      return next
    })
  }

  const onSubmit = handleSubmit(
    (values) => {
      const apptFound = !edit && appointmentAvailable && hasAppointment(appt) ? validateAppointment(appt, values.consultDate) : {}
      setApptErrors(apptFound)
      // Editing keeps the saved photo when no other is chosen (specs/051).
      if (!edit && !photoFile && !photoLimit) {
        setPhotoMissing(true)
        return
      }
      if (Object.keys(apptFound).length > 0) return
      const save = { values, photo: photoLimit ? null : photoFile }
      if (edit && hasScheduleChange(edit.values, values, edit.flags)) {
        setPendingSave(save)
        return
      }
      mutation.mutate(save)
    },
    () => setPhotoMissing(!edit && !photoFile && !photoLimit),
  )

  // ---- "Leyendo receta" panel: chooser -> progress -> "Listo".
  const reading = isRunning || ocrProgress !== null
  const percent = isRunning
    ? Math.round(progress * 100)
    : ocrProgress
      ? Math.round((ocrProgress.current / ocrProgress.total) * 100)
      : 100
  // Mock 04 (phone): fields of the OCR group are semibold; the web mock 14 keeps medium.
  const ocrFieldClass = `${ocrField} ${desktop ? 'font-medium' : 'font-semibold'}`
  // Once a photo is chosen the panel is exactly the mock's (title + percent, bar, note) and
  // "Cambiar foto" moves to the top row, next to "← Cancelar" (phone) or the header's right end (web).
  const showChooser = !photoFile
  const gapTop = desktop ? 'mt-4' : 'mt-3.5'
  // specs/056: no dark band any more — on the phone too the panel is a card of its own on the page.
  const panelBox = desktop ? 'rounded-3xl bg-band p-6 lg:p-7' : 'rounded-3xl bg-band p-5'
  const track = 'bg-ink-soft'
  const ocrPanel = (
    <div className={`min-w-0 ${panelBox}`}>
      {/* Not a real <label htmlFor>: the file input is `hidden` (display:none),
          which removes it from the accessibility tree. The button carries its
          own accessible name and is described by this text instead. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p id="photo-label" className="text-[13px] font-extrabold tracking-[0.08em] text-bright-soft uppercase">
          {photoFile ? 'Leyendo receta' : 'Foto de la receta'}
        </p>
        {photoFile && (
          <p className="text-[13px] font-bold text-white" aria-live="polite">
            {reading ? `${percent} %` : 'Listo'}
          </p>
        )}
      </div>
      {photoFile && (
        <div
          role="progressbar"
          aria-label="Progreso de lectura de la receta"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className={`${gapTop} h-2 overflow-hidden rounded-full ${track}`}
        >
          <div className="h-full bg-bright transition-[width] duration-300" style={{ width: `${percent}%` }} />
        </div>
      )}
      <input
        id="photo"
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        aria-labelledby="photo-label"
        onChange={handlePhotoChange}
      />
      {ocrProgress && (
        <p className={`${gapTop} text-[13px] font-semibold text-bright-soft`} aria-live="polite">
          Agregando medicamentos de la receta… {ocrProgress.current} de {ocrProgress.total}
        </p>
      )}
      <p className={`${gapTop} text-[13px] leading-relaxed text-hint-border`}>
        {edit && !photoFile
          ? EDIT_TEXT.photoKept
          : desktop
            ? 'El texto se lee en tu equipo; la foto se guarda solo en tu cuenta.'
            : 'El texto se lee en tu teléfono; la foto se guarda solo en tu cuenta.'}
      </p>
      {showChooser && (
        <div className={gapTop}>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-describedby="photo-label"
            className="min-h-11 cursor-pointer rounded-2xl border-2 border-bright px-5 py-2.5 text-base font-extrabold text-bright transition-colors duration-200 hover:bg-bright-soft/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-bright focus-visible:ring-offset-2 focus-visible:ring-offset-ink"
          >
            {edit ? EDIT_TEXT.changePhoto : 'Seleccionar archivo'}
          </button>
        </div>
      )}
      {photoMissing && !photoFile && !photoLimit && (
        <p className="mt-3 text-[13px] font-semibold text-error-on-band">La foto de la receta es obligatoria</p>
      )}
    </div>
  )

  const changePhoto = (
    <button type="button" onClick={() => fileInputRef.current?.click()} className={pageHeaderButton('edit', desktop ? 'desktop' : 'phone')}>
      Cambiar foto
    </button>
  )

  // specs/056 (design H4): the common header of a form — «← Cancelar» (asking first when something was typed), the title,
  // «Para Mateo» and «Cambiar foto» once a photo is chosen. Saving is never in the header.
  const header = (
    <PageHeader
      variant={desktop ? 'desktop' : 'phone'}
      back={{
        label: '← Cancelar',
        to: cancelTo,
        onClick: (event) => onLeaveClick?.(event),
      }}
      title={edit ? EDIT_TEXT.title : 'Nueva consulta'}
      subtitle={childLabel ? `Para ${childLabel}` : undefined}
      actions={photoFile ? changePhoto : undefined}
    />
  )

  const missing = submitCount > 0 && (Object.keys(errors).length > 0 || (photoMissing && !photoFile && !photoLimit))
  // A conflict of an edit is the page's to say (it reloads the saved consultation).
  const conflict = mutation.error instanceof ConsultationApiError && (mutation.error.kind === 'edit_conflict' || mutation.error.kind === 'medication_has_marks')
  // The photo storage not answering is said apart, in a neutral notice (specs/084); nothing typed or chosen is lost.
  const photoStorageDown = mutation.error instanceof ConsultationApiError && mutation.error.kind === 'photo_storage_unavailable'
  const statusText = mutation.isError && !conflict && !photoStorageDown && !(mutation.error instanceof ConsultationApiError && mutation.error.kind === 'photo_limit_exceeded')
    ? mutation.error instanceof ConsultationApiError && mutation.error.kind === 'symptom_not_available'
      ? 'Uno de los síntomas que elegiste ya no está disponible. Revisa la lista e intenta de nuevo.'
      : edit
      ? mutation.error instanceof ConsultationApiError && mutation.error.details?.some((d) => d.field === 'consultDate' && d.message === 'given_before_date')
        ? EDIT_TEXT.givenBeforeDate
        : EDIT_TEXT.error
      : mutation.error instanceof ConsultationApiError
      ? mutation.error.message
      : 'Ocurrió un error al guardar la consulta. Intenta de nuevo.'
    : missing
      ? missingFieldsText(errors, photoMissing && !photoFile && !photoLimit, fields.length, recordOnly)
      : ''

  // specs/012: what the parent observed, in its own section after the prescription group in both designs —
  // the prescription never carries symptoms and the OCR never fills them (FR-017). The web mock 14 had the
  // free-text box inside the OCR group (deviation noted in specs/007).
  const symptomsSection = (
    <div
      className={`flex min-w-0 flex-col rounded-3xl border-[1.5px] border-field-border bg-surface ${
        desktop ? 'gap-5 p-6' : 'gap-4 p-5'
      }`}
    >
      <Controller
        control={control}
        name="symptomCodes"
        render={({ field }) => <SymptomPicker value={field.value} onChange={field.onChange} variant={variant} kept={edit?.symptoms} />}
      />
      <div className="flex min-w-0 flex-col gap-2">
        <label htmlFor="notes" className={label}>
          Notas previas a la consulta
        </label>
        <textarea
          id="notes"
          rows={3}
          placeholder="Qué comió antes, cómo se sentía, cómo fue cambiando desde que empezó…"
          className={plainField}
          {...register('notes')}
        />
      </div>
    </div>
  )

  // specs/024: an old consultation kept only as a record. Decided here, once: consultations are immutable.
  // specs/030: part of the paid plan; on the free plan it is shown (so the parent knows it exists) but can't be marked.
  // specs/051: the kind of a saved consultation never changes — shown fixed when editing.
  const recordOnlyEditable = recordOnlyAvailable && !edit
  const recordOnlyField = (
    <label
      htmlFor="recordOnly"
      className={`flex min-h-11 min-w-0 items-start gap-3 rounded-2xl border-[1.5px] border-field-border bg-surface ${
        recordOnlyEditable ? 'cursor-pointer' : 'cursor-not-allowed bg-disabled'
      } ${desktop ? 'p-5' : 'p-4'}`}
    >
      <input
        id="recordOnly"
        type="checkbox"
        disabled={!recordOnlyEditable}
        aria-labelledby="recordOnly-title"
        aria-describedby="recordOnly-help"
        className={`mt-0.5 h-6 w-6 shrink-0 accent-action ${recordOnlyEditable ? 'cursor-pointer' : 'cursor-not-allowed'}`}
        {...register('recordOnly')}
      />
      <span className="flex min-w-0 flex-col gap-1">
        <span id="recordOnly-title" className="text-[15px] font-extrabold text-ink">
          Consulta anterior: guardar solo como registro
        </span>
        <span id="recordOnly-help" className="text-[13px] font-semibold text-muted">
          {edit
            ? EDIT_TEXT.recordOnlyFixed
            : recordOnlyAvailable
            ? 'No se crearán horarios de tomas ni avisos. Esto no se puede cambiar después.'
            : 'Disponible en el plan completo. Con el plan gratuito registras la consulta actual, con sus horarios y avisos.'}
        </span>
      </span>
    </label>
  )

  const ocrGroup = (
    <fieldset
      className={`flex min-w-0 flex-col rounded-3xl border-[1.5px] border-hint-border bg-hint ${
        desktop ? 'gap-4 p-6' : 'gap-3.5 p-5'
      }`}
    >
      <legend className="text-xs font-extrabold tracking-[0.1em] text-action uppercase">
        Leído de tu receta · revisa y confirma
      </legend>
      <div className={desktop ? 'grid gap-4 sm:grid-cols-2' : 'flex flex-col gap-3.5'}>
        <div className="flex min-w-0 flex-col gap-2">
          <label htmlFor="doctorName" className={label}>
            Doctor
          </label>
          <DoctorField
            id="doctorName"
            name={doctorName}
            doctorId={doctorId}
            onChange={chooseDoctor}
            inputClassName={ocrFieldClass}
            invalid={!!errors.doctorName}
            where="esta consulta"
            inputRef={doctorRegistration.ref}
          />
          {errors.doctorName && <p className={errorText}>El nombre del doctor es obligatorio</p>}
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <label htmlFor="consultDate" className={label}>
            Fecha
          </label>
          <input
            id="consultDate"
            type="date"
            size={1}
            className={ocrFieldClass}
            {...register('consultDate', { required: true })}
          />
          {errors.consultDate && <p className={errorText}>La fecha es obligatoria</p>}
        </div>
      </div>
    </fieldset>
  )

  const hasMarks = (medicationId?: string) => edit !== undefined && medicationId !== undefined && edit.flags[medicationId]?.hasMarks === true
  const medications = (
    <div className={`flex min-w-0 flex-col ${desktop ? 'gap-4' : 'gap-3.5'}`}>
      {fields.map((field, index) => (
        <MedicationFieldset
          key={field.id}
          index={index}
          register={register}
          errors={errors}
          onRemove={() => removeMedication(index)}
          // Specs/051: a saved medication with a marked dose stays (what was registered is never deleted).
          canRemove={fields.length > 1 && !hasMarks(field.medicationId)}
          hasMarks={hasMarks(field.medicationId)}
          removeDisabled={ocrProgress !== null}
          suggested={suggested}
          variant={variant}
          recordOnly={recordOnly}
          kind={watchedMedications?.[index]?.kind ?? 'scheduled'}
          onKindChange={(kind) => changeKind(index, kind)}
          kindLocked={edit !== undefined && field.medicationId !== undefined}
          indicationValue={watchedMedications?.[index]?.indication ?? ''}
          ended={edit !== undefined && field.medicationId !== undefined && edit.flags[field.medicationId]?.ended === true}
        />
      ))}
    </div>
  )

  const appointmentSection = (
    <div className={`flex min-w-0 flex-col rounded-3xl border-[1.5px] border-field-border bg-surface ${desktop ? 'p-6' : 'p-5'}`}>
      <AppointmentFields
        value={appt}
        onChange={setAppt}
        errors={apptErrors}
        optional
        help="Si el pediatra dio fecha, se anota aquí. Si no, la consulta se guarda sin ella."
        disabled={!appointmentAvailable}
      />
    </div>
  )

  const addButton = (
    <button
      type="button"
      onClick={() => append(emptyMedication)}
      disabled={ocrProgress !== null}
      className={
        desktop
          ? 'min-h-11 cursor-pointer rounded-2xl border-2 border-action px-6 py-3 text-[15px] font-extrabold text-action transition-colors hover:bg-hint disabled:cursor-not-allowed disabled:opacity-50'
          : 'min-h-11 cursor-pointer rounded-3xl border-2 border-dashed border-bright-soft py-4 text-[15px] font-extrabold text-action transition-colors hover:bg-hint disabled:cursor-not-allowed disabled:opacity-50'
      }
    >
      + Otro medicamento
    </button>
  )
  const saveButton = (
    <button
      ref={saveRef}
      type="submit"
      disabled={mutation.isPending}
      className={`min-h-[52px] cursor-pointer rounded-2xl bg-confirmed text-[17px] font-extrabold text-white transition-colors hover:bg-confirmed-hover disabled:cursor-not-allowed disabled:opacity-50 ${
        desktop ? 'px-8' : ''
      }`}
    >
      {mutation.isPending ? 'Guardando…' : edit ? EDIT_TEXT.save : 'Guardar consulta'}
    </button>
  )
  const photoLimitNotice = (
    <>
      {photoLimit && (
        <Notice tone="info">
          Tu cuenta ya guarda 100 recetas con foto, el máximo. Puedes guardar esta consulta sin foto; todo lo ya guardado se queda como está.
        </Notice>
      )}
      {photoStorageDown && <Notice tone="info">{PHOTO_STORAGE_TEXT.save}</Notice>}
    </>
  )
  const status = (
    <p
      role="status"
      className={`text-[13px] font-semibold ${statusText ? 'text-error' : 'text-action'} ${
        desktop ? '' : 'pb-2 text-center'
      }`}
    >
      {statusText}
    </p>
  )

  const planLimitModal = planLimit && (
    <FreemiumLimitModal reason={planLimit} onStayFree={closePlanLimit} onViewPlans={() => navigate('/planes')} />
  )
  const scheduleDialog = pendingSave && (
    <ConfirmDialog
      title={EDIT_TEXT.scheduleConfirm.title}
      rows={[...EDIT_TEXT.scheduleConfirm.rows]}
      confirmLabel={EDIT_TEXT.scheduleConfirm.confirm}
      cancelLabel={EDIT_TEXT.scheduleConfirm.cancel}
      busyLabel={EDIT_TEXT.scheduleConfirm.busy}
      tone="ink"
      busy={mutation.isPending}
      error={null}
      onConfirm={() => mutation.mutate(pendingSave, { onSettled: () => setPendingSave(null) })}
      onCancel={() => setPendingSave(null)}
      opener={saveRef}
    />
  )

  if (desktop) {
    return (
      <div className="mx-auto flex max-w-4xl flex-col gap-7">
        {planLimitModal}
        {scheduleDialog}
        {header}
        {ocrPanel}
        <form onSubmit={onSubmit} noValidate className="flex min-w-0 flex-col gap-5">
          {ocrGroup}
          {recordOnlyField}
          {symptomsSection}
          {medications}
          <div className="flex flex-wrap items-center gap-4">{addButton}</div>
          {!edit && appointmentSection}
          {photoLimitNotice}
          <StickyActionBar variant="desktop">{saveButton}</StickyActionBar>
          {status}
        </form>
      </div>
    )
  }

  return (
    <>
      {planLimitModal}
      {scheduleDialog}
      {header}
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5 px-5 pt-1 leading-[normal]">
        {ocrPanel}
        {ocrGroup}
        {recordOnlyField}
        {symptomsSection}
        {medications}
        {addButton}
        {!edit && appointmentSection}
        {photoLimitNotice}
        {status}
        <StickyActionBar variant="phone">{saveButton}</StickyActionBar>
      </form>
    </>
  )
}
