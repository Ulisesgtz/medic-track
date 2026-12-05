import { useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useCurrentAccount } from '../auth/useCurrentAccount'
import { useSidebarSession } from '../home/useSidebarSession'
import { RoutinePageFrame } from '../supplements/RoutineFormPage'
import { mapsSearchUrl } from '../appointments/appointmentText'
import { useUnsavedWork } from '../../shared/appVersion/unsavedWork'
import { StickyActionBar } from '../../shared/ui/StickyActionBar'
import { pageHeaderButton } from '../../shared/ui/pageHeaderButton'
import { useDiscardGuard } from '../../shared/ui/useDiscardGuard'
import { DoctorsApiError } from './api'
import { EMPTY_VALUES, MAX_PHONES, errorsFromServer, isDirty, mapsQuery, toInput, validate, type DoctorErrors, type DoctorField, type DoctorValues } from './doctorForm'
import { DOCTORS, phoneFieldLabel, searchInMaps } from './doctorsText'
import { ExternalIcon, MapPinIcon } from './DoctorParts'
import { card, errorStyle, fieldDoctor, fieldInvalid } from './doctorStyles'
import { doctorsAccess } from './doctorsAccess'
import { useSaveDoctor } from './hooks'

const labelText = 'text-[13px] font-bold text-ink'
const optionalText = 'font-semibold text-muted'

/** A label, its control and the error under it, tied with `aria-describedby`. */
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
const describe = (id: string, error: string | undefined) => ({ 'aria-invalid': error ? true : undefined, 'aria-describedby': error ? `${id}-error` : undefined })

/**
 * `/doctores/nuevo` (specs/099, mock C–C2): one doctor as a page. Only the name is required; up to two phones, each with a label; the
 * place, the address, a Maps link and a note. The «Buscar … en Google Maps» link only opens Maps if it is TOUCHED (nothing is sent to
 * Google on its own). A wrong field shows its error under it in ink, bold, with a 2 px border (the mock; deviation 1). Leaving with
 * something typed asks first (`useDiscardGuard`); what was typed is never lost to a failed save.
 */
