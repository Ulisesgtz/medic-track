import type { RefObject } from 'react'
import { formatDateShortNoPad } from '../../shared/date'
import { ReadOnlyDialog } from '../../shared/ui/ReadOnlyDialog'
import { FileTile, LinkTile } from './FileTile'
import { DOCS, TYPE_NAMES, addedLine, correctedLine, fileKindLine } from './documentText'
import type { DocumentDetail } from './types'

function Line({ label, children }: { label: string; children: string }) {
  return (
    <div className="flex flex-col gap-px">
      <span className="text-[13px] leading-[normal] font-bold text-ink">{label}</span>
      <span className="text-[16px] leading-normal break-words whitespace-pre-line text-body">{children}</span>
    </div>
  )
}

/**
 * «Ver la versión nueva» (specs/103, D6): the document as somebody else saved it, read-only — every field, its files and its links —
 * in a window of its own, so the form behind keeps what was typed. It only shows what was kept; it never reads a file.
 */
export function DocumentVersionDialog({
  doc,
  variant,
  opener,
  onClose,
}: {
  doc: DocumentDetail
  variant: 'phone' | 'desktop'
  opener: RefObject<HTMLElement | null>
  onClose: () => void
}) {
  const authorship = [addedLine(doc.createdAt, doc.createdBy), doc.corrected ? correctedLine(doc.corrected.at, doc.corrected.by) : null]
    .filter(Boolean)
    .join(' · ')
  return (
    <ReadOnlyDialog title={DOCS.savedVersionTitle} ariaLabel={DOCS.conflictAction} closeLabel={DOCS.close} variant={variant} opener={opener} onClose={onClose}>
      <Line label={DOCS.labelTitle}>{doc.title}</Line>
      <Line label={DOCS.labelType}>{TYPE_NAMES[doc.type]}</Line>
      <Line label={DOCS.labelDate}>{formatDateShortNoPad(doc.studyDate)}</Line>
      {doc.place && <Line label={DOCS.labelPlace}>{doc.place}</Line>}
      {doc.note && <Line label={DOCS.labelNote}>{doc.note}</Line>}
      {doc.files.length + doc.links.length === 0 && <p className="text-[15px] text-body">{DOCS.noAttachmentsSaved}</p>}
      {doc.files.length > 0 && (
        <ul aria-label="Archivos guardados" className="flex flex-col gap-2.5">
          {doc.files.map((f) => (
            <li key={f.id} className="flex items-center gap-3">
              <FileTile kind={f.kind} small />
              <span className="flex min-w-0 flex-col gap-px">
                <span className="text-[15px] leading-[normal] font-extrabold break-words text-ink">{f.name}</span>
                <span className="text-[13px] leading-[normal] text-body">{fileKindLine(f.kind, f.size)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {doc.links.length > 0 && (
        <ul aria-label="Ligas guardadas" className="flex flex-col gap-2.5">
          {doc.links.map((l) => (
            <li key={l.id} className="flex items-center gap-3">
              <LinkTile small />
              <span className="flex min-w-0 flex-col gap-px">
                <span className="text-[15px] leading-[normal] font-extrabold break-words text-ink">{l.name?.trim() || l.host}</span>
                <span className="text-[13px] leading-[normal] text-body">{DOCS.domain(l.host)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <span className="text-[14px] leading-[normal] text-muted">{authorship}</span>
    </ReadOnlyDialog>
  )
}
