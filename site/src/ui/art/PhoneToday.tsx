import { Avatar } from '../Avatar.tsx'
import { cn } from '../cn.ts'

// El teléfono de la portada con «Hoy, Mateo» (spec 112, mock AppWeb). Es un dibujo: se anuncia como una imagen.

const DOSES = [
  { time: '06:00', by: 'por Luis, 06:10', taken: true },
  { time: '14:00', by: 'por Ana, 14:05', taken: true },
  { time: '22:00', by: 'Sin marcar', taken: false },
]

const CARD = 'rounded-2xl bg-surface px-3.5 py-[13px]'

function Dose({ time, by, taken }: (typeof DOSES)[number]) {
  return (
    <div className={cn('flex items-center gap-3 rounded-[18px] px-3.5 py-[15px]', taken ? 'bg-surface' : 'bg-pending-soft')}>
      <span className="text-[17px] font-black tabular-nums">{time}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[15px] font-extrabold whitespace-nowrap">Amoxicilina</span>
        <span className="text-[13px] text-copy">{by}</span>
      </span>
      {taken ? (
        <span className="text-[13px] font-extrabold text-confirmed">Tomada</span>
      ) : (
        <span className="rounded-2xl bg-confirmed px-[13px] py-2 text-[13px] font-extrabold text-surface">Marcar</span>
      )}
    </div>
  )
}

export function PhoneToday() {
  return (
    <div role="img" aria-label="Pantalla de PediTrack con las tomas de hoy de Mateo" className="w-full max-w-[348px] rounded-[46px] bg-ink p-[11px]">
      <div className="flex flex-col gap-3 rounded-[37px] bg-hint px-[15px] pt-[26px] pb-[22px]">
        <div className="flex items-center gap-2.5 px-1 pb-1">
          <span className="flex-1 font-display text-[29px]">Hoy, Mateo</span>
          <Avatar who="mateo" size="round" />
        </div>
        {DOSES.map((dose) => (
          <Dose key={dose.time} {...dose} />
        ))}
        <div className={cn('flex flex-col gap-2', CARD)}>
          <span className="text-sm font-extrabold">Avance del tratamiento</span>
          <span className="block h-2.5 overflow-hidden rounded-full bg-track">
            <span className="block h-2.5 w-[38%] rounded-full bg-confirmed" />
          </span>
          <span className="text-[13px] text-copy">8 de 21 tomas</span>
        </div>
        {/* En teléfono el dibujo acaba antes (mock). */}
        <div className={cn('hidden flex-col tab:flex', CARD)}>
          <span className="text-sm font-extrabold">Próxima cita</span>
          <span className="text-[13px] text-copy">Dra. Pérez, 8 ene, 17:30</span>
        </div>
      </div>
    </div>
  )
}
