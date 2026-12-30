import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { FreemiumLimitModal } from '../account-signup/FreemiumLimitModal'
import { useCurrentAccount } from '../auth/useCurrentAccount'
import { blobToBase64, shrinkPhoto } from '../consultations/shrinkPhoto'
import { useSidebarSession } from '../home/useSidebarSession'
import { RoutinePageFrame } from '../supplements/RoutineFormPage'
import { useDiscardGuard } from '../../shared/ui/useDiscardGuard'
import { useUnsavedWork } from '../../shared/appVersion/unsavedWork'
import { fieldCabinet, fieldCabinetProposed } from '../../shared/ui/formStyles'
import { StickyActionBar } from '../../shared/ui/StickyActionBar'
import { pageHeaderButton } from '../../shared/ui/pageHeaderButton'
import { CabinetApiError } from './api'
import { PHOTO_STORAGE_TEXT } from '../../shared/photoStorage'
import { cabinetAccess } from './cabinetAccess'
import { EMPTY_VALUES, acceptReading, isDirty, shownValues, toInput, validate, valuesOf, yearOptions, type CabinetErrors, type CabinetValues, type ProposedField } from './cabinetForm'
import { CABINET, MONTHS, fromConsultation, unitLabel } from './cabinetText'
import { useCabinetItem, useCabinetPhoto, useSaveCabinetItem } from './hooks'
import { CABINET_UNITS, type FromConsultation } from './types'
import { selectedFill } from '../../shared/ui/selection'
import type { Reading, Target } from './boxReader/types'
import { BoxPhotoBox } from './BoxPhotoBox'
import { photoOfBox } from './photoOfBox'
import { BoxPhotoPicker } from './BoxPhotoPicker'
import { TARGETS } from './targets'
import { FieldHead, ReadFromPhoto, FieldTag } from './FieldHead'
import { useBoxPhoto } from './useBoxPhoto'
import { useKnownName } from './useKnownName'

const label = 'text-[14px] font-bold text-ink'
const optional = <span className="font-medium text-muted"> {CABINET.optional}</span>
const errorText = 'text-[13px] font-semibold text-error'

/**
 * `/botiquin/nuevo` and `/botiquin/:itemId/editar` (specs/062, mock pantalla 3): the medicine as a page. The box's photo is optional;
 * with one, the parent points on it at the name, the strength and the expiry date (specs/113) and it is read **in the phone**; only
 * what they accept reaches a field, marked «Leído de tu foto» — nothing is saved until «Guardar». From a consultation the name comes from
 * the prescription (the router's state, never the address). Leaving with something typed asks first.
 */
