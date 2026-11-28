import type { MouseEvent } from 'react'
import { RoutinePageFrame } from '../supplements/RoutineFormPage'
import { useSidebarSession } from '../home/useSidebarSession'
import { DeleteButton, DeleteDialog, DesktopCard, EditorNotices, PhoneBody, SaveButton } from './EditorParts'
import { IllnessLogForm } from './IllnessLogForm'
import { ILLNESS } from './illnessLogText'
import { useEntryEditor } from './useEntryEditor'
import type { IllnessScope } from './useIllnessScope'
import type { IllnessEntry } from './types'

interface IllnessEntryEditorProps {
  scope: IllnessScope
  /** Correcting: the saved entry. Absent = writing a new one. */
  entry?: IllnessEntry
  /** Reads the log again and answers the entry as it is saved now (for «Ver la versión nueva»). */
  reread?: () => Promise<IllnessEntry | undefined>
}

/**
 * The page of «Anotar» and «Corregir» (specs/082, contracts/ui.md): one component for both, so the form, its checks, its words and its
 * way out live in one place. Writing: the day and hour of now, nothing else filled in. Correcting: what was saved, the version it was
 * read at, «Eliminar anotación» with a neutral confirmation, and — if another person corrected it first — a notice that keeps what was
 * typed and lets the parent see the new version apart before saving on top of it. Leaving with something typed asks first.
 * The state lives in `useEntryEditor`; this only draws it, in the phone or the web design.
 */
export function IllnessEntryEditor({ scope, entry, reread }: IllnessEntryEditorProps) {
  const { isDesktop } = useSidebarSession()
  const editor = useEntryEditor(scope, entry, reread)
  const { form, conflict } = editor
  const variant = isDesktop ? 'desktop' : 'phone'

  const saveButton = <SaveButton saving={editor.saving} variant={variant} onSave={editor.submit} />
  const formBody = (
    <>
      <IllnessLogForm
        values={form.values}
        errors={form.errors}
        onChange={(p) => form.setValues((prev) => ({ ...prev, ...p }))}
        variant={variant}
        today={form.today}
        birthDate={scope.birthDate}
        personal={scope.personal}
        consultations={editor.consultations}
      />
      {entry && <DeleteButton opener={editor.deleteOpener} onOpen={() => editor.setDeleting(true)} />}
    </>
  )
  const cancel = (e: MouseEvent) => {
    form.leave(e)
    if (!e.defaultPrevented) form.navigate(form.backTo)
  }

  return (
    <RoutinePageFrame
      isDesktop={isDesktop}
      childId={scope.childId}
      backLabel={ILLNESS.backLog}
      backTo={form.backTo}
      backOnClick={form.leave}
      title={entry ? ILLNESS.editTitle : ILLNESS.addTitle}
      subtitle={scope.subtitle}
      maxWidth="max-w-[904px]"
    >
      <EditorNotices message={editor.message} conflict={conflict.conflict} newer={conflict.newer} onSeeNewer={() => void conflict.seeNewer()} />
      {isDesktop ? (
        <DesktopCard saveButton={saveButton} onCancel={cancel}>
          {formBody}
        </DesktopCard>
      ) : (
        <PhoneBody saveButton={saveButton}>{formBody}</PhoneBody>
      )}
      {editor.deleting && (
        <DeleteDialog busy={editor.removing} error={editor.deleteError} opener={editor.deleteOpener} onConfirm={editor.confirmDelete} onCancel={() => editor.setDeleting(false)} />
      )}
      {form.guard.dialog}
    </RoutinePageFrame>
  )
}
