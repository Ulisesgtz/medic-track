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
    expect(DL.list.cutTitle).toBe('¿Cortar esta liga? El médico ya no podrá abrirla.')
  })

  it('words who made a link and when it ends', () => {
    expect(DL.list.createdBy('Ana', '9 dic')).toBe('Creada por Ana el 9 dic')
    expect(DL.list.createdBy(null, '9 dic')).toBe('Creada por alguien de la familia el 9 dic')
    expect(DL.list.expires('16 dic, 11:00')).toBe('Vence el 16 dic, 11:00')
  })
})
