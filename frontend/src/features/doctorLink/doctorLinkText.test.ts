import { describe, expect, it } from 'vitest'
import { DL } from './doctorLinkText'

// Principio I: the app records, never interprets. Same list as the record's texts plus the words of a reading of a value.
const FORBIDDEN = /riesgo|peligro|grave|urgente|sin alergias|sin padecimientos|alerta|cuidado|debes|recomend|normal|alto|bajo|atrasad/i

function sentences(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (typeof value === 'function') {
    const call = value as (...args: unknown[]) => unknown
    return [call('Ana', '9 dic'), call(5), call('9 dic', '3 años')].filter((x): x is string => typeof x === 'string')
  }
  if (value && typeof value === 'object') return Object.values(value).flatMap(sentences)
  return []
}

describe('doctorLinkText', () => {
  it('never judges, advises or reads a value (Principio I)', () => {
    const all = sentences(DL)
    expect(all.length).toBeGreaterThan(60)
    for (const text of all) expect(text, text).not.toMatch(FORBIDDEN)
  })

  it('has the fixed sentences of the contract', () => {
    expect(DL.empty).toBe('Aún no hay ligas para el médico.')
    expect(DL.created.onlyNow).toBe('Esta liga solo se muestra ahora. Si la pierdes, corta esta y crea otra.')
    expect(DL.form.needSection).toBe('Elige al menos una sección.')
    expect(DL.viewer.unavailableTitle).toBe('Esta liga ya no está disponible.')
    expect(DL.viewer.unavailableText).toBe('Pide a la familia una liga nueva.')
    expect(DL.viewer.unset).toBe('Sin anotar')
    expect(DL.viewer.empty).toBe('Sin registros')
    expect(DL.viewer.offline).toBe('No hay conexión.')
    expect(DL.viewer.footer).toBe('PediTrack · Bitácora médica infantil. Esta información la registró la familia; PediTrack no la interpreta.')
    expect(DL.list.cutTitle).toBe('¿Cortar esta liga? El médico ya no podrá abrirla.')
  })

  it('says a treatment ended as text, with its day, and a schedule without reading it', () => {
    expect(DL.viewer.consultation.treatmentEnded('14 mar 2025')).toBe('Tratamiento finalizado el 14 mar 2025')
    expect(`${DL.viewer.consultation.every(6)}, ${DL.viewer.consultation.days(7)}`).toBe('cada 6 h, 7 días')
    expect(DL.viewer.consultation.medications(7)).toBe('Medicamentos · 7')
    expect(DL.viewer.consultation.medications(0)).toBe('Medicamentos')
    expect(DL.viewer.vaccination.doseNumber(2)).toBe('2.ª dosis')
  })

  it('words who made a link and when it ends', () => {
    expect(DL.list.createdBy('Ana', '9 dic')).toBe('Creada por Ana el 9 dic')
    expect(DL.list.createdBy(null, '9 dic')).toBe('Creada por alguien de la familia el 9 dic')
    expect(DL.list.expires('16 dic, 11:00')).toBe('Vence el 16 dic, 11:00')
  })
})
