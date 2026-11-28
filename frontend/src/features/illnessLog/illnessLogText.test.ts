import { describe, expect, it } from 'vitest'
import { ILLNESS, SITE_NAMES, authorLine, consultationLine, correctedLine, countLine, lastLine, siteName, temperatureText } from './illnessLogText'

// Principio I: the log records and never qualifies (specs/082 FR-007). «Fiebre» is a symptom of the catalog the parent marked; the
// app itself never says it.
const FORBIDDEN = ['fiebre', 'febril', 'alta', 'altas', 'alto', 'baja', 'bajas', 'normal', 'riesgo', 'preocup', 'promedio', 'deberías', 'debes', 'recomend', 'grave', 'peligro', 'urgente']

function everySentence(): string[] {
  const out: string[] = []
  for (const value of Object.values(ILLNESS)) {
    if (typeof value === 'string') out.push(value)
    else if (typeof value === 'function') {
      out.push((value as (x: never) => string)('Mateo' as never))
      out.push((value as (x: never) => string)(5 as never))
    }
  }
  out.push(...Object.values(SITE_NAMES))
  out.push(temperatureText(38.5), authorLine('Ana'), correctedLine('2026-12-03T10:00:00Z', -360, 'Luis'), consultationLine({ doctorName: 'Dra. Pérez', date: '2026-12-02' }), countLine(0), countLine(1), countLine(3), lastLine('38.5 °C'))
  return out
}

describe('the illness log wording', () => {
  it('never judges a value, scares or advises', () => {
    for (const sentence of everySentence()) {
      const lower = sentence.toLowerCase()
      for (const word of FORBIDDEN) {
        const pattern = new RegExp(`(?<![\\p{L}])${word}(?![\\p{L}])|^${word}`, 'u')
        expect(lower, `«${sentence}» uses «${word}»`).not.toMatch(pattern)
      }
    }
  })

  it('formats what was written the way it was written', () => {
    expect(temperatureText(38.5)).toBe('38.5 °C')
    expect(temperatureText(38)).toBe('38.0 °C')
    expect(siteName('axillary')).toBe('Axilar')
    expect(siteName('ear')).toBe('Oído')
    expect(authorLine('Ana')).toBe('por Ana')
    expect(authorLine(null)).toBe('')
    expect(correctedLine('2026-12-03T10:00:00Z', -360, 'Luis')).toBe('Corregida el 3 dic por Luis')
    expect(correctedLine('2026-12-03T03:00:00Z', -360, null)).toBe('Corregida el 2 dic')
    expect(consultationLine({ doctorName: 'Dra. Pérez', date: '2026-12-02' })).toBe('Consulta con Dra. Pérez · 2 dic')
    expect(countLine(1)).toBe('1 anotación')
    expect(countLine(4)).toBe('4 anotaciones')
    expect(lastLine('38.5 °C')).toBe('Última: 38.5 °C')
  })

  it('says the fixed phrase and the contract’s error texts', () => {
    expect(ILLNESS.fixed).toBe('Lo anotado es lo que la familia escribió y no sustituye la opinión de su médico.')
    expect(ILLNESS.errNothing).toBe('Anota la temperatura, un síntoma o una nota.')
    expect(ILLNESS.errBirth('Mateo')).toBe('La fecha no puede ser anterior al nacimiento de Mateo.')
    expect(ILLNESS.empty).toBe('Todavía no hay anotaciones.')
  })
})
