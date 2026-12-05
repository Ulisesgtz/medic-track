import { forwardRef, useEffect, useMemo, useRef, useState, type Ref } from 'react'
import { Combobox, type ComboboxOption } from '../../shared/ui/Combobox'
import { useQuery } from '@tanstack/react-query'
import type { Account } from '../home/types'
import { DOCTORS, changeDoctor, notInDirectory, specialtyPlace } from './doctorsText'
import { doctorsAccess } from './doctorsAccess'
import { useDoctors } from './hooks'
import { SaveToDirectoryDialog } from './SaveToDirectoryDialog'
import { filterDoctors } from './sortKey'
import type { Doctor } from './types'

const MAX_SUGGESTIONS = 6

interface DoctorFieldProps {
  /** The input's id: the screen's own `<label htmlFor>` names it. */
  id: string
  /** What is written (always accepted as it is). */
  name: string
  /** The directory doctor chosen, or null while the name is only text. */
  doctorId: string | null
  onChange: (name: string, doctorId: string | null) => void
  inputClassName: string
  maxLength?: number
  invalid?: boolean
  describedBy?: string
  /** Where the written name will be kept: «esta consulta» / «esta cita» (mock D1). */
  where: string
  /** The text input, for a form library that focuses the field with an error. */
  inputRef?: Ref<HTMLInputElement>
}

/** What the field offers for what is typed: the family's doctors by name or specialty, and whether a name is missing from the directory. */
function useSuggestions(doctors: Doctor[], typed: string) {
  return useMemo(() => {
    if (typed.trim() === '') return []
    return filterDoctors(doctors, typed)
      .slice(0, MAX_SUGGESTIONS)
      .map<ComboboxOption>((d) => ({ id: d.id, label: d.name, detail: specialtyPlace(d.specialty, d.place) || undefined }))
  }, [doctors, typed])
}

/** The doctor chosen: its name and specialty in a pill with «Cambiar», which goes back to the text (mock D2). */
const ChosenDoctor = forwardRef<HTMLButtonElement, { name: string; specialty: string | null | undefined; onChange: () => void }>(function ChosenDoctor({ name, specialty, onChange }, changeButton) {
  return (
    <div role="group" aria-label={DOCTORS.chosenDoctor} className="flex min-h-12 items-center justify-between gap-3 rounded-[14px] border-[1.5px] border-hint-border bg-hint px-3.5 py-2">
      <span className="flex min-w-0 flex-col">
        <span className="text-base font-extrabold text-ink [overflow-wrap:anywhere]">{name}</span>
        {specialty && <span className="text-[14px] text-body [overflow-wrap:anywhere]">{specialty}</span>}
      </span>
      <button
        ref={changeButton}
        type="button"
        aria-label={changeDoctor(name)}
        onClick={onChange}
        className="-my-1 min-h-11 shrink-0 cursor-pointer rounded-xl px-3 text-[14px] font-extrabold text-action hover:bg-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-action"
      >
        {DOCTORS.change}
      </button>
    </div>
  )
})

/** «No está en tu directorio» with «Guardar en el directorio», outlined and out of the way (mock D1). */
const NotInDirectory = forwardRef<HTMLButtonElement, { name: string; where: string; onSave: () => void }>(function NotInDirectory({ name, where, onSave }, opener) {
  return (
    <div className="flex flex-col items-start gap-2.5 rounded-[14px] border-[1.5px] border-hint-border bg-surface p-3.5">
      <p className="text-[14px] leading-normal text-body [overflow-wrap:anywhere]">{notInDirectory(name, where)}</p>
      <button
        ref={opener}
        type="button"
        onClick={onSave}
        className="min-h-11 cursor-pointer rounded-xl border-2 border-action px-4 text-[14px] font-extrabold text-action transition-colors duration-200 hover:bg-hint focus:outline-none focus-visible:ring-2 focus-visible:ring-action"
      >
        {DOCTORS.saveToDirectory}
      </button>
    </div>
  )
})

/** The family's directory, asked only when there is something to look for, and the suggestions for what is typed. */
function useDoctorDirectory(name: string, doctorId: string | null) {
  // Only reads the account the screen already loaded (AppShell keeps it): the field never asks for it by itself.
  const account = useQuery<Account>({ queryKey: ['accounts', 'me'], enabled: false }).data
  const access = doctorsAccess(account)
  const directory = useDoctors(access.ownerId, access.canView && (name.trim() !== '' || doctorId !== null))
  const doctors = useMemo(() => directory.data?.doctors ?? [], [directory.data])
  const options = useSuggestions(doctors, name)
  return { access, doctors, options, failed: directory.isError, loaded: directory.isSuccess }
}

/** A name that matches nothing in a directory that did load, for who can add doctors. */
const isMissing = (canEdit: boolean, name: string, suggestions: number, loaded: boolean, failed: boolean) => canEdit && name.trim() !== '' && suggestions === 0 && !failed && loaded

/**
 * The «Doctor» field of a consultation and of an appointment (specs/099, mock D): free text that suggests the family's directory
 * as it is typed. Choosing one links it (the text takes its name); typing again drops the link; a name that is not in the directory
 * is kept as written and, for who can add doctors, offers «Guardar en el directorio», which creates it and leaves it chosen without
 * leaving the screen. A person without access to the directory simply has the text field.
 */
export function DoctorField({ id, name, doctorId, onChange, inputClassName, maxLength, invalid, describedBy, where, inputRef }: DoctorFieldProps) {
  const { access, doctors, options, failed, loaded } = useDoctorDirectory(name, doctorId)
  const [saving, setSaving] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  // The dialog and its opener go away when a doctor is saved: the focus then goes to «Cambiar» of the pill that replaces them.
  const changeButton = useRef<HTMLButtonElement>(null)
  const focusChange = useRef(false)
  const pillShown = !!doctorId
  useEffect(() => {
    if (focusChange.current && pillShown) {
      changeButton.current?.focus()
      focusChange.current = false
    }
  }, [pillShown])

  const chosen = doctorId ? doctors.find((d) => d.id === doctorId) : undefined
  if (doctorId && (chosen || !failed)) return <ChosenDoctor ref={changeButton} name={name} specialty={chosen?.specialty} onChange={() => onChange(name, null)} />

  const missing = isMissing(access.canEdit, name, options.length, loaded, failed)
  return (
    <>
      <Combobox
        id={id}
        value={name}
        onChange={(text) => onChange(text, null)}
        onSelect={(o) => onChange(o.label, o.id)}
        options={options}
        listLabel={DOCTORS.fieldListLabel}
        inputClassName={inputClassName}
        maxLength={maxLength}
        invalid={invalid}
        describedBy={describedBy}
        inputRef={inputRef}
      />
      {missing && <NotInDirectory ref={opener} name={name.trim()} where={where} onSave={() => setSaving(true)} />}
      {saving && access.ownerId && (
        <SaveToDirectoryDialog
          ownerId={access.ownerId}
          initialName={name.trim()}
          opener={opener}
          onClose={() => setSaving(false)}
          onSaved={(doctor) => {
            setSaving(false)
            focusChange.current = true
            onChange(doctor.name, doctor.id)
          }}
        />
      )}
    </>
  )
}
