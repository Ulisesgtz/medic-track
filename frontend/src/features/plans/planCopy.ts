import type { Account } from '../home/types'
import type { PlanLimitReason } from '../account-signup/FreemiumLimitModal'

// Everything the plan screens say, in one place (specs/034): the price, what each plan includes and the comparison of each limit.
// It describes what the plans include and never what to do about a child's health (Principio I); no discounts, no monthly
// equivalent, no urgency.

/** The one price of the paid plan: MX$499 a year, one subscription for the whole family. */
export const PLAN_PRICE = 'MX$499'
export const PLAN_PERIOD = 'al año'

export const FREE_ITEMS = [
  '1 hijo.',
  'Una consulta con tratamiento activo a la vez (al terminar o finalizarlo, registras la siguiente).',
  'Registrar consultas con foto de la receta, medicamentos y horario, con lectura de la receta en tu teléfono.',
  'Síntomas por chips y notas.',
  'Marcar las tomas, con el calendario y la barra de progreso del tratamiento.',
  'Recordatorios push de las tomas del tratamiento activo.',
  'Todo lo que registres siempre lo puedes ver (nunca se oculta ni se borra).',
  'Si te invita una familia de pago, ves y marcas tomas.',
]

export const FULL_ITEMS = [
  'Hasta 10 hijos.',
  'Varias consultas con tratamiento activo a la vez.',
  'Consultas anteriores «solo registro» (sin horarios ni avisos).',
  'Historial con búsqueda y filtros (doctor, medicamento, síntomas, fechas).',
  'Compartir con tu familia: hasta 4 personas (Tutores y Cuidadores), cada una con sus avisos y «por Ana, 08:05» en cada toma marcada.',
  'Suplementos y actividades de tus hijos y los tuyos, con tomas marcables, «Realizado» y avisos (hasta 10 activos de cada tipo por hijo y 10 propios).',
  'Próxima cita con avisos editables (por omisión un día y dos horas antes) para toda la familia.',
  'Una suscripción por familia: quienes invitas quedan incluidos.',
]

/** Ideas without a date, shown apart and never as included. */
export const SOON_ITEMS = [
  'Exportar el historial a PDF para el pediatra.',
  'Liga de solo lectura para el pediatra.',
  'Curvas de crecimiento OMS.',
  'Resumen semanal por correo.',
]

/** One row of the comparison: what the person has now and what the full plan adds. */
export interface ComparisonRow {
  label: string
  free: string
  full: string
}

export interface LimitMotive {
  title: string
  /** What was tried, in the design's words. */
  line: string
  /** Three rows; the FIRST is the one of the motive and is highlighted. */
  rows: [ComparisonRow, ComparisonRow, ComparisonRow]
}

const NO = 'No incluido'
const row = (label: string, free: string, full: string): ComparisonRow => ({ label, free, full })

