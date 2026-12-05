import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@clerk/react'
import { createDoctor, deleteDoctor, fetchDoctor, fetchDoctors, updateDoctor } from './api'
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

export function useDoctor(doctorId: string | undefined) {
  const { getToken } = useAuth()
  return useQuery({
    queryKey: ['doctor', doctorId],
    queryFn: async () => fetchDoctor(doctorId as string, await getToken()),
    enabled: !!doctorId,
    retry: false,
  })
}

/**
 * After a change: the list, the doctor's detail and the consultations and appointments that may carry the doctor (the link and
 * the phone beside the name) are asked again.
 */
function useRefresh() {
  const queryClient = useQueryClient()
  return (doctorId?: string) => {
    void queryClient.invalidateQueries({ queryKey: ['doctors'] })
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

export function useDeleteDoctor(doctorId: string) {
  const { getToken } = useAuth()
  const queryClient = useQueryClient()
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async () => deleteDoctor(doctorId, await getToken()),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ['doctor', doctorId] })
      refresh()
    },
  })
}
