import { describe, expect, it } from 'vitest'
import { DOCTORS, addedBy, countLabel, fromNamesLink, noResults, phoneFieldLabel, phoneTitle, searchInMaps } from './doctorsText'

// Principio I: the directory only keeps what the family wrote. No sentence rates, recommends or advises.
const FORBIDDEN = [/mejor/i, /recomend/i, /favorit/i, /estrella/i, /calific/i, /\btop\b/i, /\bdebes\b/i, /\bdeber[íi]as\b/i, /confiable/i, /excelente/i]

describe('doctorsText', () => {
  const sentences = [
    ...Object.values(DOCTORS),
    countLabel(1),
    countLabel(4),
    noResults('cardio'),
    fromNamesLink(1),
    fromNamesLink(5),
    phoneTitle('Consultorio'),
    phoneTitle(null),
    phoneFieldLabel(0),
    phoneFieldLabel(1),
    addedBy('Ana'),
    addedBy(null),
    searchInMaps('Dra. Laura Méndez'),
  ]

  it('never rates, recommends or advises', () => {
    for (const s of sentences) for (const word of FORBIDDEN) expect(s, s).not.toMatch(word)
  })

  it('builds the counts and the search messages like the design', () => {
    expect(countLabel(1)).toBe('1 doctor')
    expect(countLabel(4)).toBe('4 doctores')
    expect(noResults('cardio')).toBe('No hay doctores con «cardio»')
    expect(fromNamesLink(5)).toBe('Agregar desde tus consultas · 5 nombres')
    expect(fromNamesLink(1)).toBe('Agregar desde tus consultas · 1 nombre')
    expect(phoneTitle('Celular')).toBe('Teléfono · Celular')
    expect(phoneTitle(null)).toBe('Teléfono')
    expect(phoneFieldLabel(1)).toBe('Teléfono 2')
    expect(addedBy('Ana')).toBe('Agregado por Ana')
    expect(addedBy(null)).toBe('Agregado')
    expect(searchInMaps('Hospital Ángeles')).toBe('Buscar «Hospital Ángeles» en Google Maps')
  })

  it('keeps the design’s fixed sentences', () => {
    expect(DOCTORS.empty).toBe('Aún no hay doctores. Guarda a los de tu familia una vez y elígelos al anotar consultas y citas.')
    expect(DOCTORS.caregiverNote).toBe('Puedes ver y llamar a los doctores. Agregar y editar es de la dueña y los Tutores.')
    expect(DOCTORS.maxPhones).toBe('Son 2 teléfonos, el máximo.')
  })
})
