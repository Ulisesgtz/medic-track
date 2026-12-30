import type { ReactNode } from 'react'
import type { InstallArtKind } from '../../../content/installSteps.ts'
import { LogoMark } from '../Logo.tsx'
import { Peg } from '../Peg.tsx'
import { cn } from '../cn.ts'

// Los dibujos de los pasos de Instalar (spec 112; referencia/Instalar*). Son adorno: el texto de cada paso dice lo mismo.

/** El teléfono asomado: por arriba (la barra de abajo de iPhone) o por abajo (la barra de arriba de Android). */
function PhoneEdge({ edge, children }: { edge: 'bottom' | 'top'; children: ReactNode }) {
  return (
    <div
      className={cn(
        'flex h-[212px] w-[218px] max-w-full flex-col overflow-hidden border-8 border-ink bg-surface',
        edge === 'bottom' ? 'self-start rounded-b-[34px] border-t-0' : 'self-end rounded-t-[34px] border-b-0',
      )}
    >
      {children}
    </div>
  )
}

/** La app abierta en el teléfono. */
function Screen() {
  return (
    <span className="flex flex-1 items-center justify-center bg-bright">
      <Peg who="mateo" className="w-[84px]" />
    </span>
  )
}

/** La dirección de la app; una larga se parte en vez de salirse del dibujo. */
function Address({ address, className }: { address: string; className: string }) {
  return (
    <span className={className}>
      <span className="flex min-h-9 items-center justify-center rounded-[18px] bg-hint px-2 text-center text-sm font-bold wrap-anywhere text-ink">{address}</span>
    </span>
  )
}

/** El botón que se toca, redondo y con borde (no solo con color). */
function Touch({ children }: { children: ReactNode }) {
  return (
    <span className="flex size-[50px] flex-none items-center justify-center rounded-full border-[3px] border-ink bg-bright">
      <svg width="26" height="26" viewBox="0 0 24 24">
        {children}
      </svg>
    </span>
  )
}

const DOT = <span className="block size-[22px] rounded-full bg-tile-soft" />

function Menu({ chosen }: { chosen: string }) {
  return (
    <div className="flex w-[262px] max-w-full flex-col rounded-3xl bg-surface p-2">
      {['Copiar', 'Agregar a marcadores', chosen, 'Imprimir'].map((row) => (
        <span key={row} className={cn('rounded-2xl px-3.5 py-[11px] text-[15px]', row === chosen ? 'bg-bright font-extrabold text-ink' : 'font-medium text-copy')}>
          {row}
        </span>
      ))}
    </div>
  )
}

const HOME_SLOTS = 9
const HOME_APP = 4

/** La pantalla de inicio con el icono de PediTrack en medio. */
function Home() {
  return (
    <div className="h-[212px] w-[250px] max-w-full self-end overflow-hidden rounded-t-[34px] border-8 border-b-0 border-ink bg-ink-soft px-[18px] py-[22px]">
      <div className="grid grid-cols-3 justify-items-center gap-4">
        {Array.from({ length: HOME_SLOTS }, (_, at) =>
          at === HOME_APP ? <LogoMark key={at} size={56} onDark className="h-auto max-w-full" /> : <span key={at} className="block aspect-square w-14 max-w-full rounded-2xl bg-tile-dark" />,
        )}
      </div>
    </div>
  )
}

const ARTS: Record<InstallArtKind, (address: string) => ReactNode> = {
  'ios-site': (address) => (
    <PhoneEdge edge="bottom">
      <Screen />
      <Address address={address} className="p-3" />
    </PhoneEdge>
  ),
  'ios-share': () => (
    <PhoneEdge edge="bottom">
      <Screen />
      <span className="flex items-center justify-between px-4 py-2.5">
        {DOT}
        <Touch>
          <path d="M12 15V3M7.5 7L12 2.5 16.5 7M6 11H4.5v10h15V11H18" strokeWidth="2.2" className="fill-none stroke-ink [stroke-linecap:round] [stroke-linejoin:round]" />
        </Touch>
        {DOT}
      </span>
    </PhoneEdge>
  ),
  'ios-menu': () => <Menu chosen="Agregar a pantalla de inicio" />,
  home: () => <Home />,
  'android-site': (address) => (
    <PhoneEdge edge="top">
      <Address address={address} className="px-3 pt-3.5 pb-3" />
      <Screen />
    </PhoneEdge>
  ),
  'android-dots': () => (
    <PhoneEdge edge="top">
      <span className="flex items-center gap-2.5 py-2.5 pr-2.5 pl-3.5">
        <span className="h-[30px] flex-1 rounded-[15px] bg-hint" />
        <Touch>
          <g className="fill-ink">
            {[5, 12, 19].map((y) => (
              <circle key={y} cx="12" cy={y} r="2.2" />
            ))}
          </g>
        </Touch>
      </span>
      <Screen />
    </PhoneEdge>
  ),
  'android-menu': () => <Menu chosen="Instalar app" />,
}

export function InstallArt({ kind, address, className }: { kind: InstallArtKind; address: string; className: string }) {
  return (
    <div aria-hidden="true" data-art={kind} className={cn('flex min-h-[260px] items-center justify-center overflow-hidden rounded-[36px] px-2', className)}>
      {ARTS[kind](address)}
    </div>
  )
}
