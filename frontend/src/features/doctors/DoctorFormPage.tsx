import { useState, type ReactNode } from 'react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useCurrentAccount } from '../auth/useCurrentAccount'
import { useSidebarSession } from '../home/useSidebarSession'
import { RoutinePageFrame } from '../supplements/RoutineFormPage'
import { mapsSearchUrl } from '../appointments/appointmentText'
import { useUnsavedWork } from '../../shared/appVersion/unsavedWork'
import { StickyActionBar } from '../../shared/ui/StickyActionBar'
import { pageHeaderButton } from '../../shared/ui/pageHeaderButton'
import { useDiscardGuard } from '../../shared/ui/useDiscardGuard'
import { needsConnection } from '../../shared/offline/queryView'
import { SCREEN_NEEDS_CONNECTION } from '../../shared/offline/offlineText'
import { EMPTY_VALUES, MAX_PHONES, isDirty, mapsQuery, toInput, valuesOf, validate, type DoctorErrors, type DoctorField, type DoctorValues } from './doctorForm'
import { DOCTORS, linkConsultations, linkLimit, phoneFieldLabel, searchInMaps } from './doctorsText'
import { BackToListNotice, DoctorIcon, Plain } from './DoctorParts'
import { card, errorStyle, fieldDoctor, fieldInvalid } from './doctorStyles'
import { doctorsAccess } from './doctorsAccess'
import { isDoctorGone, useDoctor, useSaveDoctor } from './hooks'
import { saveFailure } from './saveFailure'
import type { Doctor, DoctorFormState } from './types'

const BACK_TO = '/doctores'
const labelText = 'text-[13px] font-bold text-ink'
const optionalText = 'font-semibold text-muted'

/** A label, its control and the error under it, tied with `aria-describedby`. `optional` is absent for a field with no mark at all. */
function Field({ id, label, optional, error, children }: { id: string; label: string; optional?: boolean; error?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className={labelText}>
        {label} {optional !== undefined && <span className={optionalText}>{optional ? DOCTORS.optional : DOCTORS.required}</span>}
      </label>
      {children}
      {error && (
        <span id={`${id}-error`} role="alert" className={errorStyle}>
          {error}
        </span>
      )}
    </div>
  )
}

const control = (error: string | undefined) => `${fieldDoctor} ${error ? fieldInvalid : ''}`
const describedBy = (id: string, error: string | undefined) => ({ 'aria-invalid': error ? true : undefined, 'aria-describedby': error ? `${id}-error` : undefined })

type TextField = 'name' | 'specialty' | 'place' | 'address' | 'mapsUrl'
type Leave = { preventDefault: () => void; defaultPrevented?: boolean; currentTarget?: EventTarget | null }

/** What is typed and its errors: the values, the setters that clear the error of the field they touch, and whether something changed. */
function useFields(initial: DoctorValues) {
  const [values, setValues] = useState<DoctorValues>(initial)
  const [errors, setErrors] = useState<DoctorErrors>({})
  const clear = (...fields: DoctorField[]) => setErrors((e) => ({ ...e, ...Object.fromEntries(fields.map((f) => [f, undefined])) }))
  const setText = (field: TextField | 'note', text: string) => {
    setValues((v) => ({ ...v, [field]: text }))
    clear(field)
  }
  const setPhone = (index: number, patch: Partial<DoctorValues['phones'][number]>) => {
    setValues((v) => ({ ...v, phones: v.phones.map((p, i) => (i === index ? { ...p, ...patch } : p)) }))
    clear(`phone${index}` as DoctorField, `phone${index}Label` as DoctorField)
  }
  const addPhone = () => setValues((v) => ({ ...v, phones: [...v.phones, { number: '', label: '' }] }))
  return { values, errors, setErrors, setText, setPhone, addPhone, dirty: isDirty(values, initial) }
}

/** What goes to the server: the doctor, plus the consultations to link when the box of mock F is checked. */
const bodyOf = (values: DoctorValues, ids: string[] | undefined) => (ids ? { ...toInput(values), linkConsultationIds: ids } : toInput(values))

/** What the form starts with: the saved doctor, or empty — or, from a name written in consultations (mock F), only that name. */
const startValues = (doctor: Doctor | undefined, fromNames: DoctorFormState['fromNames']): DoctorValues =>
  doctor ? valuesOf(doctor) : { ...EMPTY_VALUES, name: fromNames?.name ?? '' }

