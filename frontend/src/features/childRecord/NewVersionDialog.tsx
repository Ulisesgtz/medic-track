import type { RefObject } from 'react'
import { ReadOnlyDialog } from '../../shared/ui/ReadOnlyDialog'
import { RecordBody, RecordFooter } from './RecordView'
import { FORM, RECORD } from './recordText'
import type { ChildRecord } from './types'

/** «Ver la versión nueva» (state E): the record somebody else saved, read-only (the window is shared with the documents, specs/103). */
export function NewVersionDialog({
  record,
  variant,
  opener,
  onClose,
}: {
  record: ChildRecord
  variant: 'phone' | 'desktop'
  opener: RefObject<HTMLElement | null>
  onClose: () => void
}) {
  return (
    <ReadOnlyDialog title={RECORD.title} ariaLabel={FORM.seeNewVersion} closeLabel={FORM.close} variant={variant} opener={opener} onClose={onClose}>
      <RecordBody record={record} variant={variant} />
      <RecordFooter record={record} />
    </ReadOnlyDialog>
  )
}
