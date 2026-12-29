import { useEffect } from 'react'
import { useAuth } from '@clerk/react'
import { formatDateWritten } from '../../shared/date'
import { OfflineMissing } from '../../shared/offline/OfflineMissing'
import { PageHeader } from '../../shared/ui/PageHeader'
import { useIsDesktop } from '../../shared/ui/useIsDesktop'
import { LegalDocumentBody } from './LegalDocumentBody'
import { LEGAL } from './legalText'
import { useDocumentState } from './useDocumentState'
import type { LegalDocumentName } from './api'

const texts = LEGAL.documents

/** `/terminos` and `/aviso-de-privacidad` (specs/111, ui.md §3): public, with or without a session. */
export function LegalDocumentPage({ document: name }: { document: LegalDocumentName }) {
  const { isSignedIn } = useAuth()
  const desktop = useIsDesktop()
  const state = useDocumentState(name)
  // Coming from the other document, the text starts at the top.
  useEffect(() => {
    document.documentElement.scrollTop = 0
  }, [name])

  if (state.status === 'offline') return <OfflineMissing />

  const header = (
    <PageHeader
      variant={desktop ? 'desktop' : 'phone'}
      back={isSignedIn ? { label: texts.backToAccount, to: '/cuenta' } : { label: texts.backToLogin, to: '/login' }}
      title={texts[name]}
      subtitle={state.data && texts.version(formatDateWritten(state.data.publishedOn))}
    />
  )
  const body = <LegalDocumentBody state={state} />

  if (desktop) {
    return (
      <div className="min-h-screen bg-canvas px-8 py-8">
        <main className="mx-auto flex max-w-[760px] flex-col gap-6">
          {header}
          <div className="rounded-3xl bg-surface p-10">{body}</div>
        </main>
      </div>
    )
  }
  return (
    <main className="min-h-screen bg-canvas pb-10">
      {header}
      <div className="bg-surface px-5 py-6">{body}</div>
    </main>
  )
}