/** Saving: checks at the door, sends, and says what failed in the form's own words. Never loses what was typed. */
function useSubmit(doctor: Doctor | undefined, fields: ReturnType<typeof useFields>, ids: string[] | undefined) {
  const navigate = useNavigate()
  const accountQuery = useCurrentAccount()
  const save = useSaveDoctor(doctorsAccess(accountQuery.data).ownerId ?? '', doctor?.id)
  const [notice, setNotice] = useState<string | null>(null)
  const submit = () => {
    const found = validate(fields.values)
    fields.setErrors(found)
    setNotice(null)
    if (Object.keys(found).length > 0) return
    save.mutate(bodyOf(fields.values, ids), {
      onSuccess: (saved) => navigate(`/doctores/${saved.id}`, { replace: true }),
      onError: (e) => {
        const failure = saveFailure(e, !!doctor)
        if (failure.errors) fields.setErrors(failure.errors)
        setNotice(failure.notice ?? null)
      },
    })
  }
  return { submit, notice, saving: save.isPending, saved: save.isSuccess }
}

/** The form's state and what saving does. Leaving with something typed asks first. */
function useDoctorForm(doctor: Doctor | undefined, fromNames: DoctorFormState['fromNames']) {
  const navigate = useNavigate()
  const backTo = doctor ? `${BACK_TO}/${doctor.id}` : BACK_TO
  const [initial] = useState<DoctorValues>(() => startValues(doctor, fromNames))
  const fields = useFields(initial)
  const [link, setLink] = useState(false)
  const { submit, notice, saving, saved } = useSubmit(doctor, fields, link ? fromNames?.consultationIds : undefined)
  const unsaved = () => fields.dirty && !saved
  useUnsavedWork(unsaved())
  const guard = useDiscardGuard({ isDirty: unsaved, title: DOCTORS.leaveTitle, body: DOCTORS.leaveBody })

  // The header link goes to the list (the mock's «← Doctores»); «Cancelar» goes back to the doctor being edited.
  const leave = (e: Leave) => guard.guardLink(e, BACK_TO)
  const cancel = (e: Leave) => {
    guard.guardLink(e, backTo)
    if (!e.defaultPrevented) navigate(backTo)
  }
  const { values, errors, setText, setPhone, addPhone } = fields
  return { values, errors, notice, saving, guard, link, setLink, leave, cancel, setText, setPhone, addPhone, submit }
}

type Form = ReturnType<typeof useDoctorForm>

function TextInput({ form, id, field, label, optional, placeholder = '' }: { form: Form; id: string; field: TextField; label: string; optional: boolean; placeholder?: string }) {
  const error = form.errors[field]
  return (
    <Field id={id} label={label} optional={optional} error={error}>
      <input
        id={id}
        type={field === 'mapsUrl' ? 'url' : 'text'}
        autoComplete="off"
        value={form.values[field]}
        placeholder={placeholder}
        onChange={(e) => form.setText(field, e.target.value)}
        className={control(error)}
        {...describedBy(id, error)}
      />
    </Field>
  )
}

function PhoneRow({ form, index, desktop }: { form: Form; index: number; desktop: boolean }) {
  const numberId = `doctor-phone-${index}`
  const labelId = `doctor-phone-label-${index}`
  const numberError = form.errors[`phone${index}` as DoctorField]
  const labelError = form.errors[`phone${index}Label` as DoctorField]
  const phone = form.values.phones[index]
  return (
    <div className={`grid items-start gap-2.5 ${desktop ? 'grid-cols-[1.3fr_1fr]' : 'grid-cols-[1.25fr_1fr]'}`}>
      <Field id={numberId} label={phoneFieldLabel(index)} error={numberError}>
        <input
          id={numberId}
          type="tel"
          inputMode="tel"
          autoComplete="off"
          value={phone.number}
          placeholder={DOCTORS.numberPlaceholder}
          onChange={(e) => form.setPhone(index, { number: e.target.value })}
          className={control(numberError)}
          {...describedBy(numberId, numberError)}
        />
      </Field>
      <Field id={labelId} label={DOCTORS.labelLabel} optional error={labelError}>
        <input
          id={labelId}
          type="text"
          autoComplete="off"
          value={phone.label}
          placeholder={DOCTORS.labelPlaceholder}
          onChange={(e) => form.setPhone(index, { label: e.target.value })}
          className={control(labelError)}
          {...describedBy(labelId, labelError)}
        />
      </Field>
    </div>
  )
}

