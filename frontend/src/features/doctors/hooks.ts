import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@clerk/react'
import { useCurrentAccount } from '../auth/useCurrentAccount'
import { doctorsAccess } from './doctorsAccess'
import { createDoctor, deleteDoctor, fetchDoctor, fetchDoctors, fetchUnlinkedNames, updateDoctor } from './api'
import type { CreateDoctorInput, DoctorInput } from './types'

/** The family's directory (the owner's account id); nothing is asked until it is known. */
export function useDoctors(ownerId: string | undefined, enabled = true) {
  const { getToken } = useAuth()
  return useQuery({
    queryKey: ['doctors', ownerId],
    queryFn: async () => fetchDoctors(ownerId as string, await getToken()),
    enabled: enabled && !!ownerId,
  })
}

/** The names written in consultations that are not in the directory (state F); only who can add doctors asks. */
export function useUnlinkedNames(ownerId: string | undefined, enabled = true) {
  const { getToken } = useAuth()
  return useQuery({
    queryKey: ['doctor-names', ownerId],
    queryFn: async () => fetchUnlinkedNames(ownerId as string, await getToken()),
    enabled: enabled && !!ownerId,
  })
}

/**
 * One doctor's detail. The key carries the directory's owner (`['doctor', doctorId, ownerId]`) so the phone's copy is forgotten with
 * the directory when the person leaves that family (`subjectOfKey`); nothing is asked until the account says whose it is.
 */
export function useDoctor(doctorId: string | undefined) {
  const { getToken } = useAuth()
  const ownerId = doctorsAccess(useCurrentAccount().data).ownerId
  return useQuery({
    queryKey: ['doctor', doctorId, ownerId],
    queryFn: async () => fetchDoctor(doctorId as string, await getToken()),
    enabled: !!doctorId && !!ownerId,
    retry: false,
  })
}

/** The server says the doctor is not there for this person (removed, or not this family's: the same to them). It wins over a copy. */
export function isDoctorGone(query: { isError: boolean; error: unknown }): boolean {
  return query.isError && ['not_found', 'forbidden'].includes((query.error as { kind?: string } | null)?.kind ?? '')
}

/**
 * After a change: the list, the doctor's detail and the consultations and appointments that may carry the doctor (the link and
 * the phone beside the name) are asked again.
 */
function useRefresh() {
  const queryClient = useQueryClient()
  return (doctorId?: string) => {
    void queryClient.invalidateQueries({ queryKey: ['doctors'] })
    void queryClient.invalidateQueries({ queryKey: ['doctor-names'] })
    if (doctorId) void queryClient.invalidateQueries({ queryKey: ['doctor', doctorId] })
    void queryClient.invalidateQueries({ queryKey: ['consultation'] })
    void queryClient.invalidateQueries({ queryKey: ['consultations'] })
    void queryClient.invalidateQueries({ queryKey: ['appointments'] })
  }
}

/** Create (no `doctorId`) or edit one doctor. */
export function useSaveDoctor(ownerId: string, doctorId?: string) {
  const { getToken } = useAuth()
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (input: CreateDoctorInput | DoctorInput) =>
      doctorId ? updateDoctor(doctorId, input, await getToken()) : createDoctor(ownerId, input, await getToken()),
    onSuccess: (saved) => refresh(saved.id),
  })
}

/** Remove a doctor from the directory: what was written in consultations and appointments stays as text. */
export function useDeleteDoctor() {
  const { getToken } = useAuth()
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (doctorId: string) => deleteDoctor(doctorId, await getToken()),
    onSuccess: (_, doctorId) => refresh(doctorId),
  })
}
