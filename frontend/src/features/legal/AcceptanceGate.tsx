import { lazy, Suspense, useEffect, useState, type PropsWithChildren } from 'react'
import { useAuth } from '@clerk/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation } from 'react-router-dom'
import { fetchMe } from '../auth/api'
import type { Account } from '../home/types'
import { LEGAL_PENDING_EVENT } from '../../shared/accountPause'
import { useConnectivity } from '../../shared/offline/connectivity'
import { AcceptanceCover } from './AcceptanceCover'
import { isAcceptancePending, isExemptPath } from './pending'

// Loaded on demand: most sessions never see it. The cover is not, so nothing shows while it loads.
const AcceptanceRequest = lazy(() => import('./AcceptanceRequest').then((m) => ({ default: m.AcceptanceRequest })))

const ME = ['accounts', 'me']

/**
 * The account in memory, for a component that wraps every route. As `PausedAccountGate` does, it only READS the cache: a fetch of
 * its own would run during the signup, before the account exists, and its 404 would overwrite it. Only once the API has answered
 * `legal_acceptance_pending` does it read the account again, a single time for all the requests that got it at once.
 */
function useAccountInMemory(): Account | undefined {
  const { isSignedIn, getToken } = useAuth()
  const queryClient = useQueryClient()
  const [told, setTold] = useState(false)
  // Whoever signs in next starts without it.
  if (told && !isSignedIn) setTold(false)

  const account = useQuery<Account>({
    queryKey: ME,
    queryFn: async () => fetchMe(await getToken()),
    enabled: told && isSignedIn === true,
    retry: false,
  }).data

  useEffect(() => {
    const onPending = () => {
      setTold(true)
      void queryClient.invalidateQueries({ queryKey: ME }, { cancelRefetch: false })
    }
    window.addEventListener(LEGAL_PENDING_EVENT, onPending)
    return () => window.removeEventListener(LEGAL_PENDING_EVENT, onPending)
  }, [queryClient])

  return isSignedIn ? account : undefined
}

/**
 * The account that owes an acceptance and should be asked now, if any. Not without a connection, where what the phone saved is
 * seen; but once asked, losing the signal keeps the request (and what was ticked, and why it could not be saved) on screen.
 */
function useAccountToAsk(): Account | undefined {
  const account = useAccountInMemory()
  const { pathname } = useLocation()
  const online = useConnectivity() === 'online'
  const [asked, setAsked] = useState(false)
  // A paused account only sees its own screen.
  const wanted = isAcceptancePending(account) && !account?.deletion && !isExemptPath(pathname)
  const show = wanted && (online || asked)
  if (asked !== show) setAsked(show)
  return show ? account : undefined
}

/**
 * Wraps the routes (specs/111, research R5): the request goes OVER them, which stay mounted underneath — a consultation half
 * written is still there after accepting.
 */
export function AcceptanceGate({ children }: PropsWithChildren) {
  const account = useAccountToAsk()
  return (
    <>
      {children}
      {account && (
        <AcceptanceCover>
          <Suspense fallback={null}>
            <AcceptanceRequest account={account} />
          </Suspense>
        </AcceptanceCover>
      )}
    </>
  )
}
