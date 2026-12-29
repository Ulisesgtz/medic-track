import { useCallback, useRef, useState } from 'react'
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog'
import { useCancelSubscription } from './hooks'
import { ACTION_LABEL, CANCEL_ERROR, cancelDialog } from './subscriptionText'

/**
 * «Cancelar renovación» and its neutral confirmation (specs/045), with its own waiting and error: shared by «Planes» and the
 * acceptance request of specs/111, where it is the only thing a person who doesn't accept can still do with the charge.
 */
export function CancelRenewal({ accountId, paidThrough }: { accountId: string; paidThrough: string | null }) {
  const cancel = useCancelSubscription(accountId)
  const [confirming, setConfirming] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => setConfirming(false), [])
  const dialog = cancelDialog(paidThrough)

  return (
    <>
      <button
        ref={opener}
        type="button"
        onClick={() => setConfirming(true)}
        className="min-h-11 cursor-pointer self-start rounded-2xl px-3.5 text-[15px] font-extrabold text-action underline hover:bg-hint focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2"
      >
        {ACTION_LABEL.cancel}
      </button>
      {confirming && (
        <ConfirmDialog
          title={dialog.title}
          rows={dialog.rows}
          confirmLabel={dialog.confirmLabel}
          cancelLabel={dialog.cancelLabel}
          busyLabel={dialog.busyLabel}
          tone="ink"
          busy={cancel.isPending}
          error={cancel.isError ? CANCEL_ERROR : null}
          onConfirm={() => cancel.mutate(undefined, { onSuccess: close })}
          onCancel={close}
          opener={opener}
        />
      )}
    </>
  )
}
