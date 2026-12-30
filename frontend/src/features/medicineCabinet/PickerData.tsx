import type { Target } from './boxReader/types'
import { CABINET } from './cabinetText'

// specs/113 (mock «pantalla-foto»): the three data, always in sight — a strip above the photo on the phone, a list at the side on
// the web. «✓ value» is what was already taken from the photo.

export const TARGETS: Target[] = ['name', 'strength', 'expires']
export const TARGET_LABEL: Record<Target, string> = { name: CABINET.name, strength: CABINET.strength, expires: CABINET.expires }

interface Props {
  web: boolean
  current: Target
  values: Record<Target, string>
  accepted: Target[]
}

const taken = (target: Target, { values, accepted }: Props) => (accepted.includes(target) && values[target] ? `✓ ${values[target]}` : null)

function Strip(props: Props) {
  return (
    <ul aria-label={CABINET.picker.data} className="grid flex-none grid-cols-3 gap-1.5 px-3">
      {TARGETS.map((target) => {
        const now = target === props.current
        return (
          <li
            key={target}
            aria-current={now ? 'step' : undefined}
            className={`h-[52px] min-w-0 border-b-[3px] px-2 pt-1 text-[13px] leading-[1.3] ${now ? 'border-bright font-extrabold text-white' : 'border-transparent font-semibold text-on-band'}`}
          >
            {TARGET_LABEL[target]}
            <b className="block truncate text-[15px] font-extrabold text-white">{taken(target, props) ?? '—'}</b>
          </li>
        )
      })}
    </ul>
  )
}

function List(props: Props) {
  return (
    <dl aria-label={CABINET.picker.data} className="mt-auto border-t-[1.5px] border-line">
      {TARGETS.map((target) => {
        const now = target === props.current
        return (
          <div key={target} aria-current={now ? 'step' : undefined} className="flex justify-between gap-3 border-b-[1.5px] border-line py-[11px] text-[15px]">
            <dt className={now ? 'font-extrabold text-ink' : 'font-semibold text-muted'}>{TARGET_LABEL[target]}</dt>
            <dd className="min-w-0 text-right font-extrabold break-words text-ink">{taken(target, props) ?? (now ? CABINET.picker.now : '—')}</dd>
          </div>
        )
      })}
    </dl>
  )
}

export function PickerData(props: Props) {
  return props.web ? <List {...props} /> : <Strip {...props} />
}
