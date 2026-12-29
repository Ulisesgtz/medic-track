import { useQuery } from '@tanstack/react-query'
import { fetchCurrent, fetchDocument, type LegalDocumentName } from './api'

export const useLegalCurrent = () => useQuery({ queryKey: ['legal', 'current'], queryFn: fetchCurrent, retry: false })

export const useLegalDocument = (name: LegalDocumentName) =>
  useQuery({ queryKey: ['legal', 'document', name], queryFn: () => fetchDocument(name), retry: false })
