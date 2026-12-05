import { useMemo, useRef, useState } from 'react'
import { Combobox, type ComboboxOption } from '../../shared/ui/Combobox'
import { useQuery } from '@tanstack/react-query'
import type { Account } from '../home/types'
import { DOCTORS, changeDoctor, notInDirectory } from './doctorsText'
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
}

/** What the field offers for what is typed: the family's doctors by name or specialty, and whether a name is missing from the directory. */
function useSuggestions(doctors: Doctor[], typed: string) {
  return useMemo(() => {
    if (typed.trim() === '') return []
    return filterDoctors(doctors, typed)
      .slice(0, MAX_SUGGESTIONS)
      .map<ComboboxOption>((d) => ({ id: d.id, label: d.name, detail: d.specialty ?? undefined }))
  }, [doctors, typed])
}

/**
 * The «Doctor» field of a consultation and of an appointment (specs/099, mock D): free text that suggests the family's directory
 * as it is typed. Choosing one links it (the text takes its name); typing again drops the link; a name that is not in the directory
 * is kept as written and, for who can add doctors, offers «Guardar en el directorio», which creates it and leaves it chosen without
 * leaving the screen. A person without access to the directory simply has the text field.
 */
export function DoctorField({ id, name, doctorId, onChange, inputClassName, maxLength, invalid, describedBy, where }: DoctorFieldProps) {
  // Only reads the account the screen already loaded (AppShell keeps it): the field never asks for it by itself.
  const account = useQuery<Account>({ queryKey: ['accounts', 'me'], enabled: false }).data
  const access = doctorsAccess(account)
  const directory = useDoctors(access.ownerId, access.canView && (name.trim() !== '' || doctorId !== null))
  const doctors = useMemo(() => directory.data?.doctors ?? [], [directory.data])
  const options = useSuggestions(doctors, name)
  const [saving, setSaving] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)

  const chosen = doctorId ? doctors.find((d) => d.id === doctorId) : undefined
  if (doctorId && (chosen || !directory.isError)) {
    return (
      <div role="group" aria-label={DOCTORS.chosenDoctor} className="flex min-h-12 items-center justify-between gap-3 rounded-[14px] border-[1.5px] border-hint-border bg-hint px-3.5 py-2">
        <span className="flex min-w-0 flex-col">
          <span className="text-base font-extrabold text-ink [overflow-wrap:anywhere]">{name}</span>
          {chosen?.specialty && <span className="text-[14px] text-body [overflow-wrap:anywhere]">{chosen.specialty}</span>}
        </span>
        <button
          type="button"
          aria-label={changeDoctor(name)}
          onClick={() => onChange(name, null)}
          className="-my-1 min-h-11 shrink-0 cursor-pointer rounded-xl px-3 text-[14px] font-extrabold text-action hover:bg-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-action"
        >
          {DOCTORS.change}
        </button>
      </div>
    )
  }

  const missing = access.canEdit && name.trim() !== '' && options.length === 0 && !directory.isError && directory.isSuccess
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
      />
      {missing && (
        <div className="flex flex-col items-start gap-2.5 rounded-[14px] border-[1.5px] border-hint-border bg-surface p-3.5">
          <p className="text-[14px] leading-normal text-body [overflow-wrap:anywhere]">{notInDirectory(name.trim(), where)}</p>
          <button
            ref={opener}
            type="button"
            onClick={() => setSaving(true)}
            className="min-h-11 cursor-pointer rounded-xl border-2 border-action px-4 text-[14px] font-extrabold text-action transition-colors duration-200 hover:bg-hint focus:outline-none focus-visible:ring-2 focus-visible:ring-action"
          >
            {DOCTORS.saveToDirectory}
          </button>
        </div>
      )}
      {saving && access.ownerId && (
        <SaveToDirectoryDialog
          ownerId={access.ownerId}
          initialName={name.trim()}
          opener={opener}
          onClose={() => setSaving(false)}
          onSaved={(doctor) => {
            setSaving(false)
            onChange(doctor.name, doctor.id)
          }}
        />
      )}
    </>
  )
}
