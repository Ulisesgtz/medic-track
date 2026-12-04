import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@clerk/react'
import { subjectKey, type SubjectRef } from '../../shared/subject'
import { deleteGiven, fetchAsNeeded, recordGiven, updateGiven, type GivenInput } from './api'

/**
 * Registering, correcting and deleting the times an «en caso de» medication was given (specs/095). After writing, the
 * consultation (its card shows «Última» and the list) and every «En caso de» block are read again. Offline, the fetch refuses
 * with an `OfflineError` before anything is sent; the dialog words it.
 */
function useRefreshAfterWrite(consultationId: string) {
  const queryClient = useQueryClient()
  return () => {
    queryClient.invalidateQueries({ queryKey: ['consultation', consultationId] })
    queryClient.invalidateQueries({ queryKey: ['as-needed'] })
  }
}

export function useRecordGiven(consultationId: string, medicationId: string) {
  const { getToken } = useAuth()
  const refresh = useRefreshAfterWrite(consultationId)
  return useMutation({
    mutationFn: async (input: GivenInput) => recordGiven(consultationId, medicationId, input, await getToken()),
    onSuccess: refresh,
  })
}

export function useUpdateGiven(consultationId: string, medicationId: string, givenId: string) {
  const { getToken } = useAuth()
  const refresh = useRefreshAfterWrite(consultationId)
  return useMutation({
    mutationFn: async (input: GivenInput) => updateGiven(consultationId, medicationId, givenId, input, await getToken()),
    onSuccess: refresh,
  })
}

export function useDeleteGiven(consultationId: string, medicationId: string, givenId: string) {
  const { getToken } = useAuth()
  const refresh = useRefreshAfterWrite(consultationId)
  return useMutation({
    mutationFn: async () => deleteGiven(consultationId, medicationId, givenId, await getToken()),
    onSuccess: refresh,
  })
}

/** The block is asked again every minute, like the rest of the app, so what another person registered shows up. */
export const AS_NEEDED_REFETCH_MS = 60_000

/** The «En caso de» medications in use of a child or a person, most recently given first. */
export function useAsNeeded(subject: SubjectRef) {
  const { getToken } = useAuth()
  return useQuery({
    queryKey: ['as-needed', subjectKey(subject)],
    queryFn: async () => fetchAsNeeded(subject, await getToken()),
    retry: false,
    refetchInterval: AS_NEEDED_REFETCH_MS,
  })
}
