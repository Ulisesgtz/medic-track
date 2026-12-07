import { describe, expect, it } from 'vitest'
import {
  DOCS,
  LINK_NOTICE,
  TYPE_NAMES,
  TYPE_ORDER,
  addedLine,
  attachmentsLine,
  correctedLine,
  countOf,
  countLine,
  fileKindLine,
  formatSize,
  typeDateLine,
} from './documentText'

// Principio I (FR-019): the app stores and opens; it never judges a study. The one exception is the notice of the links, which
// says what PediTrack does NOT do («no revisa su contenido», deviation 6).
const FORBIDDEN = [
  'normal',
  'alterad',
  'revis',
  'urgente',
  'resultado',
  'riesgo',
  'anormal',
  'preocup',
]

function everySentence(): string[] {
  const out: string[] = []
  for (const value of Object.values(DOCS)) {
    if (typeof value === 'string') out.push(value)
    else
      out.push(
        ...[
          (value as (...a: never[]) => string)('Mateo' as never, '3 oct 2026' as never),
          (value as (...a: never[]) => string)(5 as never),
        ],
      )
  }
  out.push(...Object.values(TYPE_NAMES))
  out.push(
    addedLine('2026-10-04T15:00:00Z', 'Ana'),
    correctedLine('2026-12-08T15:00:00Z', null),
    fileKindLine('pdf', 626688),
    attachmentsLine(2, 1),
  )
  return out
}

describe('the documents wording', () => {
  it('never judges, scares or advises, except in the fixed notice of the links', () => {
    for (const sentence of everySentence()) {
      if (sentence === LINK_NOTICE) continue
      const lower = sentence.toLowerCase()
      for (const word of FORBIDDEN)
        expect(lower, `«${sentence}» uses «${word}»`).not.toContain(word)
    }
  })

  it('has the exact notice of the links, the only place that says «revisa»', () => {
    expect(LINK_NOTICE).toBe(
      'La liga se abre en el sitio de quien te la dio; PediTrack no revisa su contenido.',
    )
    expect(DOCS.linkNotice).toBe(LINK_NOTICE)
    const others = everySentence().filter(
      (s) => s !== LINK_NOTICE && s.toLowerCase().includes('revis'),
    )
    expect(others).toEqual([])
  })

  it('has the six types in order with their names', () => {
    expect(TYPE_ORDER).toEqual([
      'lab_test',
      'imaging',
      'insurance',
      'certificate',
      'medical_summary',
      'other',
    ])
    expect(TYPE_ORDER.map((t) => TYPE_NAMES[t])).toEqual([
      'Análisis de laboratorio',
      'Estudio de imagen',
      'Póliza o seguro',
      'Certificado o constancia',
      'Indicaciones o resumen médico',
      'Otro',
    ])
  })

  it('writes the fixed sentences of the contract', () => {
    expect(DOCS.emptyText('Mateo')).toContain('los estudios y papeles de Mateo')
    expect(DOCS.domain('imagenes.hospital.example')).toBe('Se abre en: imagenes.hospital.example')
    expect(DOCS.dateFuture('7 dic 2026')).toBe(
      'La fecha no puede ser posterior a hoy (7 dic 2026).',
    )
    expect(DOCS.dateBeforeBirth('Mateo', '3 ene 2020')).toBe(
      'La fecha es anterior al nacimiento de Mateo (3 ene 2020).',
    )
    expect(DOCS.saveFailed).toBe('No se pudo guardar. Intenta de nuevo.')
    expect(DOCS.seeAll(12)).toBe('Ver todos (12)')
    expect(DOCS.deleteBody).toBe('Se eliminará con sus archivos y ligas. No se puede deshacer.')
  })
})

describe('the formats', () => {
  it('writes sizes as the mock does', () => {
    expect(formatSize(1468006)).toBe('1.4 MB')
    expect(formatSize(626688)).toBe('612 KB')
    expect(formatSize(10 * 1024 * 1024)).toBe('10.0 MB')
    expect(formatSize(10)).toBe('1 KB')
    expect(fileKindLine('jpeg', 1468006)).toBe('Foto · 1.4 MB')
    expect(fileKindLine('pdf', 626688)).toBe('PDF · 612 KB')
  })

  it('counts attachments in singular and plural', () => {
    expect(attachmentsLine(1, 1)).toBe('1 archivo · 1 liga')
    expect(attachmentsLine(3, 0)).toBe('3 archivos')
    expect(attachmentsLine(0, 2)).toBe('2 ligas')
    expect(attachmentsLine(0, 0)).toBe('')
    expect(countLine(1)).toBe('1 documento')
    expect(countLine(12)).toBe('12 documentos')
    expect(countOf(2, 10)).toBe('2 de 10')
  })

  it('writes the type and the date, and who added and corrected it', () => {
    expect(typeDateLine('lab_test', '2026-10-03')).toBe('Análisis de laboratorio · 3 oct 2026')
    const at = new Date(2026, 9, 4, 12).toISOString()
    expect(addedLine(at, 'Ana')).toBe('Agregado el 4 oct por Ana')
    expect(addedLine(at, null)).toBe('Agregado el 4 oct')
    expect(correctedLine(new Date(2026, 11, 8, 12).toISOString(), 'Ana')).toBe(
      'Corregido el 8 dic por Ana',
    )
  })
})
