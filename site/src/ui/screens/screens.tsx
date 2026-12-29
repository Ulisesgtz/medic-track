import { cn } from '../cn.ts'
import { AppScreen, Check, Chip, MiniButton, Row } from './parts.tsx'

// Las pantallas de la app dibujadas con el sistema visual, tal cual el mock (decisión 4 y R4 de la spec 080): sin imágenes, y con
// datos de ejemplo, nunca de una familia real. Todo lo que dicen también está en texto en la página donde se usan.

const PHOTO_BARS = ['w-[88%]', 'w-[70%]', 'w-[80%]', 'w-[60%]', 'w-[74%]']

/** «Nueva consulta»: la receta leída en el teléfono y los medicamentos propuestos para revisar. */
export function PrescriptionScreen() {
  return (
    <AppScreen title="Nueva consulta" footer={<MiniButton solid>Guardar consulta</MiniButton>}>
      <div className="flex gap-[5px]">
        <Chip selected>Tos</Chip>
        <Chip selected>Fiebre</Chip>
        <Chip>Garganta</Chip>
      </div>
      <div className="flex h-[116px] flex-col gap-1.5 rounded-xl border border-line bg-surface p-2.5">
        <span className="text-[10px] font-extrabold tracking-[.06em] text-action">FOTO DE LA RECETA</span>
        {PHOTO_BARS.map((width) => (
          <span key={width} className={cn('h-1.5 rounded-[3px] bg-line', width)} />
        ))}
      </div>
      <span className="text-[11px] font-bold text-confirmed">Leída en tu teléfono · revisa antes de guardar</span>
      <Row title="Amoxicilina 250 mg" sub="Cada 8 horas · 7 días" trailing={<MiniButton>Revisar</MiniButton>} />
      <Row title="Paracetamol" sub="Cada 6 horas · 3 días" trailing={<MiniButton>Revisar</MiniButton>} />
    </AppScreen>
  )
}

/** «Hoy»: las tomas del día y el avance del tratamiento. Sirve de «Horario de tomas» y de «Tomas». */
export function DosesScreen() {
  return (
    <AppScreen title="Hoy">
      <Row title="Amoxicilina · 08:00" sub="Mateo · marcada por Ana, 08:05" trailing={<Check />} />
      <Row title="Amoxicilina · 16:00" sub="Mateo · toca ahora" trailing={<MiniButton solid>Marcar</MiniButton>} />
      <Row title="Amoxicilina · 00:00" sub="Mateo · pendiente" />
      <div className="flex flex-col gap-1.5 rounded-xl border border-line bg-surface p-2.5 text-xs font-bold">
        <span>Avance del tratamiento</span>
        <span className="block h-2 rounded-[4px] bg-line">
          <span className="block h-2 w-[38%] rounded-[4px] bg-action" />
        </span>
        <span className="text-[11px] font-semibold text-muted">8 de 21 tomas</span>
      </div>
    </AppScreen>
  )
}

/** «Cartilla»: vacunas anotadas a mano y la foto de la cartilla de papel. */
export function VaccineCardScreen() {
  const noted = [
    ['BCG · al nacer', 'Anotada · 14 jun 2026'],
    ['Hepatitis B · 2 meses', 'Anotada · 14 jun 2026'],
    ['Rotavirus · 4 meses', 'Anotada · 14 jun 2026'],
  ]
  return (
    <AppScreen title="Cartilla">
      {noted.map(([title, sub]) => (
        <Row key={title} title={title} sub={sub} trailing={<Check />} />
      ))}
      <Row title="Neumocócica · 6 meses" sub="Por anotar" trailing={<MiniButton>Anotar</MiniButton>} />
      <div className="flex h-[70px] items-center justify-center rounded-xl border-[1.5px] border-dashed border-hint-border text-xs font-bold text-action">
        Foto de la cartilla de papel
      </div>
    </AppScreen>
  )
}
