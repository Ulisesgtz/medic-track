import type { ReactNode } from 'react'
import type { SubjectRef } from '../../shared/subject'
import { DocTypeChips } from './DocTypeChips'
import { FileAttachments } from './FileAttachments'
import type { FileUploads } from './useFileUploads'
import { LinkFields } from './LinkFields'
import type { FormErrors, FormValues } from './documentForm'
import { DOCS } from './documentText'

interface DocumentFormFieldsProps {
  subject: SubjectRef
  values: FormValues
  errors: FormErrors
  onChange: (patch: Partial<FormValues>) => void
  /** Updates the files from the previous ones (two uploads that end together keep both). */
  onFiles: (update: (files: FormValues['files']) => FormValues['files']) => void
  today: string
  birthDate?: string
  /** The plan does not allow adding a file or a link: the add buttons open the notice instead. */
  onBlocked?: () => void
  /** A save is in flight: nothing can change until it answers (a file finishing later would be left out of what was sent). */
  disabled?: boolean
  /** The uploads of the form, owned by the page. */
  uploads: FileUploads
}

const label = 'text-[13px] leading-[normal] font-bold text-ink'
const input =
  'min-h-12 w-full min-w-0 rounded-[14px] border-[1.5px] bg-surface px-3.5 text-[16px] font-medium text-ink placeholder:text-placeholder focus:border-2 focus:border-ink focus:outline-none'
const rule = 'h-px bg-hint-edge'

function ErrorLine({ id, text }: { id: string; text: string | undefined }) {
  if (!text) return null
  return (
    <p
      id={id}
      role="alert"
      tabIndex={-1}
      className="flex items-start gap-1.5 text-[14px] leading-[1.4] font-semibold text-error focus:outline-none"
    >
      <span
        aria-hidden="true"
        className="mt-px flex size-[18px] flex-none items-center justify-center rounded-full bg-error text-[12px] font-black text-on-error"
      >
        !
      </span>
      {text}
    </p>
  )
}

function Field({
  htmlFor,
  text,
  optional,
  required,
  children,
}: {
  htmlFor?: string
  text: string
  optional?: boolean
  required?: boolean
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className={label}>
        {text}
        {optional && <span className="font-semibold text-muted"> {DOCS.optional}</span>}
        {required && <span className="font-semibold text-muted"> {DOCS.required}</span>}
      </label>
      {children}
    </div>
  )
}

/**
 * The fields of «Agregar documento» in the order of the design (specs/103): title, type, date, place, note, files and links. Each
 * error is red, 14 semibold, with `role="alert"`, under its own field. What the family writes is kept as written.
 */
export function DocumentFormFields({
  subject,
  values,
  errors,
  onChange,
  onFiles,
  today,
  birthDate,
  onBlocked,
  uploads,
  disabled = false,
}: DocumentFormFieldsProps) {
  return (
    <fieldset disabled={disabled} className="m-0 flex min-w-0 flex-col gap-5 border-0 p-0">
      {errors.general && <ErrorLine id="doc-general" text={errors.general} />}
      <Field htmlFor="doc-title" text={DOCS.labelTitle} required>
        <input
          id="doc-title"
          type="text"
          value={values.title}
          placeholder="Biometría hemática"
          maxLength={120}
          onChange={(e) => onChange({ title: e.target.value })}
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={errors.title ? 'doc-title-error' : undefined}
          className={`${input} ${errors.title ? 'border-error' : 'border-field-edge'}`}
        />
        <ErrorLine id="doc-title-error" text={errors.title} />
      </Field>
      <div role="group" aria-labelledby="doc-type-label" className="flex flex-col gap-2">
        <span id="doc-type-label" className={label}>
          Tipo <span className="font-semibold text-muted">{DOCS.required}</span>
        </span>
        <DocTypeChips
          value={values.type}
          onChange={(type) => onChange({ type })}
          invalid={!!errors.type}
          describedBy={errors.type ? 'doc-type-error' : undefined}
        />
        <ErrorLine id="doc-type-error" text={errors.type} />
      </div>
      <Field htmlFor="doc-date" text={DOCS.labelDate} required>
        <input
          id="doc-date"
          type="date"
          value={values.studyDate}
          min={birthDate}
          max={today}
          onChange={(e) => onChange({ studyDate: e.target.value })}
          aria-invalid={errors.studyDate ? true : undefined}
          aria-describedby={errors.studyDate ? 'doc-date-error' : undefined}
          className={`${input} appearance-none ${errors.studyDate ? 'border-error' : 'border-field-edge'}`}
        />
        <ErrorLine id="doc-date-error" text={errors.studyDate} />
      </Field>
      <Field htmlFor="doc-place" text={DOCS.labelPlace} optional>
        <input
          id="doc-place"
          type="text"
          placeholder="Laboratorio Aurora"
          value={values.place}
          maxLength={160}
          onChange={(e) => onChange({ place: e.target.value })}
          className={`${input} border-field-edge`}
        />
      </Field>
      <Field htmlFor="doc-note" text={DOCS.labelNote} optional>
        <textarea
          id="doc-note"
          rows={3}
          value={values.note}
          maxLength={500}
          onChange={(e) => onChange({ note: e.target.value })}
          className="min-h-[84px] w-full min-w-0 resize-none rounded-[14px] border-[1.5px] border-field-edge bg-surface px-3.5 py-3 text-[16px] leading-normal text-ink focus:border-2 focus:border-ink focus:outline-none"
        />
      </Field>
      <div className={rule} />
      <FileAttachments
        subject={subject}
        files={values.files}
        onChange={onFiles}
        error={errors.attachments}
        errorId="doc-attachments-error"
        onBlocked={onBlocked}
        uploads={uploads}
      />
      <div className={rule} />
      <LinkFields
        links={values.links}
        onChange={(links) => onChange({ links })}
        errors={errors.links}
        onBlocked={onBlocked}
      />
    </fieldset>
  )
}
