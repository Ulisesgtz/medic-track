import { useEffect, useId, useRef, type ReactNode } from 'react'
import type { Account } from '../home/types'
import { useIsDesktop } from '../../shared/ui/useIsDesktop'
import { AcceptanceFields } from './AcceptanceFields'
import { LEGAL } from './legalText'
import { RequestChanges } from './RequestChanges'
import { RequestExits } from './RequestExits'
import { RequestSubscription } from './RequestSubscription'
import { useAcceptRequest } from './useAcceptRequest'

const texts = LEGAL.request

/**
 * The request to accept the Terms and the privacy notice (specs/111, contracts/ui.md §4), drawn inside `AcceptanceCover`: on the
 * web a 600 px card, on the phone the whole screen with its button pinned at the bottom. The focus starts on the heading.
 */
export function AcceptanceRequest({ account }: { account: Account }) {
  const desktop = useIsDesktop()
  const id = useId()
  const formId = `${id}-form`
  const title = useRef<HTMLHeadingElement>(null)
  const { acceptance, submit, saving, saveFailed } = useAcceptRequest(account.id)
  useEffect(() => title.current?.focus(), [])
  const legal = account.legal!

  const action: ReactNode = (
    <>
      {saveFailed && (
        <p role="alert" className="mb-2 text-[13px] font-semibold text-error">
          {texts.saveFailed}
        </p>
      )}
      <button
        type="submit"
        form={formId}
        disabled={saving}
        className="min-h-[52px] w-full cursor-pointer rounded-2xl bg-confirmed px-5 text-[17px] font-extrabold text-white transition-colors hover:bg-confirmed-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-70"
      >
        {texts.accept}
      </button>
    </>
  )

  const top = (
    <>
      <div className="flex flex-col gap-2">
        <h1
          id={`${id}-title`}
          ref={title}
          tabIndex={-1}
          className={`leading-[1.2] font-black tracking-[-0.02em] text-ink [overflow-wrap:anywhere] focus:outline-none ${desktop ? 'text-[26px]' : 'text-[22px]'}`}
        >
          {legal.status === 'never' ? texts.titleNever : texts.titleOutdated}
        </h1>
        <p className="text-[15px] leading-relaxed text-body">{texts.intro}</p>
      </div>
      <RequestChanges legal={legal} />
      <form id={formId} noValidate onSubmit={submit}>
        <AcceptanceFields acceptance={acceptance} hideTitle />
      </form>
    </>
  )

  const rest = (
    <>
      <p className="text-[15px] leading-relaxed text-body">{texts.keepsWorking}</p>
      <RequestExits accountId={account.id} variant={desktop ? 'desktop' : 'phone'} />
      <RequestSubscription account={account} />
    </>
  )

  const dialog = { role: 'dialog', 'aria-modal': true, 'aria-labelledby': `${id}-title` } as const

  if (desktop) {
    return (
      <div className="flex min-h-full p-6">
        <div {...dialog} className="m-auto flex w-[600px] max-w-full flex-col gap-5 rounded-3xl bg-surface p-8 shadow-[0_24px_60px_rgba(4,37,43,0.18)]">
          {top}
          <div>{action}</div>
          {rest}
        </div>
      </div>
    )
  }

  // The button lives outside the scrolling part: it covers nothing and stays above the iPhone's home bar.
  return (
    <div {...dialog} className="flex h-full flex-col">
      <div
        className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 pb-6"
        style={{ paddingTop: 'calc(1.5rem + env(safe-area-inset-top))' }}
      >
        {top}
        {rest}
      </div>
      <div className="border-t border-hint-edge bg-canvas px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">{action}</div>
    </div>
  )
}