export function DoctorFormPage() {
  const navigate = useNavigate()
  const { isDesktop: desktop } = useSidebarSession()
  const variant = desktop ? 'desktop' : 'phone'
  const accountQuery = useCurrentAccount()
  const access = doctorsAccess(accountQuery.data)
  const save = useSaveDoctor(access.ownerId ?? '')
  const [initial] = useState<DoctorValues>(EMPTY_VALUES)
  const [values, setValues] = useState<DoctorValues>(EMPTY_VALUES)
  const [errors, setErrors] = useState<DoctorErrors>({})
  const [notice, setNotice] = useState<string | null>(null)
  const saveRef = useRef<HTMLButtonElement>(null)

  const dirty = isDirty(values, initial)
  useUnsavedWork(dirty && !save.isSuccess)
  const backTo = '/doctores'
  const guard = useDiscardGuard({ isDirty: () => dirty && !save.isSuccess, title: DOCTORS.leaveTitle, body: DOCTORS.leaveBody })
  const leave = (e: { preventDefault: () => void; currentTarget?: EventTarget | null }) => guard.guardLink(e, backTo)

  const set = (patch: Partial<DoctorValues>, field?: DoctorField) => {
    setValues((v) => ({ ...v, ...patch }))
    if (field) setErrors((e) => ({ ...e, [field]: undefined }))
  }
  const setPhone = (index: number, patch: Partial<DoctorValues['phones'][number]>) => {
    setValues((v) => ({ ...v, phones: v.phones.map((p, i) => (i === index ? { ...p, ...patch } : p)) }))
    setErrors((e) => ({ ...e, [`phone${index}`]: undefined, [`phone${index}Label`]: undefined }))
  }

  const failed = (e: unknown) => {
    if (e instanceof DoctorsApiError && e.kind === 'limit') setNotice(DOCTORS.limitReached)
    else if (e instanceof DoctorsApiError && e.kind === 'offline') setNotice(DOCTORS.addNeedsConnection)
    else if (e instanceof DoctorsApiError && e.kind === 'validation_error' && e.details?.length) setErrors(errorsFromServer(e.details))
    else setNotice(DOCTORS.saveFailed)
  }

  const submit = () => {
    const found = validate(values)
    setErrors(found)
    setNotice(null)
    if (Object.keys(found).length > 0) return
    save.mutate(toInput(values), { onSuccess: (saved) => navigate(`/doctores/${saved.id}`, { replace: true }), onError: failed })
  }

  const phoneRow = (index: number) => {
    const numberId = `doctor-phone-${index}`
    const labelId = `doctor-phone-label-${index}`
    const numberError = errors[`phone${index}` as DoctorField]
    const labelError = errors[`phone${index}Label` as DoctorField]
    return (
      <div key={index} className={`grid items-start gap-2.5 ${desktop ? 'grid-cols-[1.3fr_1fr]' : 'grid-cols-[1.25fr_1fr]'}`}>
        <Field id={numberId} label={phoneFieldLabel(index)} error={numberError}>
          <input
            id={numberId}
            type="tel"
            inputMode="tel"
            autoComplete="off"
            value={values.phones[index].number}
            placeholder={DOCTORS.numberPlaceholder}
            onChange={(e) => setPhone(index, { number: e.target.value })}
            className={control(numberError)}
            {...describe(numberId, numberError)}
          />
        </Field>
        <Field id={labelId} label={DOCTORS.labelLabel} optional error={labelError}>
          <input
            id={labelId}
            type="text"
            autoComplete="off"
            value={values.phones[index].label}
            placeholder={DOCTORS.labelPlaceholder}
            onChange={(e) => setPhone(index, { label: e.target.value })}
            className={control(labelError)}
            {...describe(labelId, labelError)}
          />
        </Field>
      </div>
    )
  }

  const text = (id: string, field: 'name' | 'specialty' | 'place' | 'address' | 'mapsUrl', label: string, optional: boolean | undefined, placeholder = '') => (
    <Field id={id} label={label} optional={optional} error={errors[field]}>
      <input
        id={id}
        type={field === 'mapsUrl' ? 'url' : 'text'}
        autoComplete="off"
        value={values[field]}
        placeholder={placeholder}
        onChange={(e) => set({ [field]: e.target.value }, field)}
        className={control(errors[field])}
        {...describe(id, errors[field])}
      />
    </Field>
  )

  const search = mapsQuery(values)
  const fields = (
    <div className={`${card} flex flex-col gap-[18px] ${desktop ? 'w-full p-[26px]' : 'p-[18px]'}`}>
      {text('doctor-name', 'name', DOCTORS.nameLabel, false, 'Dra. Laura Méndez')}
      {text('doctor-specialty', 'specialty', DOCTORS.specialtyLabel, true, DOCTORS.specialtyPlaceholder)}
      {values.phones.map((_, i) => phoneRow(i))}
      {values.phones.length < MAX_PHONES ? (
        <button
          type="button"
          onClick={() => setValues((v) => ({ ...v, phones: [...v.phones, { number: '', label: '' }] }))}
          className="min-h-12 w-full cursor-pointer rounded-[14px] border-2 border-dashed border-hint-border text-[15px] font-extrabold text-action hover:bg-hint"
        >
          {DOCTORS.addPhone}
        </button>
      ) : (
        <span className="text-[14px] font-semibold text-muted">{DOCTORS.maxPhones}</span>
      )}
      {text('doctor-place', 'place', DOCTORS.placeLabel, true, DOCTORS.placePlaceholder)}
      {text('doctor-address', 'address', DOCTORS.addressLabel, true)}
      {(values.place.trim() !== '' || values.address.trim() !== '') && (
        <a
          href={mapsSearchUrl(search)}
          target="_blank"
          rel="noopener noreferrer"
          className="-my-1 flex min-h-11 items-center gap-2 text-[15px] leading-snug font-extrabold text-action underline"
        >
          <MapPinIcon />
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{searchInMaps(search)}</span>
          <ExternalIcon />
        </a>
      )}
      {text('doctor-maps-url', 'mapsUrl', DOCTORS.mapsUrlLabel, true, DOCTORS.mapsUrlPlaceholder)}
      <Field id="doctor-note" label={DOCTORS.noteLabel} optional error={errors.note}>
        <textarea
          id="doctor-note"
          value={values.note}
          onChange={(e) => set({ note: e.target.value }, 'note')}
          className={`${control(errors.note)} min-h-[98px] py-3 leading-normal`}
          {...describe('doctor-note', errors.note)}
        />
      </Field>
    </div>
  )

  const saveButton = (
    <button
      ref={saveRef}
      type="button"
      disabled={save.isPending}
      onClick={submit}
      className={`${pageHeaderButton('primary', variant, { tall: true })} disabled:cursor-not-allowed disabled:opacity-60 ${desktop ? 'min-w-[160px]' : 'flex-1'}`}
    >
      {save.isPending ? DOCTORS.saving : DOCTORS.save}
    </button>
  )
  const cancelButton = (
    <button
      type="button"
      onClick={(e) => {
        leave(e)
        if (!e.defaultPrevented) navigate(backTo)
      }}
      className={`inline-flex min-h-[52px] shrink-0 cursor-pointer items-center justify-center rounded-2xl border-2 border-action text-[16px] font-extrabold text-action hover:bg-hint ${desktop ? 'min-w-[118px] px-5' : 'w-[110px]'}`}
    >
      {DOCTORS.cancel}
    </button>
  )

  return (
    <RoutinePageFrame
      isDesktop={desktop}
      childId={undefined}
      backLabel={DOCTORS.backList}
      backTo={backTo}
      backOnClick={leave}
      title={DOCTORS.formAddTitle}
      maxWidth="max-w-[640px]"
    >
      {notice && (
        <p role="alert" className="rounded-2xl border-[1.5px] border-hint-border bg-surface px-4 py-3.5 text-[14px] leading-normal text-body">
          {notice}
        </p>
      )}
      {fields}
      {desktop ? (
        <StickyActionBar variant="desktop">
          {cancelButton}
          {saveButton}
        </StickyActionBar>
      ) : (
        <StickyActionBar variant="phone">
          <div className="flex gap-2.5">
            {cancelButton}
            {saveButton}
          </div>
        </StickyActionBar>
      )}
      {guard.dialog}
    </RoutinePageFrame>
  )
}
