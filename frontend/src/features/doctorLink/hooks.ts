import { useAuth } from '@clerk/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createDoctorLink, listDoctorLinks, revokeDoctorLink } from './api'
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

/** The child's links (the family's list). Never kept on the phone: asked again every time. */
export function useDoctorLinks(childId: string | undefined) {
  const { getToken } = useAuth()
  return useQuery({
    queryKey: doctorLinksKey(childId),
    queryFn: async () => listDoctorLinks(childId as string, await getToken()),
    enabled: !!childId,
    retry: false,
  })
}

/** Cuts a link; the list is asked again (a link already expired is also asked again: it moved to «Anteriores»). */
export function useRevokeDoctorLink(childId: string) {
  const { getToken } = useAuth()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (linkId: string) => revokeDoctorLink(childId, linkId, await getToken()),
    onSettled: () => queryClient.invalidateQueries({ queryKey: doctorLinksKey(childId) }),
  })
}
