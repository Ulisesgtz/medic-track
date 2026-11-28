import type { MouseEvent, ReactNode, RefObject } from 'react'
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog'
import { StickyActionBar } from '../../shared/ui/StickyActionBar'
import { pageHeaderButton } from '../../shared/ui/pageHeaderButton'
import { EntryRow } from './EntryRow'
import { ILLNESS } from './illnessLogText'
import type { IllnessEntry } from './types'

type Variant = 'phone' | 'desktop'

const notice = 'rounded-2xl border-[1.5px] border-hint-border bg-surface px-4 py-3.5 text-[14px] leading-normal text-body'

interface NoticesProps {
  message: string | null
  conflict: boolean
  newer: IllnessEntry | null
  onSeeNewer: () => void
}

/** The sentences above the form: a failure to save, the conflict with «Ver la versión nueva», and that version apart. */
export function EditorNotices({ message, conflict, newer, onSeeNewer }: NoticesProps) {
  return (
    <>
      {message && (
        <p role="alert" className={notice}>
          {message}
        </p>
      )}
      {conflict && (
        <div role="alert" className={`flex flex-col items-start gap-1 ${notice}`}>
          <p className="font-bold text-ink">{ILLNESS.conflict}</p>
          <button type="button" onClick={onSeeNewer} className="min-h-11 cursor-pointer text-[15px] font-extrabold text-action hover:underline">
            {ILLNESS.seeNewer}
          </button>
        </div>
      )}
      {newer && (
        <section aria-label={ILLNESS.newerTitle} className="flex flex-col gap-2">
          <h2 className="text-[13px] font-extrabold tracking-[0.08em] text-action uppercase">{ILLNESS.newerTitle}</h2>
          <ul>
            <EntryRow entry={newer} />
          </ul>
        </section>
      )}
    </>
  )
}

export function SaveButton({ saving, variant, onSave }: { saving: boolean; variant: Variant; onSave: () => void }) {
  return (
    <button type="button" disabled={saving} onClick={onSave} className={`${pageHeaderButton('primary', variant)} disabled:cursor-not-allowed disabled:opacity-60`}>
      {saving ? ILLNESS.saving : ILLNESS.save}
    </button>
  )
}

/** «Eliminar anotación»: only when correcting a saved entry. */
export function DeleteButton({ opener, onOpen }: { opener: RefObject<HTMLButtonElement | null>; onOpen: () => void }) {
  return (
    <button ref={opener} type="button" onClick={onOpen} className="inline-flex min-h-11 cursor-pointer items-center self-start text-[15px] font-extrabold text-action hover:underline">
      {ILLNESS.deleteEntry}
    </button>
  )
}

/** The web design of the form: a card with «Cancelar» and «Guardar» at its foot. */
export function DesktopCard({ children, saveButton, onCancel }: { children: ReactNode; saveButton: ReactNode; onCancel: (e: MouseEvent) => void }) {
  return (
    <section className="flex max-w-[600px] flex-col gap-5 rounded-2xl border border-line bg-surface p-7">
      {children}
      <StickyActionBar variant="desktop">
        <button type="button" onClick={onCancel} className={pageHeaderButton('secondary', 'desktop')}>
          {ILLNESS.cancel}
        </button>
        {saveButton}
      </StickyActionBar>
    </section>
  )
}

/** The phone design: the form and «Guardar» fixed at the bottom. */
export function PhoneBody({ children, saveButton }: { children: ReactNode; saveButton: ReactNode }) {
  return (
    <>
      {children}
      <StickyActionBar variant="phone">{saveButton}</StickyActionBar>
    </>
  )
}

interface DeleteDialogProps {
  busy: boolean
  error: string | null
  opener: RefObject<HTMLButtonElement | null>
  onConfirm: () => void
  onCancel: () => void
}

export function DeleteDialog({ busy, error, opener, onConfirm, onCancel }: DeleteDialogProps) {
  return (
    <ConfirmDialog
      title={ILLNESS.deleteEntry}
      body={ILLNESS.deleteBody}
      confirmLabel={ILLNESS.deleteConfirm}
      busyLabel={ILLNESS.deleting}
      tone="ink"
      busy={busy}
      error={error}
      onConfirm={onConfirm}
      onCancel={onCancel}
      opener={opener}
    />
  )
}
