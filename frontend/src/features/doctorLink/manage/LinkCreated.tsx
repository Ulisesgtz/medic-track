import { useEffect, useRef, useState } from 'react'
import { doctorLinkUrl } from '../api'
import { DL } from '../doctorLinkText'

/**
 * «Liga lista» (specs/105): the link in a read-only field, shown ONCE (the server keeps only a hash). «Copiar liga» is the screen's one
 * solid button; «Compartir» only where the browser can share. The link is never written to the address, the cache or a log.
 */
export function LinkCreated({ token, onDone }: { token: string; onDone: () => void }) {
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null)
  const field = useRef<HTMLInputElement>(null)
  // The form (and the button that was focused) is gone: focus lands on the link, so it never falls to the page behind.
  useEffect(() => field.current?.focus(), [])
  const url = doctorLinkUrl(window.location.origin, token)
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied('yes')
    } catch {
      setCopied('no')
    }
  }

  return (
    <div role="region" aria-label={DL.created.title} className="flex flex-col gap-4">
      <h2 className="text-xl font-black tracking-[-0.02em] text-ink">{DL.created.title}</h2>
      <div className="flex flex-col gap-2">
        <label htmlFor="doctor-link-url" className="text-[13px] font-bold text-ink">
          {DL.created.linkLabel}
        </label>
        <input
          id="doctor-link-url"
          ref={field}
          readOnly
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          className="min-h-12 w-full min-w-0 rounded-[14px] border-[1.5px] border-hint-border bg-hint px-4 py-3 text-[15px] font-semibold text-ink focus:border-2 focus:border-ink focus:outline-none"
        />
      </div>
      <p className="text-sm leading-relaxed text-muted">{DL.created.onlyNow}</p>
      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          onClick={() => void copy()}
          className={`min-h-12 flex-[1_1_150px] cursor-pointer rounded-2xl text-base font-extrabold text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-confirmed focus-visible:ring-offset-2 ${
            copied === 'yes' ? 'bg-confirmed-hover' : 'bg-confirmed hover:bg-confirmed-hover'
          }`}
        >
          {copied === 'yes' ? DL.created.copied : DL.created.copy}
        </button>
        {canShare && (
          <button
            type="button"
            onClick={() => void navigator.share({ url }).catch(() => undefined)}
            className="min-h-12 flex-[1_1_110px] cursor-pointer rounded-2xl border-2 border-action text-base font-extrabold text-action hover:bg-hint focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2"
          >
            {DL.created.share}
          </button>
        )}
        <button
          type="button"
          onClick={onDone}
          className="min-h-12 flex-[1_1_110px] cursor-pointer rounded-2xl border-2 border-action text-base font-extrabold text-action hover:bg-hint focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2"
        >
          {DL.created.done}
        </button>
      </div>
      <p role="status" aria-live="polite" className="-mt-1 text-sm font-bold text-confirmed-strong">
        {copied === 'yes' ? DL.created.copiedStatus : ''}
      </p>
      {copied === 'no' && (
        <p role="alert" className="text-sm font-bold text-error">
          {DL.created.copyFailed}
        </p>
      )}
    </div>
  )
}