/** «+ Agregar otro teléfono», or «Son 2 teléfonos, el máximo.» once there are two. */
function AddPhone({ form }: { form: Form }) {
  if (form.values.phones.length >= MAX_PHONES) return <span className="text-[14px] font-semibold text-muted">{DOCTORS.maxPhones}</span>
  return (
    <button type="button" onClick={form.addPhone} className="min-h-12 w-full cursor-pointer rounded-[14px] border-2 border-dashed border-hint-border text-[15px] font-extrabold text-action hover:bg-hint">
      {DOCTORS.addPhone}
    </button>
  )
}

/** The link to search the place in Google Maps: it only opens Maps if it is TOUCHED, nothing goes to Google on its own. */
function MapsSearchLink({ values }: { values: DoctorValues }) {
  if (values.place.trim() === '' && values.address.trim() === '') return null
  const search = mapsQuery(values)
  return (
    <a href={mapsSearchUrl(search)} target="_blank" rel="noopener noreferrer" className="-my-1 flex min-h-11 items-center gap-2 text-[15px] leading-snug font-extrabold text-action underline">
      <DoctorIcon name="pin" />
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{searchInMaps(search)}</span>
      <DoctorIcon name="external" />
    </a>
  )
}

/** «Ligar las N consultas con este nombre»: unchecked until the parent marks it; only when the doctor comes from a name of mock F. */
function LinkBox({ form, fromNames }: { form: Form; fromNames: NonNullable<DoctorFormState['fromNames']> }) {
  // The box says how many consultations are really linked: the ids it holds (the server caps them), not the name's whole count.
  const linked = fromNames.consultationIds.length
  return (
    <>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 text-[15px] leading-snug text-ink">
        <input type="checkbox" checked={form.link} onChange={(e) => form.setLink(e.target.checked)} className="mt-0.5 h-6 w-6 flex-none accent-action" />
        <span>{linkConsultations(linked)}</span>
      </label>
      {fromNames.count > linked && <p className="-mt-2 text-[14px] leading-normal text-body">{linkLimit(linked)}</p>}
    </>
  )
}

function DoctorFields({ form, desktop, fromNames }: { form: Form; desktop: boolean; fromNames: DoctorFormState['fromNames'] }) {
  return (
    <div className={`${card} flex flex-col gap-[18px] ${desktop ? 'w-full p-[26px]' : 'p-[18px]'}`}>
      <TextInput form={form} id="doctor-name" field="name" label={DOCTORS.nameLabel} optional={false} placeholder="Dra. Laura Méndez" />
      {fromNames && <LinkBox form={form} fromNames={fromNames} />}
      <TextInput form={form} id="doctor-specialty" field="specialty" label={DOCTORS.specialtyLabel} optional placeholder={DOCTORS.specialtyPlaceholder} />
      {form.values.phones.map((_, i) => (
        <PhoneRow key={i} form={form} index={i} desktop={desktop} />
      ))}
      <AddPhone form={form} />
      <TextInput form={form} id="doctor-place" field="place" label={DOCTORS.placeLabel} optional placeholder={DOCTORS.placePlaceholder} />
      <TextInput form={form} id="doctor-address" field="address" label={DOCTORS.addressLabel} optional />
      <MapsSearchLink values={form.values} />
      <TextInput form={form} id="doctor-maps-url" field="mapsUrl" label={DOCTORS.mapsUrlLabel} optional placeholder={DOCTORS.mapsUrlPlaceholder} />
      <Field id="doctor-note" label={DOCTORS.noteLabel} optional error={form.errors.note}>
        <textarea
          id="doctor-note"
          value={form.values.note}
          onChange={(e) => form.setText('note', e.target.value)}
          className={`${control(form.errors.note)} min-h-[98px] resize-none py-3 leading-normal`}
          {...describedBy('doctor-note', form.errors.note)}
        />
      </Field>
    </div>
  )
}

/** «Cancelar» and «Guardar»: a bar pinned at the bottom on the phone, at the end of the form on the web. */
function FormActions({ form, desktop }: { form: Form; desktop: boolean }) {
  const variant = desktop ? 'desktop' : 'phone'
  const buttons = (
    <>
      <button
        type="button"
        onClick={form.cancel}
        className={`inline-flex min-h-[52px] shrink-0 cursor-pointer items-center justify-center rounded-2xl border-2 border-action text-[16px] font-extrabold text-action hover:bg-hint ${desktop ? 'min-w-[118px] px-5' : 'w-[110px]'}`}
      >
        {DOCTORS.cancel}
      </button>
      <button
        type="button"
        disabled={form.saving}
        onClick={form.submit}
        className={`${pageHeaderButton('primary', variant, { tall: true })} disabled:cursor-not-allowed disabled:opacity-60 ${desktop ? 'min-w-[160px]' : 'flex-1'}`}
      >
        {form.saving ? DOCTORS.saving : DOCTORS.save}
      </button>
    </>
  )
  return <StickyActionBar variant={variant}>{desktop ? buttons : <div className="flex gap-2.5">{buttons}</div>}</StickyActionBar>
}

