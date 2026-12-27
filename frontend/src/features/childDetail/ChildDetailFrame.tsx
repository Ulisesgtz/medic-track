import type { ReactNode } from 'react'
import { RevealRegion, type RevealSlot } from '../../shared/ui/skeleton/RevealRegion'
import { CHILD } from './childDetailText'

interface ChildDetailFrameProps {
  childId: string
  variant: 'phone' | 'desktop'
  header: ReactNode
  slots: RevealSlot[]
  /** The phone's bottom: «Nueva consulta», or the space under the last block. */
  footer?: ReactNode
  /** Nothing is going to answer yet (the session is being confirmed). */
  waitOnly?: boolean
}

/** The layout of the child's detail (specs/056), one column on the phone and two on the web, with its region (specs/110). */
export function ChildDetailFrame({ childId, variant, header, slots, footer, waitOnly }: ChildDetailFrameProps) {
  const region = { label: CHILD.loading, slots, waitOnly }

  if (variant === 'desktop') {
    return (
      <main className="min-w-0 bg-canvas px-6 pt-7 pb-14 leading-[normal] lg:px-12">
        <div className="mx-auto flex max-w-[904px] flex-col gap-6">
          {header}
          <RevealRegion key={childId} {...region}>
            {(tracks) => (
              <>
                {tracks.top}
                <div className="grid grid-cols-[minmax(0,1fr)_296px] items-start gap-7">
                  <div className="flex min-w-0 flex-col gap-6">{tracks.main}</div>
                  <aside className="sticky top-6 flex flex-col gap-4">{tracks.side}</aside>
                </div>
                {tracks.bottom}
              </>
            )}
          </RevealRegion>
        </div>
      </main>
    )
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-[430px] bg-canvas">
      {header}
      <div className="flex flex-col gap-5 px-5 leading-[normal]">
        <RevealRegion key={childId} {...region}>
          {(tracks) => tracks.main}
        </RevealRegion>
        {footer}
      </div>
    </main>
  )
}
