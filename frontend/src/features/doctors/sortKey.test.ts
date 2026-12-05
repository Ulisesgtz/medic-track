import { describe, expect, it } from 'vitest'
import { fold, sortDoctors, sortKey } from './sortKey'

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
  })
})
