import { TYPE_ORDER } from './documentText'
import type { DocumentSummary, DocumentType } from './types'

/** How many documents there are of each type, only the types that have any (in the order of the chips). */
export function typeCounts(docs: DocumentSummary[]): { type: DocumentType; count: number }[] {
  return TYPE_ORDER.map((type) => ({ type, count: docs.filter((d) => d.type === type).length })).filter((c) => c.count > 0)
}

/** The documents of a type, or all of them with none chosen. */
export function filterByType(docs: DocumentSummary[], type: DocumentType | null): DocumentSummary[] {
  return type === null ? docs : docs.filter((d) => d.type === type)
}

/** The documents by the year of their study date, the most recent year first, each year keeping the list's order. */
export function groupByYear(docs: DocumentSummary[]): { year: string; documents: DocumentSummary[] }[] {
  const groups = new Map<string, DocumentSummary[]>()
  for (const d of docs) {
    const year = d.studyDate.slice(0, 4)
    groups.set(year, [...(groups.get(year) ?? []), d])
  }
  return [...groups.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([year, documents]) => ({ year, documents }))
}
