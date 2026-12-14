import { useCallback, useEffect, useRef, useState } from 'react'
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog'
import { useCancelSubscription } from '../plans/hooks'
import { CANCEL_ERROR, cancelDialog } from '../plans/subscriptionText'
import { CANCEL_LATER_NOTE, CANCEL_RENEWAL, CONTINUE, NOT_NOW, renewalCanceled, renewingAfter } from './acceptText'
import { paidThroughDay, renewalDay, type Renewing } from './ownPlan'

const solid =
  'flex min-h-12 cursor-pointer items-center justify-center rounded-2xl bg-confirmed px-6 text-base font-extrabold text-white transition-colors duration-200 hover:bg-confirmed-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-confirmed focus-visible:ring-offset-2'
const outline =
  'flex min-h-12 cursor-pointer items-center justify-center rounded-2xl border-2 border-action px-6 text-base font-extrabold text-action transition-colors duration-200 hover:bg-hint focus:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2'

interface RenewalStepProps {
  accountId: string
  ownerName: string
  renewing: Renewing
  /** Goes where the invitation goes after accepting (the choice about own children, or the home). */
  onDone: () => void
}

/**
 * C (specs/096, `contracts/ui.md`): after accepting, the person's own plan keeps renewing. The renewal is canceled **only** when
 * they confirm in the dialog (the one of Planes): «Cancelar mi renovación» just opens it, «Ahora no» and «Continuar» leave it as it is.
 */
export function RenewalStep({ accountId, ownerName, renewing, onDone }: RenewalStepProps) {
  const cancel = useCancelSubscription(accountId)
  const [confirming, setConfirming] = useState(false)
  const [receipt, setReceipt] = useState<Renewing | null>(null)
  const canceled = receipt !== null
  const openerRef = useRef<HTMLButtonElement>(null)
  const notNowRef = useRef<HTMLButtonElement>(null)
  const continueRef = useRef<HTMLButtonElement>(null)
  const { reset } = cancel
  const closeDialog = useCallback(() => {
    reset()
    setConfirming(false)
  }, [reset])
  useEffect(() => notNowRef.current?.focus(), [])
  useEffect(() => {
    if (canceled) continueRef.current?.focus()
  }, [canceled])

  if (canceled) {
    return (
      <>
        <p role="status" className="text-base leading-relaxed text-body">
          {renewalCanceled(paidThroughDay(receipt))}
        </p>
        <button ref={continueRef} type="button" onClick={onDone} className={solid}>
          {CONTINUE}
        </button>
      </>
    )
  }

  const dialog = cancelDialog(renewing.paidThrough ?? renewing.nextRenewalAt)
  return (
    <>
      <p className="text-base leading-relaxed text-body">{renewingAfter(ownerName, renewalDay(renewing)).body}</p>
      <div className="flex flex-col gap-3">
        <button ref={openerRef} type="button" onClick={() => setConfirming(true)} className={solid}>
          {CANCEL_RENEWAL}
        </button>
        <button ref={notNowRef} type="button" onClick={onDone} className={outline}>
          {NOT_NOW}
        </button>
      </div>
      {confirming && (
        <ConfirmDialog
          title={dialog.title}
          rows={dialog.rows}
          confirmLabel={dialog.confirmLabel}
          cancelLabel={dialog.cancelLabel}
          busyLabel={dialog.busyLabel}
          tone="ink"
          busy={cancel.isPending}
          error={cancel.isError ? `${CANCEL_ERROR} ${CANCEL_LATER_NOTE}` : null}
          onConfirm={() => cancel.mutate(undefined, { onSuccess: (state) => setReceipt({ ...renewing, paidThrough: state.subscription?.paidThrough ?? renewing.paidThrough }) })}
          onCancel={closeDialog}
          opener={openerRef}
        />
      )}
    </>
  )
}
