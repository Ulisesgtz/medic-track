import { describe, expect, it } from 'vitest'
import { AS_NEEDED } from './asNeededText'

// Principio I: the app registers when a medication was given and never says when the next one could be, how many are allowed
// or whether it is time (specs/095 contracts/ui.md, «Redacción prohibida»).
const FORBIDDEN = ['próxima', 'próximo', 'siguiente toma', 'ya puedes', 'puedes dar', 'máximo', 'faltan', 'demasiado', 'alerta', 'peligro', 'urgente', 'recomend', 'debes', 'deberías']

function everySentence(): string[] {
  const out: string[] = []
  for (const value of Object.values(AS_NEEDED)) {
    if (typeof value === 'string') out.push(value)
    else {
      const fn = value as (...args: never[]) => string
      out.push((fn as (a: number, b: number) => string)(1, 1), (fn as (a: number, b: number) => string)(3, 3), (fn as (a: string, b: number) => string)('9 dic', 4))
    }
  }
  return out
}

describe('the as-needed wording', () => {
  it('never says when the next one could be, how many are allowed or whether it is time', () => {
    for (const sentence of everySentence()) {
      const lower = sentence.toLowerCase()
      for (const word of FORBIDDEN) {
        // The 500-dose ceiling is a limit of the registry, not a dosing rule: it is the one sentence allowed to say «máximo».
        if (word === 'máximo' && sentence === AS_NEEDED.errLimit) continue
        expect(lower, `«${sentence}» uses «${word}»`).not.toContain(word)
      }
    }
  })

  it('says the sentences of the contract', () => {
    expect(AS_NEEDED.badge).toBe('En caso de')
    expect(AS_NEEDED.scheduledOption).toBe('Con horario')
    expect(AS_NEEDED.errIndication).toBe('Escribe cuándo se da, como lo indicó el médico.')
    expect(AS_NEEDED.kindFixed).toBe('El tipo no se cambia una vez guardado.')
    expect(AS_NEEDED.noneYet).toBe('Aún no hay tomas registradas.')
    expect(AS_NEEDED.record).toBe('Registrar toma')
    expect(AS_NEEDED.needsConnection).toBe('Registrar una toma necesita conexión.')
    expect(AS_NEEDED.recentTitle('Luis', '03:10')).toBe('Luis registró una toma a las 03:10. ¿Registrar otra?')
    expect(AS_NEEDED.endedLine('9 dic', 4)).toBe('Ya no se usa desde el 9 dic · 4 tomas registradas')
    expect(AS_NEEDED.endedLine('9 dic', 1)).toBe('Ya no se usa desde el 9 dic · 1 toma registrada')
  })
})
