import { describe, expect, it } from 'vitest'
import { DOCTORS, addNameLabel, countLabel, fromNamesLink, linkConsultations, linkLimit, namedConsultations, namesCount, noResults, phoneFieldLabel, phoneTitle, removeBody, removeTitle, searchInMaps } from './doctorsText'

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
    searchInMaps('Dra. Laura Méndez'),
    linkConsultations(1),
    linkConsultations(3),
    linkLimit(500),
    namedConsultations(1, '14 nov 2025'),
    namedConsultations(3, '12 oct 2026'),
    namesCount(5),
    addNameLabel('Dr Pérez'),
    removeTitle('Dra. Laura Méndez'),
    removeBody(0, 0),
    removeBody(4, 2),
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
    expect(searchInMaps('Hospital Ángeles')).toBe('Buscar «Hospital Ángeles» en Google Maps')
  })

  it('words «agregar desde tus consultas» and the removal like the design', () => {
    expect(linkConsultations(3)).toBe('Ligar las 3 consultas con este nombre')
    expect(linkConsultations(1)).toBe('Ligar la consulta con este nombre')
    expect(linkLimit(500)).toBe('Se ligan las 500 más recientes. Las demás puedes ligarlas desde cada consulta.')
    expect(namedConsultations(3, '12 oct 2026')).toBe('3 consultas · última el 12 oct 2026')
    expect(namedConsultations(1, '14 nov 2025')).toBe('1 consulta · 14 nov 2025')
    expect(namesCount(1)).toBe('1 nombre')
    expect(namesCount(5)).toBe('5 nombres')
    expect(addNameLabel('Dr Pérez')).toBe('Agregar a Dr Pérez al directorio')
    expect(removeTitle('Dra. Laura Méndez')).toBe('¿Quitar a Dra. Laura Méndez del directorio?')
  })

  it('says in B2 what stays, with the numbers the person sees, and only the way back for 0 and 0', () => {
    const tail = 'tal como están. Solo que en ellas el nombre quedará como texto: ya no abrirá este detalle ni tendrá «Llamar». No se puede deshacer, pero puedes volver a agregarlo.'
    expect(removeBody(4, 2)).toBe(`Las 4 consultas y las 2 citas que ya tienen su nombre lo conservan ${tail}`)
    expect(removeBody(1, 0)).toBe(`La consulta que ya tiene su nombre lo conserva ${tail}`)
    expect(removeBody(0, 1)).toBe(`La cita que ya tiene su nombre lo conserva ${tail}`)
    expect(removeBody(0, 3)).toBe(`Las 3 citas que ya tienen su nombre lo conservan ${tail}`)
    expect(removeBody(2, 0)).toBe(`Las 2 consultas que ya tienen su nombre lo conservan ${tail}`)
    expect(removeBody(1, 1)).toBe(`La consulta y la cita que ya tienen su nombre lo conservan ${tail}`)
    expect(removeBody(0, 0)).toBe('No se puede deshacer, pero puedes volver a agregarlo.')
  })

  it('keeps the design’s fixed sentences', () => {
    expect(DOCTORS.empty).toBe('Aún no hay doctores. Guarda a los de tu familia una vez y elígelos al anotar consultas y citas.')
    expect(DOCTORS.caregiverNote).toBe('Puedes ver y llamar a los doctores. Agregar y editar es de la dueña y los Tutores.')
    expect(DOCTORS.maxPhones).toBe('Son 2 teléfonos, el máximo.')
  })
})
