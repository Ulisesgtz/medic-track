import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@clerk/react'
import { subjectKey, type SubjectRef } from '../../shared/subject'
import { createDocument, deleteDocument, deleteUpload, fetchDocument, fetchDocuments, updateDocument } from './api'
import type { CreateDocumentInput, UpdateDocumentInput } from './types'

/** Asked again every minute, like the rest of the app, so what another person saved shows up. */
export const DOCUMENTS_REFETCH_MS = 60_000

export const documentsKey = (subject: SubjectRef) => ['documents', subjectKey(subject)] as const
export const documentKey = (subject: SubjectRef, id: string) => [...documentsKey(subject), 'one', id] as const

export function useDocuments(subject: SubjectRef, enabled = true) {
  const { getToken } = useAuth()
  return useQuery({
    queryKey: [...documentsKey(subject), 'list'],
    queryFn: async () => fetchDocuments(subject, await getToken()),
    enabled,
    retry: false,
    refetchInterval: DOCUMENTS_REFETCH_MS,
  })
}

export function useDocument(subject: SubjectRef, id: string, enabled = true) {
  const { getToken } = useAuth()
  return useQuery({
    queryKey: documentKey(subject, id),
    queryFn: async () => fetchDocument(subject, id, await getToken()),
    enabled,
    retry: false,
    refetchInterval: DOCUMENTS_REFETCH_MS,
  })
}

function useRefresh(subject: SubjectRef) {
  const queryClient = useQueryClient()
  return () => void queryClient.invalidateQueries({ queryKey: documentsKey(subject) })
}

export function useCreateDocument(subject: SubjectRef) {
  const { getToken } = useAuth()
  const refresh = useRefresh(subject)
  return useMutation({
    mutationFn: async (input: CreateDocumentInput) => createDocument(subject, input, await getToken()),
    onSuccess: refresh,
  })
}

export function useUpdateDocument(subject: SubjectRef, id: string) {
  const { getToken } = useAuth()
  const refresh = useRefresh(subject)
  return useMutation({
    mutationFn: async (input: UpdateDocumentInput) => updateDocument(subject, id, input, await getToken()),
    onSuccess: refresh,
  })
}

export function useDeleteDocument(subject: SubjectRef) {
  const { getToken } = useAuth()
  const queryClient = useQueryClient()
  const refresh = useRefresh(subject)
  return useMutation({
    mutationFn: async (id: string) => deleteDocument(subject, id, await getToken()),
    onSuccess: (_data, id) => {
      queryClient.removeQueries({ queryKey: documentKey(subject, id) })
      refresh()
    },
  })
}

export function useDeleteUpload(subject: SubjectRef) {
  const { getToken } = useAuth()
  return useMutation({ mutationFn: async (uploadId: string) => deleteUpload(subject, uploadId, await getToken()) })
}
