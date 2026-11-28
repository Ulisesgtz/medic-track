import { formatDateShortNoPad } from '../../shared/date'
import type { MeasureSite } from './types'

// specs/082: every sentence of the illness log lives here (contracts/ui.md), so one test can read them all. The app records what
// the family wrote and never qualifies it: no thresholds, no judgement words, no advice (Principio I).

export const SITE_NAMES: Record<MeasureSite, string> = {
  axillary: 'Axilar',
  oral: 'Oral',
  rectal: 'Rectal',
  ear: 'Oído',
  forehead: 'Frente',
}

export const ILLNESS = {
  title: 'Bitácora',
  subtitle: 'Temperatura, síntomas y notas con su hora',
  add: 'Anotar',
  addPlus: '+ Anotar',
  editLink: 'Corregir',
  seeAll: 'Ver toda la bitácora',
  list: 'Anotaciones',
  empty: 'Todavía no hay anotaciones.',
  loadMore: 'Cargar más',
  loadingMore: 'Cargando…',
  loadFailed: 'la bitácora',
  fixed: 'Lo anotado es lo que la familia escribió y no sustituye la opinión de su médico.',
  backChild: (name: string) => `← ${name}`,
  backHome: '← Inicio',
  backLog: '← Bitácora',
  gone: 'Ya no puedes ver esta bitácora.',
  sectionLinked: 'Anotado en la bitácora',

  addTitle: 'Anotar',
  editTitle: 'Corregir anotación',
  date: 'Fecha',
  time: 'Hora',
  dateTime: 'Fecha y hora',
  temperature: 'Temperatura',
  temperatureUnit: '°C',
  temperatureExample: 'Ej. 38.5',
  site: 'Dónde se tomó',
  symptoms: '¿Qué síntomas tuvo?',
  symptomsPerson: '¿Qué síntomas tuviste?',
  note: 'Nota',
  notePlaceholder: 'Lo que quieras recordar',
  noteCount: (n: number) => `${n} de 500`,
  optional: '(opcional)',
  link: 'Ligar a una consulta',
  linkNone: 'Ninguna',
  save: 'Guardar',
  saving: 'Guardando…',
  cancel: 'Cancelar',
  leaveTitle: '¿Descartar la anotación?',
  leaveBody: 'Se perderá lo que capturaste.',

  chartTitle: 'Temperatura',
  chartPeriods: 'Periodo de la gráfica',
  chartPrevious: 'Periodo anterior',
  chartNext: 'Periodo siguiente',
  chartEmpty: 'No hay temperaturas anotadas en estos días.',
  chartLoading: 'Cargando la gráfica',
  chartFailed: 'No pudimos cargar la gráfica.',
  retry: 'Reintentar',
  chartLocked: 'La gráfica de las temperaturas anotadas es del plan completo. La lista de anotaciones la ves siempre.',
  showChart: 'Ver la gráfica',
  planBadge: 'Plan completo',
  readingPrevious: 'Temperatura anterior',
  readingNext: 'Temperatura siguiente',
  chartName: (count: number, range: string) => `Gráfica de temperaturas anotadas: ${count} del ${range}. Las mismas anotaciones están en la lista.`,

  notFound: 'No encontramos esta anotación.',
  cannotEdit: 'Esta anotación solo la puede corregir quien la escribió.',
  conflict: 'Otra persona cambió esta anotación.',
  seeNewer: 'Ver la versión nueva',
  newerTitle: 'Versión nueva',
  deleteEntry: 'Eliminar anotación',
  deleteBody: 'Se eliminará esta anotación. No se puede deshacer.',
  deleteConfirm: 'Eliminar',
  deleting: 'Eliminando…',
  deleteFailed: 'No pudimos eliminar la anotación. Inténtalo de nuevo.',

  errNothing: 'Anota la temperatura, un síntoma o una nota.',
  errFuture: 'La hora no puede ser posterior a ahora.',
  errBirth: (name: string) => `La fecha no puede ser anterior al nacimiento de ${name}.`,
  errBirthGeneric: 'La fecha no puede ser anterior al nacimiento.',
  errTemperature: 'Escribe la temperatura en °C con un decimal, entre 30.0 y 45.0.',
  errDate: 'Escribe la fecha y la hora.',
  errNote: 'La nota puede tener hasta 500 caracteres.',
  errSite: 'Elige un lugar de la lista o déjalo vacío.',
  errConsultation: 'Elige una consulta de la lista o ninguna.',
  limitReached: 'Se llegó al máximo de 5000 anotaciones.',
  saveFailed: 'No pudimos guardar la anotación. Inténtalo de nuevo.',
  needsConnection: 'Anotar necesita conexión.',
}

/** «38.5 °C» (always one decimal). */
export const temperatureText = (value: number) => `${value.toFixed(1)} °C`

export const siteName = (site: MeasureSite) => SITE_NAMES[site]

/** «por Ana». */
export const authorLine = (name: string | null) => (name ? `por ${name}` : '')

/** «Corregida el 3 dic por Luis» (the date as its own day, no zone shift). */
export function correctedLine(at: string, offsetMinutes: number, name: string | null): string {
  const day = new Date(new Date(at).getTime() + offsetMinutes * 60000).toISOString().slice(0, 10)
  const base = `Corregida el ${formatDateShortNoPad(day).replace(/ \d{4}$/, '')}`
  return name ? `${base} por ${name}` : base
}

/** «Consulta con Dra. Pérez · 2 dic». */
export function consultationLine(c: { doctorName: string; date: string }): string {
  return `Consulta con ${c.doctorName} · ${formatDateShortNoPad(c.date).replace(/ \d{4}$/, '')}`
}

/** «3 anotaciones» / «1 anotación». */
export const countLine = (n: number) => (n === 1 ? '1 anotación' : `${n} anotaciones`)

export const lastLine = (summary: string) => `Última: ${summary}`
