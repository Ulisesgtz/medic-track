import { describe, expect, it } from 'vitest'
import { filterByType, groupByYear, typeCounts } from './listModel'
import { summary } from './documents.test-utils'

const docs = [
  summary({ id: 'a', type: 'imaging', studyDate: '2026-10-03' }),
  summary({ id: 'b', type: 'lab_test', studyDate: '2026-01-15' }),
  summary({ id: 'c', type: 'lab_test', studyDate: '2025-06-01' }),
]

describe('listModel', () => {
  it('counts by type in the order of the chips and leaves out the empty ones', () => {
    expect(typeCounts(docs)).toEqual([{ type: 'lab_test', count: 2 }, { type: 'imaging', count: 1 }])
    expect(typeCounts([])).toEqual([])
  })

  it('filters by a type or keeps everything', () => {
    expect(filterByType(docs, null)).toHaveLength(3)
    expect(filterByType(docs, 'lab_test').map((d) => d.id)).toEqual(['b', 'c'])
    expect(filterByType(docs, 'insurance')).toEqual([])
  })

  it('groups by year, the newest year first, keeping the order inside', () => {
    expect(groupByYear(docs).map((g) => [g.year, g.documents.map((d) => d.id)])).toEqual([['2026', ['a', 'b']], ['2025', ['c']]])
    expect(groupByYear([])).toEqual([])
  })
})
