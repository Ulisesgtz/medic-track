import { useAuth } from '@clerk/react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { Account, AccountLegal } from '../home/types'
import { useConnectivity } from '../../shared/offline/connectivity'
import { closeLegalNotice } from './api'
import { LEGAL } from './legalText'
import { useLegalDialog } from './useLegalDialog'

const texts = LEGAL.notice
const action = 'min-h-11 cursor-pointer rounded-xl px-3 text-[15px] font-extrabold text-action underline hover:bg-hint-border disabled:cursor-wait disabled:opacity-60'

/** «Cerrar» saves it in the account, so it doesn't come back on any device; if it couldn't, the notice stays. */
function useCloseNotice(accountId: string) {
  const { getToken } = useAuth()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => closeLegalNotice(accountId, await getToken()),
    onSuccess: () => {
      queryClient.setQueryData<Account>(['accounts', 'me'], (current) =>
        current?.legal ? { ...current, legal: { ...current.legal, changes: [] } } : current,
      )
    },
  })
}

function Notices({ accountId, changes }: { accountId: string; changes: AccountLegal['changes'] }) {
  const close = useCloseNotice(accountId)
  const { show, dialog } = useLegalDialog()
  return (
    <section aria-label={texts.label} className="flex flex-col gap-2 rounded-2xl border border-hint-border bg-hint p-4">
      {changes.map((change) => {
        const { document } = change
        return (
          <div key={`${document}-${change.version}`} className="flex flex-wrap items-center justify-between gap-x-3">
            <p className="min-w-0 text-[15px] leading-relaxed font-semibold text-ink [overflow-wrap:anywhere]">
              {texts.updated[document] + change.summary}
            </p>
            {document !== 'consent' && (
              <button type="button" onClick={(e) => show(document, e.currentTarget)} className={action}>
                {texts.read}
              </button>
            )}
          </div>
        )
      })}
      <button type="button" disabled={close.isPending} onClick={() => close.mutate()} className={`${action} self-end`}>
        {texts.close}
      </button>
      {dialog}
    </section>
  )
}

/**
 * The notice of a change that doesn't ask to accept again (specs/111, ui.md §5): on the home, above «Tu día», covering nothing.
 * Without a connection it isn't shown: it could not be closed.
 */
export function UpdatedNotice({ account }: { account: Account }) {
  const online = useConnectivity() === 'online'
  const legal = account.legal
  if (!online || legal?.status !== 'accepted' || legal.changes.length === 0) return null
  return <Notices accountId={account.id} changes={legal.changes} />
}
