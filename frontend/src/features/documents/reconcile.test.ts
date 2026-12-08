import { describe, expect, it } from 'vitest'
import { valuesOfDetail, type AttachedFile, type FormValues } from './documentForm'
import { reconcileWithSaved } from './reconcile'
import { detail } from './documents.test-utils'

const file = (id: string): { id: string; kind: 'pdf'; name: string; size: number } => ({ id, kind: 'pdf', name: `${id}.pdf`, size: 10 })
const link = (id: string, url = `https://${id}.example/x`, name: string | null = null) => ({ id, url, host: `${id}.example`, name })
const upload = (id: string): AttachedFile => ({ uploadId: id, kind: 'pdf', name: `${id}.pdf`, size: 5 })

const base = valuesOfDetail(detail({ files: [file('f1'), file('f2')], links: [link('l1'), link('l2')] }))

describe('reconcileWithSaved', () => {
  it('keeps what was typed and takes the saved value of what was not touched', () => {
    const current: FormValues = { ...base, title: 'Mi título' }
    const saved = detail({ title: 'Título de otra persona', place: 'Otro lugar', files: [file('f1'), file('f2')], links: [link('l1'), link('l2')] })
    const out = reconcileWithSaved(current, base, saved)
    expect(out.title).toBe('Mi título')
    expect(out.place).toBe('Otro lugar')
  })

  it('drops the files the other person removed and keeps the ones they added and the uploads not saved yet', () => {
    const current: FormValues = { ...base, files: [...base.files, upload('u1')] }
    const saved = detail({ files: [file('f2'), file('f3')], links: [link('l1'), link('l2')] })
    const out = reconcileWithSaved(current, base, saved)
    expect(out.files.map((f) => f.fileId ?? f.uploadId)).toEqual(['f2', 'f3', 'u1'])
  })

  it('does not bring back a file this person removed and that still exists', () => {
    const current: FormValues = { ...base, files: base.files.filter((f) => f.fileId !== 'f1') }
    const saved = detail({ files: [file('f1'), file('f2'), file('f3')], links: [link('l1'), link('l2')] })
    expect(reconcileWithSaved(current, base, saved).files.map((f) => f.fileId)).toEqual(['f2', 'f3'])
  })

  it('links: saved by id, local edits kept, removals respected, new ones appended', () => {
    const current: FormValues = {
      ...base,
      links: [
        { id: 'l1', url: 'https://l1.example/editada', name: 'Mía' },
        { url: 'https://nueva.example/a', name: '' },
      ],
    }
    // this person removed l2 and edited l1; the other person edited l2, added l3 and removed nothing else
    const saved = detail({ files: [file('f1'), file('f2')], links: [link('l1', 'https://l1.example/de-otra'), link('l2', 'https://l2.example/de-otra'), link('l3')] })
    const out = reconcileWithSaved(current, base, saved)
    expect(out.links).toEqual([
      { id: 'l1', url: 'https://l1.example/editada', name: 'Mía' },
      { id: 'l3', url: 'https://l3.example/x', name: '' },
      { url: 'https://nueva.example/a', name: '' },
    ])
  })

  it('a link edited by the other person and untouched here takes the saved edit; one removed by them is gone', () => {
    const saved = detail({ files: [file('f1'), file('f2')], links: [link('l1', 'https://l1.example/nueva')] })
    const out = reconcileWithSaved(base, base, saved)
    expect(out.links).toEqual([{ id: 'l1', url: 'https://l1.example/nueva', name: '' }])
  })
})
