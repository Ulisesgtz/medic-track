import { valuesOfDetail, type AttachedFile, type FormValues, type LinkValue } from './documentForm'
import type { DocumentDetail } from './types'

const TEXT_FIELDS = ['title', 'type', 'studyDate', 'place', 'note'] as const

/**
 * The form after somebody else saved the document (specs/103, D6): what this person typed stays and the attachments are made to match
 * the saved revision, so the next save (on top of its version) neither brings back what the other person removed nor drops what they added.
 *  - texts: the ones typed here stay; the ones left as they were take the saved value;
 *  - files: the saved ones (minus the ones this person took out) followed by the ones uploaded here and not saved yet;
 *  - links: the saved ones by id (minus the ones this person took out; a link edited here keeps its edit) followed by the new ones typed here.
 * `base` is the form as it was when it was last in step with the server.
 */
export function reconcileWithSaved(current: FormValues, base: FormValues, saved: DocumentDetail): FormValues {
  const fresh = valuesOfDetail(saved)
  const next: FormValues = { ...fresh }
  for (const f of TEXT_FIELDS) {
    if (current[f] !== base[f]) Object.assign(next, { [f]: current[f] })
  }
  next.files = reconcileFiles(current.files, base.files, fresh.files)
  next.links = reconcileLinks(current.links, base.links, fresh.links)
  return next
}

function reconcileFiles(current: AttachedFile[], base: AttachedFile[], saved: AttachedFile[]): AttachedFile[] {
  const kept = new Set(current.flatMap((f) => (f.fileId ? [f.fileId] : [])))
  const removed = new Set(base.flatMap((f) => (f.fileId && !kept.has(f.fileId) ? [f.fileId] : [])))
  return [...saved.filter((f) => !removed.has(f.fileId!)), ...current.filter((f) => !f.fileId)]
}

function reconcileLinks(current: LinkValue[], base: LinkValue[], saved: LinkValue[]): LinkValue[] {
  const mine = new Map(current.flatMap((l) => (l.id ? [[l.id, l] as const] : [])))
  const was = new Map(base.flatMap((l) => (l.id ? [[l.id, l] as const] : [])))
  const edited = (id: string) => {
    const m = mine.get(id)
    const b = was.get(id)
    return !!m && !!b && (m.url !== b.url || m.name !== b.name)
  }
  const kept = saved
    .filter((l) => mine.has(l.id!) || !was.has(l.id!))
    .map((l) => (edited(l.id!) ? mine.get(l.id!)! : l))
  return [...kept, ...current.filter((l) => !l.id)]
}