export const LIMIT_MOTIVES: Record<PlanLimitReason, LimitMotive> = {
  children: {
    title: 'Tu plan incluye un hijo',
    line: 'Intentaste agregar a otro hijo. El plan gratuito incluye uno.',
    rows: [row('Hijos', '1', 'Hasta 10'), row('Familia', 'Solo tú', 'Hasta 4 personas'), row('Tratamientos activos', 'Uno a la vez', 'Varios a la vez')],
  },
  active_treatment: {
    title: 'Ya hay un tratamiento activo',
    line: 'Intentaste registrar una consulta con tratamiento mientras otro sigue activo. En el plan gratuito, al terminar o finalizar el actual registras el siguiente.',
    rows: [
      row('Tratamientos activos', 'Uno a la vez', 'Varios a la vez'),
      row('Consultas «solo registro»', NO, 'Sin horarios ni avisos'),
      row('Hijos', '1', 'Hasta 10'),
    ],
  },
  record_only: {
    title: 'Consultas «solo registro»',
    line: 'Intentaste guardar una consulta anterior sin horarios ni avisos. Esa opción es del plan completo.',
    rows: [
      row('Consultas anteriores «solo registro»', NO, 'Sin horarios ni avisos'),
      row('Historial', 'Se ve completo', 'Con búsqueda y filtros'),
      row('Tratamientos activos', 'Uno a la vez', 'Varios a la vez'),
    ],
  },
  history_search: {
    title: 'Búsqueda en el historial',
    line: 'Intentaste buscar o filtrar consultas. Tu historial se sigue viendo completo; la búsqueda y los filtros son del plan completo.',
    rows: [
      row('Historial', 'Se ve completo', 'Con búsqueda y filtros por doctor, medicamento, síntomas y fechas'),
      row('Consultas «solo registro»', NO, 'Sin horarios ni avisos'),
      row('Hijos', '1', 'Hasta 10'),
    ],
  },
  family: {
    title: 'Compartir con tu familia',
    line: 'Intentaste invitar a alguien. Con el plan completo, hasta 4 personas ven y marcan las tomas, cada una con sus avisos.',
    rows: [
      row('Personas en la familia', 'Solo tú', 'Hasta 4, Tutores y Cuidadores'),
      row('Quién marcó cada toma', NO, '«por Ana, 08:05»'),
      row('Suscripción', NO, 'Una para toda la familia'),
    ],
  },
  supplements: {
    title: 'Suplementos y actividades',
    line: 'Intentaste agregar un suplemento o una actividad. Los suplementos y las actividades, de tus hijos y tuyos, son del plan completo.',
    rows: [
      row('Suplementos y actividades', NO, 'Hasta 10 de cada tipo por hijo y 10 tuyos'),
      row('Avisos', 'Tomas del tratamiento activo', 'También de suplementos, actividades y citas'),
      row('Familia', 'Solo tú', 'Hasta 4 personas'),
    ],
  },
  medicine_cabinet: {
    title: 'Botiquín de la casa',
    line: 'Intentaste agregar un medicamento al botiquín. El botiquín de la familia es del plan completo.',
    rows: [
      row('Botiquín de la casa', NO, 'Las medicinas que tienen en casa, para toda la familia'),
      row('Familia', 'Solo tú', 'Hasta 4 personas'),
      row('Suplementos y actividades', NO, 'Hasta 10 de cada tipo por hijo y 10 tuyos'),
    ],
  },
  growth_chart: {
    title: 'Gráfica de crecimiento',
    line: 'Intentaste ver la gráfica de crecimiento. Anotar las medidas es de todos los planes; la gráfica con la referencia de la OMS es del plan completo.',
    rows: [
      row('Gráfica de crecimiento', NO, 'Peso y talla sobre la referencia de la OMS'),
      row('Medidas de peso y talla', 'Anotarlas y verlas', 'Anotarlas, verlas y graficarlas'),
      row('Familia', 'Solo tú', 'Hasta 4 personas'),
    ],
  },
  illness_chart: {
    title: 'Gráfica de temperatura',
    line: 'Intentaste ver la gráfica de temperatura. Anotar y ver la lista de la bitácora es de todos los planes; la gráfica de las temperaturas anotadas es del plan completo.',
    rows: [
      row('Gráfica de temperatura', NO, 'Las temperaturas anotadas, en el tiempo'),
      row('Bitácora de temperatura y síntomas', 'Anotarla y verla', 'Anotarla, verla y graficarla'),
      row('Familia', 'Solo tú', 'Hasta 4 personas'),
    ],
  },
  child_identity: {
    title: 'Corregir el nombre y la fecha de nacimiento',
    line: 'Intentaste corregir el nombre o la fecha de nacimiento de tu hijo. La talla y el peso se corrigen en todos los planes; el nombre y la fecha de nacimiento, en el plan completo.',
    rows: [
      row('Corregir nombre y fecha de nacimiento', NO, 'Sí'),
      row('Corregir talla y peso', 'Sí', 'Sí'),
      row('Hijos', '1', 'Hasta 10'),
    ],
  },
  documents: {
    title: 'Documentos y estudios',
    line: 'Intentaste agregar un documento. Guardar estudios, papeles y ligas es del plan completo; lo que ya guardaste se sigue viendo y abriendo.',
    rows: [
      row('Documentos y estudios', NO, 'Fotos, PDF y ligas de cada hijo y tuyos'),
      row('Ver y abrir lo ya guardado', 'Sí', 'Sí'),
      row('Familia', 'Solo tú', 'Hasta 4 personas'),
    ],
  },
  doctor_link: {
    title: 'Liga para el médico',
    line: 'Intentaste crear una liga para el médico. Compartir, sin cuenta y solo para leer, lo que elijas de tu hijo es del plan completo; las ligas ya creadas se pueden cortar siempre.',
    rows: [
      row('Liga para el médico', NO, 'Hasta 5 vigentes por hijo'),
      row('Cortar una liga ya creada', 'Sí', 'Sí'),
      row('Familia', 'Solo tú', 'Hasta 4 personas'),
    ],
  },
  own_consultations: {
    title: 'Tus propias consultas',
    line: 'Intentaste registrar una consulta tuya. Tus consultas, con sus tomas, avisos, historial y PDF, son del plan completo; lo de tus hijos sigue igual.',
    rows: [
      row('Tus consultas', NO, 'Con tomas, calendario y avisos'),
      row('Compartirlas con tu familia', NO, 'Solo si tú lo decides'),
      row('Suplementos y actividades', NO, 'Hasta 10 de cada tipo por hijo y 10 tuyos'),
    ],
  },
  child_device: {
    title: 'Acceso del hijo',
    line: 'Intentaste darle acceso a un teléfono de tu hijo. Con el plan completo, cada hijo ve y marca sus tomas y actividades en su propio teléfono.',
    rows: [
      row('Teléfono del hijo', NO, 'Hasta 3 por hijo, sin cuenta ni contraseña'),
      row('Familia', 'Solo tú', 'Hasta 4 personas'),
      row('Suplementos y actividades', NO, 'Hasta 10 de cada tipo por hijo'),
    ],
  },
  appointments: {
    title: 'Próxima cita',
    line: 'Intentaste anotar la próxima cita. Las citas con avisos son del plan completo.',
    rows: [
      row('Próxima cita', NO, 'Con avisos editables'),
      row('Quién recibe el aviso', NO, 'Cada persona de la familia, si lo activa'),
      row('Familia', 'Solo tú', 'Hasta 4 personas'),
    ],
  },
}

/** Which plan the person is on, and — for a guest of a paid family — whose it is. */
export interface PlanStanding {
  plan: 'free' | 'full'
  /** The first name of the family's owner when the plan is theirs, not the person's own. */
  includedBy?: string
}

/**
 * The plan a person uses: their own account's if it is paid, otherwise the one of the family they belong to if THAT is paid
 * (they pay nothing), otherwise the free one — also for a guest whose family stopped paying. The server decides every action;
 * this only says what to show.
 */
export function planStanding(account: Pick<Account, 'plan' | 'family'> | undefined): PlanStanding {
  if (!account) return { plan: 'free' }
  if (account.plan === 'paid') return { plan: 'full' }
  if (account.family && account.family.plan === 'paid') return { plan: 'full', includedBy: account.family.ownerName.split(' ')[0] }
  return { plan: 'free' }
}
