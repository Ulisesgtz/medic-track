import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@clerk/react'
import { subjectKey, type SubjectRef } from '../../shared/subject'
import { createEntry, deleteEntry, fetchIllnessChart, fetchIllnessLog, updateEntry } from './api'
import type { IllnessInput } from './types'

/** The log is asked again every minute, like the rest of the app, so what another person wrote shows up (SC-003). */
export const ILLNESS_LOG_REFETCH_MS = 60_000

export const illnessLogKey = (subject: SubjectRef) => ['illness-log', subjectKey(subject)] as const

/** The whole list, a page at a time («Cargar más»); `consultationId` keeps only the entries linked to that consultation. */
export function useIllnessLog(subject: SubjectRef, consultationId?: string, enabled = true) {
  const { getToken } = useAuth()
  return useInfiniteQuery({
    queryKey: [...illnessLogKey(subject), 'list', consultationId ?? 'all'],
    queryFn: async ({ pageParam }) => fetchIllnessLog(subject, { before: pageParam || undefined, consultationId }, await getToken()),
    initialPageParam: '',
    enabled,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: false,
    refetchInterval: ILLNESS_LOG_REFETCH_MS,
  })
}

/** The few most recent entries, for the child's detail. */
export function useRecentIllnessLog(subject: SubjectRef, limit = 3) {
  const { getToken } = useAuth()
  return useQuery({
    queryKey: [...illnessLogKey(subject), 'recent', limit],
    queryFn: async () => fetchIllnessLog(subject, { limit }, await getToken()),
    retry: false,
    refetchInterval: ILLNESS_LOG_REFETCH_MS,
  })
}

/** The chart of a period (null = every temperature). Asked only when shown; the server decides the plan again. The last answer stays while the next one comes. */
export function useIllnessChart(subject: SubjectRef, range: { from: string; to: string } | null, enabled: boolean) {
  const { getToken } = useAuth()
  return useQuery({
    queryKey: [...illnessLogKey(subject), 'chart', range?.from ?? 'all', range?.to ?? 'all'],
    queryFn: async () => fetchIllnessChart(subject, range, await getToken()),
    enabled,
    retry: false,
    placeholderData: keepPreviousData,
    refetchInterval: ILLNESS_LOG_REFETCH_MS,
  })
}

function useRefresh(subject: SubjectRef) {
  const queryClient = useQueryClient()
  return () => void queryClient.invalidateQueries({ queryKey: illnessLogKey(subject) })
}

export function useSaveEntry(subject: SubjectRef, id?: string) {
  const { getToken } = useAuth()
  const refresh = useRefresh(subject)
  return useMutation({
    mutationFn: async (input: IllnessInput) => (id ? updateEntry(subject, id, input, await getToken()) : createEntry(subject, input, await getToken())),
    onSuccess: refresh,
  })
}

export function useDeleteEntry(subject: SubjectRef) {
  const { getToken } = useAuth()
  const refresh = useRefresh(subject)
  return useMutation({
    mutationFn: async ({ id, version }: { id: string; version: number }) => deleteEntry(subject, id, version, await getToken()),
    onSuccess: refresh,
  })
}
