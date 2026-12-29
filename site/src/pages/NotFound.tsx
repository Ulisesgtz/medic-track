import { useSite, usePage } from '../site.ts'
import { Button } from '../ui/Button.tsx'
import { BOX } from '../ui/PageHead.tsx'
import { cn } from '../ui/cn.ts'

// La 404 del mock `Error404`: el cero es una cápsula dormida. Se escribe como `dist/404.html`, con noindex y sin canonical
// (seo.tsx). «Blog y guías» solo aparece si hay artículos listos.

const PILL = 'inline-flex min-h-12 items-center rounded-3xl border-2 border-ink px-5 text-[17px] font-extrabold text-ink no-underline hover:bg-hint'

/** La cápsula con los ojos cerrados, sin pelo: el cero. */
function SleepingZero() {
  return (
    <svg viewBox="0 0 100 240" className="h-auto w-[66px] flex-none tab:w-[118px]">
      <path d="M0 92V50a50 50 0 0 1 100 0v42z" className="fill-surface" />
      <path d="M0 92h100V190a50 50 0 0 1-100 0z" className="fill-ink" />
      <path d="M28 64q7 7 14 0M58 64q7 7 14 0M41 76q9 8 18 0" strokeWidth="3.6" className="fill-none stroke-ink [stroke-linecap:round]" />
    </svg>
  )
}

export function NotFound() {
  const { hasBlog } = useSite()
  const page = usePage()
  const destinations = [
    { label: 'Funciones', href: '/funciones' },
    { label: 'Planes', href: '/planes' },
    { label: 'Preguntas frecuentes', href: '/preguntas-frecuentes' },
    ...(hasBlog ? [{ label: 'Blog y guías', href: '/blog' }] : []),
  ]
  return (
    <div className="overflow-hidden bg-bright text-ink">
      <div className={cn(BOX, 'flex flex-col items-center gap-[26px] pt-[18px] pb-[90px] text-center')}>
        <div aria-hidden="true" className="flex items-center justify-center gap-2 font-display text-[190px] leading-[0.9] tab:gap-3.5 tab:text-[340px]">
          <span>4</span>
          <SleepingZero />
          <span>4</span>
        </div>
        <h1 className="font-display text-[36px] leading-[1.04] text-balance tab:text-[42px] web:text-[52px]">{page.h1}</h1>
        <p className="max-w-[560px] text-xl leading-normal font-medium">
          Puede que el enlace haya cambiado o que la dirección tenga un error. Estas páginas te pueden servir:
        </p>
        <nav aria-label="Páginas que te pueden servir" className="flex flex-wrap justify-center gap-3">
          {destinations.map((destination) => (
            <a key={destination.href} href={destination.href} className={PILL}>
              {destination.label}
            </a>
          ))}
        </nav>
        <Button href="/">Ir al inicio</Button>
      </div>
    </div>
  )
}
