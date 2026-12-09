import { useRef, useState, type FormEvent, type RefObject } from 'react'
import { useNavigate } from 'react-router-dom'
import { useConnectivity } from '../../../shared/offline/connectivity'
import { FreemiumLimitModal } from '../../account-signup/FreemiumLimitModal'
import { DoctorLinkError, type DoctorLinkErrorKind } from '../api'
import { DL } from '../doctorLinkText'
import { useCreateDoctorLink } from '../hooks'
import { EMPTY_DRAFT, SECTION_ORDER, type CreatedDoctorLink, type DoctorSection, type DoctorValidity, type LinkDraft } from '../types'

const VALIDITIES: readonly DoctorValidity[] = ['24h', '7d', '30d']
const NOTE_MAX = 60

const fieldset = 'flex flex-col gap-2 border-0 p-0'
const legend = 'mb-1 text-[13px] font-bold text-ink'
const option = 'flex min-h-11 cursor-pointer items-center gap-3 text-[15px] text-body'

/** The draft kept by the caller, or the form's own when nobody keeps it. */
function useLinkDraft(draft: LinkDraft | undefined, onDraft: ((next: LinkDraft) => void) | undefined) {
  const [own, setOwn] = useState<LinkDraft>(EMPTY_DRAFT)
  const current = draft ?? own
  const update = (patch: Partial<LinkDraft>) => (onDraft ?? setOwn)({ ...current, ...patch })
  return { ...current, update }
}

/** What the server is sent: the sections in reading order, a blank note as none. */
const toInput = ({ sections, validity, note }: LinkDraft) => ({
  sections: SECTION_ORDER.filter((s) => sections.includes(s)),
  validity,
  note: note.trim() === '' ? null : note.trim(),
})

/** What each refusal of the server says in words; the plan is not a message but the plan notice. */
const MESSAGE_BY_KIND: Partial<Record<DoctorLinkErrorKind, string>> = { limit: DL.errors.limit, forbidden: DL.errors.forbidden }

const messageFor = (e: unknown) => (e instanceof DoctorLinkError ? (MESSAGE_BY_KIND[e.kind] ?? DL.errors.save) : DL.errors.save)
const isPlanRefusal = (e: unknown) => e instanceof DoctorLinkError && e.kind === 'plan_required'

function SectionsField({ chosen, onToggle }: { chosen: DoctorSection[]; onToggle: (s: DoctorSection) => void }) {
  return (
    <fieldset className={fieldset}>
      <legend className={legend}>{DL.form.sections}</legend>
      {SECTION_ORDER.map((section) => (
        <label key={section} className={option}>
          <input type="checkbox" checked={chosen.includes(section)} onChange={() => onToggle(section)} className="size-5 accent-action" />
          {DL.sectionNames[section]}
        </label>
      ))}
    </fieldset>
  )
}

const VALIDITY_NAME = 'doctor-link-validity'

function ValidityField({ value, onChange }: { value: DoctorValidity; onChange: (v: DoctorValidity) => void }) {
  return (
    <fieldset className={fieldset}>
      <legend className={legend}>{DL.form.validity}</legend>
      {VALIDITIES.map((v) => (
        <label key={v} className={option}>
          <input type="radio" name={VALIDITY_NAME} checked={value === v} onChange={() => onChange(v)} className="size-5 accent-action" />
          {DL.validityNames[v]}
        </label>
      ))}
    </fieldset>
  )
}

function NoteField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor="doctor-link-note" className={legend}>
        {DL.form.note}
      </label>
      <input
        id="doctor-link-note"
        type="text"
        value={value}
        maxLength={NOTE_MAX}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-12 w-full rounded-[14px] border-[1.5px] border-hint-border bg-surface px-4 py-3 text-[15px] text-ink focus:border-2 focus:border-ink focus:outline-none"
      />
      <span className="self-end text-[13px] text-slate-600">{DL.form.noteCount(value.length)}</span>
    </div>
  )
}

const outlined =
  'min-h-12 flex-[1_1_110px] cursor-pointer rounded-2xl border-2 border-action text-base font-extrabold text-action hover:bg-hint focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2'

