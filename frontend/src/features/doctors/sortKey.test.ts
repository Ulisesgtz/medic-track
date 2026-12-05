import { describe, expect, it } from 'vitest'
import { SEARCH_FROM, filterDoctors, fold, sortDoctors, sortKey } from './sortKey'

// The same table lives in backend/internal/doctors/sortkey_test.go: the server and the phone must order alike.
const sortKeyCases: [string, string][] = [
  ['Dra. Laura Méndez', 'laura mendez'],
  ['Dr. Pérez', 'perez'],
  ['dr Pérez', 'perez'],
  ['DRA Ñandú', 'nandu'],
  ['Drake Ramírez', 'drake ramirez'],
  ['Doctor Lima', 'doctor lima'],
  ['  Dr.   Ávila ', 'avila'],
  ['Dr.', 'dr.'],
  ['Ángeles', 'angeles'],
  ['Álvarez', 'alvarez'], // the accent written as a combining mark, which the server accepts
  ['Dra. Muñoz', 'munoz'],
]

describe('sortKey', () => {
  it.each(sortKeyCases)('%s sorts as %s', (name, want) => {
    expect(sortKey(name)).toBe(want)
  })

  it('folds accents and case for the search', () => {
    expect(fold('Psicóloga INFANTIL')).toBe('psicologa infantil')
  })
})

describe('sortDoctors', () => {
  it('ignores the title and breaks ties by the whole name and the id, like the server', () => {
    const list = [
      { id: '2', name: 'Dr. Pérez' },
      { id: '1', name: 'Dr. Pérez' },
      { id: '3', name: 'Dra. Álvarez' },
      { id: '4', name: 'Dr Perez' },
      { id: '5', name: 'Zamora' },
      { id: '6', name: 'Béjar' },
    ]
    const sorted = sortDoctors(list)
    expect(sorted.map((d) => d.name)).toEqual(['Dra. Álvarez', 'Béjar', 'Dr Perez', 'Dr. Pérez', 'Dr. Pérez', 'Zamora'])
    expect(sorted[3].id).toBe('1')
    expect(sorted[4].id).toBe('2')
    expect(list[0].id).toBe('2')
    expect(sortDoctors([{ id: '9', name: 'Zamora' }, { id: '9', name: 'Zamora' }, { id: '8', name: 'Zamora' }]).map((d) => d.id)).toEqual(['8', '9', '9'])
  })
})

describe('filterDoctors', () => {
  const list = [
    { name: 'Dra. Laura Méndez', specialty: 'Pediatra' },
    { name: 'Dr. Pablo Reyes', specialty: 'Cardiólogo' },
    { name: 'Dr. Paz', specialty: null },
  ]

  it('finds by name or specialty without accents or case, and gives everything back with nothing typed', () => {
    expect(filterDoctors(list, '')).toBe(list)
    expect(filterDoctors(list, '  ')).toBe(list)
    expect(filterDoctors(list, 'MENDEZ').map((d) => d.name)).toEqual(['Dra. Laura Méndez'])
    expect(filterDoctors(list, 'cardiologo').map((d) => d.name)).toEqual(['Dr. Pablo Reyes'])
    expect(filterDoctors(list, 'pa').map((d) => d.name)).toEqual(['Dr. Pablo Reyes', 'Dr. Paz'])
    expect(filterDoctors(list, 'zzz')).toEqual([])
  })

  it('the search starts with nine doctors', () => {
    expect(SEARCH_FROM).toBe(9)
  })
})
