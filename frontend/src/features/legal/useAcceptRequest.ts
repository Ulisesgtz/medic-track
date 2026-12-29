import type { FormEvent } from 'react'
import { useAuth } from '@clerk/react'
import { useMutation, useQueryClient, type Query } from '@tanstack/react-query'
import type { Account } from '../home/types'
import { isOutdated } from './acceptance'
import { acceptLegal, type LegalAcceptance } from './api'
import { useAcceptance } from './useAcceptance'

const ME = ['accounts', 'me']

/** A query that the pending acceptance had refused, or is still retrying. */
const failed = (query: Query) => query.state.status === 'error' || query.state.fetchFailureCount > 0

/**
 * The boxes of the request and what «Aceptar y continuar» does with them (specs/111): the answer goes to the account in memory,
 * which takes the request away, and what had been refused is asked again. A version that changed meanwhile starts over, reading
 * the account again so «Qué cambió» is the current one.
 */
export function useAcceptRequest(accountId: string) {
  const { getToken } = useAuth()
  const queryClient = useQueryClient()
  const acceptance = useAcceptance()

  const accept = useMutation({
    mutationFn: async (body: LegalAcceptance) => acceptLegal(accountId, await getToken(), body),
    onSuccess: async (legal) => {
      // An answer asked before accepting must not bring the request back.
      await queryClient.cancelQueries({ queryKey: ME })
      queryClient.setQueryData<Account>(ME, (current) => (current ? { ...current, legal } : current))
      void queryClient.invalidateQueries({ predicate: failed })
    },
    onError: (error) => {
      if (acceptance.rejected(error)) void queryClient.invalidateQueries({ queryKey: ME })
    },
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    const body = acceptance.check()
    if (body) accept.mutate(body)
  }

  return {
    acceptance,
    submit,
    saving: accept.isPending,
    saveFailed: accept.isError && !isOutdated(accept.error),
  }
}
