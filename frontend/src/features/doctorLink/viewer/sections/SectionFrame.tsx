import type { ReactNode } from 'react'
import { DL } from '../../doctorLinkText'

/** A titled block of the doctor's reading; with nothing recorded it says so (the section was chosen, so it is not left out). */
export function SectionFrame({ id, title, empty, children }: { id: string; title: string; empty: boolean; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 break-inside-avoid">
      <h2 id={id} className="text-xl font-black tracking-[-0.02em] text-ink">
        {title}
      </h2>
      {empty ? <p className="text-[15px] text-body">{DL.viewer.empty}</p> : children}
    </section>
  )
}

export const row = 'flex flex-col gap-0.5 border-b border-hint-edge py-3 last:border-b-0'
export const cell = 'border-b border-hint-edge px-3 py-2 text-left align-top text-[15px] text-body'
export const headCell = 'border-b-2 border-ink px-3 py-2 text-left text-[13px] font-extrabold text-ink'
