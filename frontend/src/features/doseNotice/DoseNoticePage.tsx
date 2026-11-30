import { useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { pageHeaderButton } from '../../shared/ui/pageHeaderButton'
import { StickyActionBar } from '../../shared/ui/StickyActionBar'
import { useIsDesktop } from '../../shared/ui/useIsDesktop'
import { useDoseNotice } from './useDoseNotice'
import { noticeView, type NoticeView } from './noticeView'

// specs/085 (contracts/ui.md): the screen that opens when the body of a dose's reminder is tapped, at `/toma#<id>` — public, with no
// session (it serves the parents' phone, the child's phone and a computer): the reminder's own token is its permission. Two designs
// with `useIsDesktop`, never mixed. It says only what the reminder said and what the family marked; no colour of alert (Principio I).

const card = 'rounded-[22px] bg-surface shadow-[0_8px_20px_rgba(4,37,43,0.07)]'

function Body({ view, variant, notes }: { view: NoticeView; variant: 'phone' | 'desktop'; notes: string[] }) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => title.current?.focus(), [])
  const desktop = variant === 'desktop'
  return (
    <>
      <span className="text-[13px] font-extrabold tracking-[0.06em] text-action uppercase">PediTrack</span>
      <h1
        ref={title}
        tabIndex={-1}
        className={`mt-1 leading-[1.15] font-black tracking-[-0.03em] text-ink outline-none ${desktop ? 'text-[34px]' : 'text-[28px]'}`}
      >
        {view.title}
      </h1>
      {view.time && <p className={`mt-3 leading-none font-black tracking-[-0.03em] text-ink ${desktop ? 'text-[56px]' : 'text-[48px]'}`}>{view.time}</p>}
      {view.line && <p className="mt-2 text-[17px] text-body [overflow-wrap:anywhere]">{view.line}</p>}
      <div role="status" className="mt-4 flex flex-col gap-1.5">
        {notes.map((note) => (
          <p key={note} className="text-[17px] font-extrabold text-ink">
            {note}
          </p>
        ))}
      </div>
    </>
  )
}

function NoticeScreen({ id }: { id: string }) {
  const variant = useIsDesktop() ? 'desktop' : 'phone'
  const notice = useDoseNotice(id)
  const view = noticeView(notice)
  const notes = [view.message, notice.markError].filter((note): note is string => Boolean(note))

  const links = view.links.map((link) => (
    <Link key={link.label} to={link.to} className={pageHeaderButton('secondary', variant)}>
      {link.label}
    </Link>
  ))
  const button = view.mark && (
    <button
      type="button"
      onClick={() => void notice.mark()}
      disabled={notice.marking}
      aria-busy={notice.marking}
      className={`${pageHeaderButton('primary', variant)} disabled:cursor-not-allowed disabled:opacity-60`}
    >
      {view.mark}
    </button>
  )

  if (variant === 'desktop')
    return (
      <main className="flex min-h-screen justify-center bg-canvas px-6 pt-20 leading-[normal]">
        <section className={`${card} h-fit w-full max-w-[480px] p-8`}>
          <Body view={view} variant={variant} notes={notes} />
          <div className="mt-6 flex flex-wrap gap-2.5">{links}</div>
          {button && <StickyActionBar variant="desktop">{button}</StickyActionBar>}
        </section>
      </main>
    )

  return (
    <main
      className="mx-auto flex min-h-screen w-full max-w-[430px] flex-col bg-canvas px-5 leading-[normal]"
      style={{ paddingTop: 'calc(1rem + env(safe-area-inset-top))' }}
    >
      <section className={`${card} p-5`}>
        <Body view={view} variant={variant} notes={notes} />
        <div className="mt-5 flex flex-col gap-2 [&>*]:w-full">{links}</div>
      </section>
      <div className="mt-auto">{button && <StickyActionBar variant="phone">{button}</StickyActionBar>}</div>
    </main>
  )
}

/** Another reminder tapped while this one is open changes the hash: the screen starts over with it. */
export function DoseNoticePage() {
  const id = useLocation().hash.slice(1)
  return <NoticeScreen key={id} id={id} />
}
