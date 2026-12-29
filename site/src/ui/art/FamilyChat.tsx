import { Avatar } from '../Avatar.tsx'
import { cn } from '../cn.ts'

// El mensaje de siempre y, debajo, quién marcó cada toma (spec 112, mock AppWeb).

/** El mock no usa border-box en los globos: el 82 % es del texto, más sus 40 px de margen. */
const BUBBLE = 'max-w-[calc(82%+40px)] rounded-[26px] px-5 py-3.5 text-xl leading-[1.3] font-bold'

const MARKS = [
  { title: 'La marcó Luis', detail: 'a las 06:10', time: '06:00', who: 'papa' as const },
  { title: 'La marcó Ana', detail: 'a las 14:05', time: '14:00', who: 'mama' as const },
  { title: 'Sin marcar', detail: 'Quien se la dé, la marca', time: '22:00', who: null },
]

export function FamilyChat({ className }: { className?: string }) {
  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div className="flex flex-col gap-2.5 pb-[18px]">
        <span className={cn(BUBBLE, 'self-start rounded-bl-md bg-ink text-surface')}>¿Ya le diste la medicina?</span>
        <span className={cn(BUBBLE, 'self-end rounded-br-md bg-surface')}>Creo que sí. ¿No se la diste tú?</span>
      </div>
      {MARKS.map(({ title, detail, time, who }) => (
        <div key={time} className="flex items-center gap-4 rounded-[26px] bg-surface py-3 pr-5 pl-3">
          {who ? <Avatar who={who} size="row" /> : <span className="size-[68px] flex-none rounded-[22px] border-[3px] border-dashed border-ink" />}
          <span className="flex flex-1 flex-col">
            <span className="text-[19px] font-extrabold">{title}</span>
            <span className="text-base text-copy">{detail}</span>
          </span>
          <span className="text-[22px] font-black tabular-nums">{time}</span>
        </div>
      ))}
    </div>
  )
}