function Notes({ error, offline }: { error: string | null; offline: boolean }) {
  return (
    <>
      {error && (
        <p role="alert" className="text-sm font-bold text-red-700">
          {error}
        </p>
      )}
      {offline && <p className="text-[13px] text-slate-600">{DL.offline}</p>}
    </>
  )
}

function Actions({ pending, offline, onCancel, submitRef }: { pending: boolean; offline: boolean; onCancel?: () => void; submitRef: RefObject<HTMLButtonElement | null> }) {
  return (
    <div className="flex flex-wrap gap-2.5">
      <button
        ref={submitRef}
        type="submit"
        disabled={pending || offline}
        className="min-h-12 flex-[1_1_150px] cursor-pointer rounded-2xl bg-confirmed text-base font-extrabold text-white transition-colors hover:bg-emerald-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-confirmed focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? DL.creating : DL.create}
      </button>
      {onCancel && (
        <button type="button" onClick={onCancel} disabled={pending} className={outlined}>
          {DL.form.cancel}
        </button>
      )}
    </div>
  )
}

/**
 * «Crear liga» (specs/105): the four sections all checked, a validity of 7 days, an optional private note. The server decides the plan
 * and the cap (the plan notice opens on 422, a message on 409); without a connection the button is off and what was typed stays.
 * The same form serves the phone's bottom sheet and the web's panel: the caller frames it.
 */
export function CreateLinkForm({
  childId,
  onCreated,
  onCancel,
  draft,
  onDraft,
  onPendingChange,
}: {
  childId: string
  onCreated: (made: CreatedDoctorLink) => void
  onCancel?: () => void
  /** What was chosen and written, kept by the caller so it survives the form being replaced (the phone and web designs swap at 900 px). */
  draft?: LinkDraft
  onDraft?: (next: LinkDraft) => void
  /** Told when the request starts and ends, so the sheet around the form can refuse to close while it works. */
  onPendingChange?: (pending: boolean) => void
}) {
  const navigate = useNavigate()
  const offline = useConnectivity() === 'offline'
  const create = useCreateDoctorLink(childId)
  const { sections, validity, note, update } = useLinkDraft(draft, onDraft)
  const setValidity = (v: DoctorValidity) => update({ validity: v })
  const setNote = (n: string) => update({ note: n })
  const [error, setError] = useState<string | null>(null)
  const [planOpen, setPlanOpen] = useState(false)
  const submitRef = useRef<HTMLButtonElement>(null)

  const toggle = (section: DoctorSection) => {
    setError(null)
    update({ sections: sections.includes(section) ? sections.filter((s) => s !== section) : [...sections, section] })
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (sections.length === 0) return setError(DL.form.needSection)
    setError(null)
    const input = toInput({ sections, validity, note })
    // `mutateAsync`, not `mutate(…, callbacks)`: those callbacks are dropped if the form is replaced while the request runs.
    onPendingChange?.(true)
    create
      .mutateAsync(input)
      .then(onCreated, (e: unknown) => (isPlanRefusal(e) ? setPlanOpen(true) : setError(messageFor(e))))
      .finally(() => onPendingChange?.(false))
  }

  return (
    <form onSubmit={onSubmit} noValidate aria-label={DL.form.title} className="flex flex-col gap-4">
      <h2 className="text-xl font-black tracking-[-0.02em] text-ink">{DL.form.title}</h2>
      <SectionsField chosen={sections} onToggle={toggle} />
      <ValidityField value={validity} onChange={setValidity} />
      <NoteField value={note} onChange={setNote} />
      <p className="text-[13px] leading-relaxed text-slate-600">{DL.form.warning}</p>
      <Notes error={error} offline={offline} />
      <Actions pending={create.isPending} offline={offline} onCancel={onCancel} submitRef={submitRef} />
      {planOpen && <FreemiumLimitModal reason="doctor_link" opener={submitRef} onStayFree={() => setPlanOpen(false)} onViewPlans={() => navigate('/planes')} />}
    </form>
  )
}