function DoctorFormScreen({ doctor }: { doctor?: Doctor }) {
  const { isDesktop: desktop } = useSidebarSession()
  const fromNames = (useLocation().state as DoctorFormState | null)?.fromNames
  const form = useDoctorForm(doctor, doctor ? undefined : fromNames)
  return (
    <RoutinePageFrame
      isDesktop={desktop}
      childId={undefined}
      backLabel={DOCTORS.backList}
      backTo={BACK_TO}
      backOnClick={form.leave}
      title={doctor ? DOCTORS.formEditTitle : DOCTORS.formAddTitle}
      maxWidth="max-w-[640px]"
    >
      <Plain>
        {form.notice && (
          <p role="alert" className="rounded-2xl border-[1.5px] border-hint-border bg-surface px-4 py-3.5 text-[14px] leading-normal text-body">
            {form.notice}
          </p>
        )}
        <DoctorFields form={form} desktop={desktop} fromNames={doctor ? undefined : fromNames} />
        <FormActions form={form} desktop={desktop} />
        {form.guard.dialog}
      </Plain>
    </RoutinePageFrame>
  )
}

type EditState = 'loading' | 'error' | 'missing' | 'offline'

/** Why the edit form is not there yet: the 404 and the 403 are the same to the person (a removed doctor and a foreign one). */
function editState(query: Pick<ReturnType<typeof useDoctor>, 'isError' | 'error' | 'fetchStatus' | 'data'>): EditState {
  if (isDoctorGone(query)) return 'missing'
  if (needsConnection(query)) return 'offline'
  return query.isError ? 'error' : 'loading'
}

/** `/doctores/:doctorId/editar` (mock C3): the same form with what is saved; only who can edit, else back to the detail. */
function EditDoctor({ doctorId }: { doctorId: string }) {
  const { isDesktop: desktop } = useSidebarSession()
  const query = useDoctor(doctorId)
  // A refusal wins over the copy kept; the form is keyed by the doctor so another doctor never starts from what was typed here.
  if (query.data && !isDoctorGone(query)) {
    if (!query.data.canEdit) return <Navigate to={`${BACK_TO}/${doctorId}`} replace />
    return <DoctorFormScreen key={query.data.doctor.id} doctor={query.data.doctor} />
  }
  const state = editState(query)
  return (
    <RoutinePageFrame
      isDesktop={desktop}
      childId={undefined}
      backLabel={DOCTORS.backList}
      backTo={BACK_TO}
      title={state === 'missing' ? DOCTORS.title : DOCTORS.formEditTitle}
      state={state === 'error' || state === 'loading' ? state : undefined}
      errorWhat={DOCTORS.loadFailed}
      onRetry={() => void query.refetch()}
    >
      {state === 'offline' && <p className="text-base font-bold text-ink">{SCREEN_NEEDS_CONNECTION}</p>}
      {state === 'missing' && <BackToListNotice text={DOCTORS.notFound} />}
    </RoutinePageFrame>
  )
}

/**
 * `/doctores/nuevo` and `/doctores/:doctorId/editar` (specs/099, mock C–C3): one doctor as a page. Only the name is required; up to two phones, each with a label; the
 * place, the address, a Maps link and a note. A wrong field shows its error under it in ink, bold, with a 2 px border (the mock;
 * deviation 1). Leaving with something typed asks first; what was typed is never lost to a failed save.
 */
export function DoctorFormPage() {
  const { doctorId } = useParams<{ doctorId: string }>()
  return doctorId ? <EditDoctor doctorId={doctorId} /> : <AddDoctor />
}

/** `/doctores/nuevo`: waits for the account and sends who cannot add (a Caregiver, a Tutor of a family that stopped paying) to the list. */
function AddDoctor() {
  const account = useCurrentAccount().data
  if (!account) return null
  if (!doctorsAccess(account).canEdit) return <Navigate to={BACK_TO} replace />
  return <DoctorFormScreen />
}
