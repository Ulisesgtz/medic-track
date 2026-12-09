import { useAuth } from '@clerk/react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createDoctorLink } from './api'
import type { DoctorLinkInput } from './types'

/** Not in PERSISTED_ROOTS: the links' list is never kept on the phone (specs/105, D10). */
export const doctorLinksKey = (childId: string | undefined) => ['doctor-links', childId] as const

/** Makes a link; the list (US2) is asked again. The answer holds the token, which stays in memory only. */
export function useCreateDoctorLink(childId: string) {
  const { getToken } = useAuth()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: DoctorLinkInput) => createDoctorLink(childId, input, await getToken()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: doctorLinksKey(childId) }),
  })
}
