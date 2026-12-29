import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Account } from '../home/types'
import { SubscriptionApiError } from '../plans/api'
import { CancelRenewal } from '../plans/CancelRenewal'
import { useSubscription } from '../plans/hooks'
import { stateCopy } from '../plans/subscriptionText'
import type { SubscriptionState } from '../plans/types'
import { Bar } from '../../shared/ui/skeleton/SkeletonShapes'
import { LEGAL } from './legalText'

const texts = LEGAL.request
const line = 'text-[15px] leading-relaxed text-body'

function Frame({ children }: { children: ReactNode }) {
  return (
    <section aria-labelledby="request-subscription" className="flex flex-col gap-2 border-t border-hint-edge pt-4">
      <h2 id="request-subscription" className="text-[17px] font-black text-ink">
        {texts.subscriptionTitle}
      </h2>
      {children}
    </section>
  )
}

/** Where the button was: it takes the focus, so the change is seen and heard. */
function Canceled({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null)
  useEffect(() => ref.current?.focus(), [])
  return (
    <p ref={ref} tabIndex={-1} role="status" className="text-[15px] leading-relaxed font-extrabold text-ink">
      {text}
    </p>
  )
}

/** The states that «Planes» offers to cancel. */
const renews = (state: SubscriptionState) => ['active', 'grace'].includes(state.subscription?.status ?? '')

function Renewal({ accountId, state }: { accountId: string; state: SubscriptionState }) {
  const copy = stateCopy(state)
  return (
    <Frame>
      <p className="text-[15px] leading-snug font-extrabold text-ink">{copy?.title}</p>
      {copy?.lines.map((text) => (
        <p key={text} className={line}>
          {text}
        </p>
      ))}
      {/* The button's own padding taken back, so it lines up with the text (in «Planes» it stays). */}
      <div className="-ml-3.5 flex">
        <CancelRenewal accountId={accountId} paidThrough={state.subscription?.paidThrough ?? null} />
      </div>
      <p className={line}>{texts.deletionCancelsIt}</p>
    </Frame>
  )
}

function Unread({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  // specs/111, R13: no such route or no such account means there is no subscription to speak of.
  if (error instanceof SubscriptionApiError && error.kind === 'not_found') return null
  return (
    <Frame>
      <p role="alert" className={line}>
        {texts.subscriptionFailed}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="min-h-11 cursor-pointer self-start rounded-xl border-2 border-action px-5 text-[15px] font-extrabold text-action hover:bg-hint"
      >
        {texts.retry}
      </button>
      <p className={line}>{texts.cancelElsewhere}</p>
    </Frame>
  )
}

function Loading() {
  return (
    <div role="status" aria-label={texts.subscriptionLoading} className="flex flex-col gap-2 border-t border-hint-edge pt-4">
      <Bar className="h-5 w-40" />
      <Bar className="h-4 w-full" />
      <Bar className="h-11 w-44" />
    </div>
  )
}

/** What a subscription that was read shows: the renewal to cancel, or that it was just canceled here. */
function Read({ accountId, state }: { accountId: string; state: SubscriptionState }) {
  const renewing = state.available && renews(state)
  // Remembered so «No se renovará…» is only said to whoever canceled here, not to one that arrived already canceled.
  const [offered, setOffered] = useState(false)
  if (renewing && !offered) setOffered(true)

  if (renewing) return <Renewal accountId={accountId} state={state} />
  if (!offered || state.subscription?.status !== 'canceled') return null
  return (
    <Frame>
      <Canceled text={stateCopy(state)?.title ?? ''} />
    </Frame>
  )
}

function OwnSubscription({ accountId }: { accountId: string }) {
  const { data, error, isPending, refetch } = useSubscription(accountId)
  if (isPending) return <Loading />
  if (!data) return <Unread error={error} onRetry={() => void refetch()} />
  return <Read accountId={accountId} state={data} />
}

/**
 * «Tu suscripción» at the end of the acceptance request (specs/111, ui.md §4): only an account with its own paid plan asks, the
 * same ones «Planes» lets cancel.
 */
export function RequestSubscription({ account }: { account: Account }) {
  return account.plan === 'paid' ? <OwnSubscription accountId={account.id} /> : null
}