export function CabinetFormPage() {
  const { itemId } = useParams<{ itemId: string }>()
  const editing = !!itemId
  const location = useLocation()
  const fromRx = (location.state as { fromConsultation?: FromConsultation } | null)?.fromConsultation
  const navigate = useNavigate()
  const { isDesktop } = useSidebarSession()
  const desktop = isDesktop
  const variant = desktop ? 'desktop' : 'phone'
  const accountQuery = useCurrentAccount()
  const access = cabinetAccess(accountQuery.data)
  const ownerId = access.ownerId ?? ''
  const itemQuery = useCabinetItem(editing ? access.ownerId : undefined, itemId)
  const savedPhoto = useCabinetPhoto(access.ownerId, itemId, editing && !!itemQuery.data?.hasPhoto)
  const save = useSaveCabinetItem(ownerId, itemId)
  const box = useBoxPhoto()
  const { file } = box
  const knownName = useKnownName(box.reader.words, access.ownerId)

  const startValues = fromRx ? { ...EMPTY_VALUES, name: fromRx.name } : EMPTY_VALUES
  const [initial, setInitial] = useState<CabinetValues>(startValues)
  const [values, setValues] = useState<CabinetValues>(startValues)
  const [proposed, setProposed] = useState<ProposedField[]>([])
  const [errors, setErrors] = useState<CabinetErrors>({})
  const [notice, setNotice] = useState<string | null>(null)
  const [planOpen, setPlanOpen] = useState(false)
  const cameraRef = useRef<HTMLInputElement>(null)
  const galleryRef = useRef<HTMLInputElement>(null)
  const saveRef = useRef<HTMLButtonElement>(null)

  // Editing: the saved values arrive once.
  const loaded = useRef(false)
  useEffect(() => {
    if (itemQuery.data && !loaded.current) {
      loaded.current = true
      const v = valuesOf(itemQuery.data)
      setInitial(v)
      setValues(v)
    }
  }, [itemQuery.data])

  const dirty = isDirty(values, initial) || !!file || box.removed
  useUnsavedWork(dirty && !save.isSuccess)

  const backTo = fromRx ? `/consultations/${fromRx.consultationId}` : editing ? `/botiquin/${itemId}` : '/botiquin'
  const backLabel = fromRx ? CABINET.backConsultation : CABINET.backCabinet
  // specs/066: the app's own question instead of the browser's; «Descartar» goes on to where the tap was going.
  const guard = useDiscardGuard({ isDirty: () => dirty && !save.isSuccess, title: CABINET.leaveTitle, body: CABINET.leaveBody })
  const leave = (e: { preventDefault: () => void; currentTarget?: EventTarget | null }) => guard.guardLink(e, backTo)

  const set = (field: keyof CabinetValues, value: string) => {
    setValues((v) => ({ ...v, [field]: value }))
    const owner: ProposedField | undefined = field === 'name' ? 'name' : field === 'strength' ? 'strength' : ['month', 'year', 'day'].includes(field) ? 'expires' : undefined
    if (owner) setProposed((p) => p.filter((f) => f !== owner))
  }

  const choose = (picked: File | undefined) => {
    if (picked) box.choose(picked)
  }

  const accept = (reading: Reading) => {
    setValues((v) => acceptReading(v, reading))
    setProposed((p) => [...p.filter((f) => f !== reading.target), reading.target])
  }

  const submit = async () => {
    const found = validate(values)
    setErrors(found)
    setNotice(null)
    if (Object.keys(found).length > 0) return
    const input = toInput(values)
    if (file) input.photoBase64 = await blobToBase64(await shrinkPhoto(file))
    else if (editing && box.removed) input.photoBase64 = ''
    save.mutate(input, {
      onSuccess: (saved) => navigate(`/botiquin/${saved.id}`, { replace: true }),
      onError: (e) => {
        if (e instanceof CabinetApiError && e.kind === 'plan_required') setPlanOpen(true)
        else if (e instanceof CabinetApiError && e.kind === 'limit') setNotice(CABINET.limitReached)
        else if (e instanceof CabinetApiError && e.kind === 'photo_storage') setNotice(PHOTO_STORAGE_TEXT.save)
        else if (e instanceof CabinetApiError && e.kind === 'validation_error' && e.details?.length) {
          const fromServer: CabinetErrors = {}
          for (const d of e.details) fromServer[d.field as keyof CabinetErrors] = d.message
          setErrors(fromServer)
        } else setNotice(CABINET.saveFailed)
      },
    })
  }

  const isProposed = (f: ProposedField) => proposed.includes(f)
  const fromRecipe = (f: ProposedField) => f === 'name' && !!fromRx && values.name === fromRx.name
  const markText = (f: ProposedField) => (isProposed(f) ? CABINET.readTag : fromRecipe(f) ? CABINET.recipeTag : null)
  const mark = (f: ProposedField) => {
    const text = markText(f)
    return text && <FieldTag text={text} />
  }
  const fieldClass = (f: ProposedField) => (isProposed(f) || fromRecipe(f) ? fieldCabinetProposed : fieldCabinet)
  const readAction = (target: Target) => box.readable && <ReadFromPhoto target={target} onRead={(from) => box.ask([target], from)} />

  const shown = photoOfBox({
    file: !!file,
    readable: box.readable,
    preview: box.preview,
    hasSaved: !!itemQuery.data?.hasPhoto && !box.removed,
    savedBase64: savedPhoto.data?.photoBase64,
  })

  const photoSection = (
    <section aria-label={CABINET.photoLabel} className="flex flex-col gap-2.5">
      <span className={label}>
        {CABINET.photoLabel}
        {optional}
      </span>
      <BoxPhotoBox
        desktop={desktop}
        kind={shown.kind}
        src={shown.src}
        openRef={box.openButton}
        onCamera={() => cameraRef.current?.click()}
        onGallery={() => galleryRef.current?.click()}
        onOpen={(from) => box.ask(TARGETS, from)}
        onRemove={box.remove}
      />
      {errors.photoBase64 && <p className={errorText}>{errors.photoBase64}</p>}
      {/* Without `capture` the phone offers the library too; only «Tomar foto» goes to the camera (the gallery always works). */}
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden data-testid="cabinet-camera" onChange={(e) => choose(e.target.files?.[0])} />
      <input ref={galleryRef} type="file" accept="image/*" hidden data-testid="cabinet-gallery" onChange={(e) => choose(e.target.files?.[0])} />
    </section>
  )

  const select = (id: string, value: string, onChange: (v: string) => void, options: { value: string; label: string }[], placeholder: string, f: ProposedField) => (
    <span className="relative flex">
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={`${fieldClass(f)} cursor-pointer appearance-none pr-8`}>
        <option value="">{placeholder}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {/* The mock's ▾: appearance-none takes the native arrow away. */}
      <span aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-action">
        ▾
      </span>
    </span>
  )

  // With «Leer de la foto» the label row is 44 px tall and the field follows it; on the web the strength gets the mock's wider column.
  const block = `flex flex-col ${box.readable ? '' : 'gap-1.5'}`
  const pair = `grid grid-cols-2 gap-4 ${box.readable ? 'xl:grid-cols-[314px_minmax(0,1fr)]' : ''}`

  const fields = (
    <div className="flex flex-col gap-[18px]">
      <div className={block}>
        <FieldHead id="cabinet-name" mark={mark('name')} action={readAction('name')}>
          {CABINET.name}
        </FieldHead>
        <input id="cabinet-name" value={values.name} maxLength={120} placeholder={CABINET.namePlaceholder} onChange={(e) => set('name', e.target.value)} className={fieldClass('name')} aria-invalid={!!errors.name} />
        {errors.name && <p className={errorText}>{errors.name}</p>}
      </div>
      <div className={desktop ? pair : 'flex flex-col gap-[18px]'}>
        <div className={block}>
          <FieldHead id="cabinet-strength" mark={mark('strength')} action={readAction('strength')}>
            {CABINET.strength}
            {optional}
          </FieldHead>
          <input id="cabinet-strength" value={values.strength} maxLength={60} placeholder={CABINET.strengthPlaceholder} onChange={(e) => set('strength', e.target.value)} className={fieldClass('strength')} />
          {errors.strength && <p className={errorText}>{errors.strength}</p>}
        </div>
        <div className="flex flex-col gap-1.5">
          {/* As tall as the label beside it on the web, with or without «Leer de la foto». */}
          <label htmlFor="cabinet-quantity" className={`${label} ${desktop && box.readable ? 'flex min-h-11 items-center' : ''}`}>
            <span>
              {CABINET.quantity}
              {optional}
            </span>
          </label>
          <div className={`flex gap-2 ${desktop ? 'flex-col' : 'flex-wrap items-center'}`}>
            {/* The field is `w-full` inside its own 96 px box on the phone: with both widths on the input the unit chips got squeezed to nothing and overlapped. */}
            <div className={desktop ? '' : 'w-24 flex-none'}>
              <input
                id="cabinet-quantity"
                inputMode="numeric"
                value={values.quantity}
                placeholder="0"
                onChange={(e) => set('quantity', e.target.value.replace(/\D/g, '').slice(0, 3))}
                className={fieldCabinet}
                aria-invalid={!!errors.quantity}
              />
            </div>
            {/* On a narrow phone (320 px) the units go under the quantity: beside it «ampolletas» would not fit. */}
            <div role="group" aria-label={CABINET.unit} className={`grid flex-1 grid-cols-2 gap-1.5 ${desktop ? '' : 'min-w-[200px]'}`}>
              {CABINET_UNITS.map((u) => {
                const on = values.unit === u
                return (
                  <button
                    key={u}
                    type="button"
                    aria-pressed={on}
                    onClick={() => set('unit', on ? '' : u)}
                    className={`min-h-11 cursor-pointer rounded-xl border-[1.5px] px-2 text-[14px] font-extrabold ${on ? selectedFill : 'border-calendar-muted bg-surface text-ink'}`}
                  >
                    {unitLabel(u)}
                  </button>
                )
              })}
            </div>
          </div>
          {errors.quantity && <p className={errorText}>{errors.quantity}</p>}
          {errors.unit && <p className={errorText}>{errors.unit}</p>}
        </div>
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className={`flex w-full flex-wrap items-center gap-2 ${box.readable ? '' : 'mb-1.5'}`}>
          <span className={label}>
            {CABINET.expires}
            {optional}
          </span>
          {mark('expires')}
          {readAction('expires')}
        </legend>
        <div className={desktop ? 'grid grid-cols-[repeat(3,160px)] gap-2' : 'grid grid-cols-3 gap-2'}>
          <div className="flex flex-col gap-1">
            <label htmlFor="cabinet-month" className="text-[12px] font-bold text-muted">
              {CABINET.month}
            </label>
            {select('cabinet-month', values.month, (v) => set('month', v), MONTHS.map((m, i) => ({ value: String(i + 1), label: m })), CABINET.month, 'expires')}
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="cabinet-year" className="text-[12px] font-bold text-muted">
              {CABINET.year}
            </label>
            {select('cabinet-year', values.year, (v) => set('year', v), yearOptions(new Date(), values.year).map((y) => ({ value: String(y), label: String(y) })), CABINET.year, 'expires')}
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="cabinet-day" className="text-[12px] font-bold text-muted">
              {CABINET.day}
            </label>
            {select('cabinet-day', values.day, (v) => set('day', v), Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) })), '—', 'expires')}
          </div>
        </div>
        {errors.expires && <p className={errorText}>{errors.expires}</p>}
      </fieldset>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="cabinet-note" className={label}>
          {CABINET.note}
          {optional}
        </label>
        <textarea
          id="cabinet-note"
          value={values.note}
          maxLength={500}
          placeholder={CABINET.notePlaceholder}
          onChange={(e) => set('note', e.target.value)}
          className="min-h-[88px] w-full min-w-0 rounded-[14px] border-[1.5px] border-calendar-muted bg-surface px-3.5 py-3.5 text-base leading-normal text-ink placeholder:text-calendar-muted focus:border-2 focus:border-ink focus:outline-none"
        />
        {errors.note && <p className={errorText}>{errors.note}</p>}
      </div>
    </div>
  )

  const saveButton = (
    <button ref={saveRef} type="button" disabled={save.isPending} onClick={() => void submit()} className={`${pageHeaderButton('primary', variant)} disabled:cursor-not-allowed disabled:opacity-60`}>
      {save.isPending ? CABINET.saving : editing ? CABINET.saveEdit : CABINET.save}
    </button>
  )
  const origin = fromRx && fromConsultation(fromRx.consultDate, fromRx.doctor)

  return (
    <RoutinePageFrame
      isDesktop={desktop}
      childId={undefined}
      backLabel={backLabel}
      backTo={backTo}
      backOnClick={leave}
      title={editing ? CABINET.editTitle : CABINET.formTitle}
      state={editing && itemQuery.isError ? 'error' : editing && itemQuery.isPending ? 'loading' : undefined}
      errorWhat={CABINET.loadFailed}
      onRetry={() => void itemQuery.refetch()}
    >
      {origin && (
        <div role="note" className="rounded-2xl border-[1.5px] border-hint-border bg-hint px-4 py-3.5 text-[14px] leading-normal text-body">
          <strong className="text-ink">{origin.lead}</strong>
          {origin.rest}
        </div>
      )}
      {notice && (
        <p role="alert" className="rounded-2xl border-[1.5px] border-hint-border bg-surface px-4 py-3.5 text-[14px] leading-normal text-body">
          {notice}
        </p>
      )}
      {desktop ? (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-[300px_minmax(0,560px)] gap-8">
            {photoSection}
            {fields}
          </div>
          <StickyActionBar variant="desktop">
            <button
              type="button"
              onClick={(e) => {
                leave(e)
                if (!e.defaultPrevented) navigate(backTo)
              }}
              className={pageHeaderButton('secondary', 'desktop')}
            >
              {CABINET.cancel}
            </button>
            {saveButton}
          </StickyActionBar>
        </div>
      ) : (
        <>
          {photoSection}
          {fields}
          <StickyActionBar variant="phone">{saveButton}</StickyActionBar>
        </>
      )}
      {box.asking && (
        <BoxPhotoPicker
          reader={box.reader}
          targets={box.asking}
          values={shownValues(values)}
          accepted={proposed}
          knownName={knownName}
          opener={box.opener}
          onAccept={accept}
          onClose={box.done}
        />
      )}
      {planOpen && <FreemiumLimitModal reason="medicine_cabinet" opener={saveRef} onStayFree={() => setPlanOpen(false)} onViewPlans={() => navigate('/planes')} />}
      {guard.dialog}
    </RoutinePageFrame>
  )
}
