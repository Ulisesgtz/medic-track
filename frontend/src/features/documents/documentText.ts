import { formatDateShortNoPad, formatDayMonth } from '../../shared/date'
import type { DocumentType } from './types'

// specs/103: every sentence of the documents feature lives here (contracts/ui.md, «Textos fijos»), so one test can read them
// all. The app stores and opens what the family uploads; it never reads a file, never judges it and never advises (Principio I).

export const TYPE_ORDER: readonly DocumentType[] = [
  'lab_test',
  'imaging',
  'insurance',
  'certificate',
  'medical_summary',
  'other',
]

export const TYPE_NAMES: Record<DocumentType, string> = {
  lab_test: 'Análisis de laboratorio',
  imaging: 'Estudio de imagen',
  insurance: 'Póliza o seguro',
  certificate: 'Certificado o constancia',
  medical_summary: 'Indicaciones o resumen médico',
  other: 'Otro',
}

/** The only sentence that may say «revisa»: it is the notice of the links (FR-005a, deviation 6), about what PediTrack does NOT do. */
export const LINK_NOTICE =
  'La liga se abre en el sitio de quien te la dio; PediTrack no revisa su contenido.'

export const DOCS = {
  title: 'Documentos',
  mineTitle: 'Mis documentos',
  sectionOrder: 'Del más reciente al más antiguo',
  add: 'Agregar documento',
  addPlus: '+ Agregar documento',
  seeAll: (n: number) => `Ver todos (${n})`,
  totalLine: (n: number) => `${n} en total`,
  all: 'Todos',
  emptyTitle: 'Aún no hay documentos',
  emptyText: (name: string) =>
    `Guarda aquí los estudios y papeles de ${name}: análisis, radiografías, ultrasonidos, la póliza del seguro, certificados e indicaciones del médico. Puedes agregar fotos, PDF o ligas.`,
  noMatches: 'Ningún documento de este tipo.',
  linkNotice: LINK_NOTICE,
  domain: (host: string) => `Se abre en: ${host}`,
  openLink: 'Abrir liga ↗',
  openFile: 'Abrir',
  filesDetail: 'Se abren con el visor de tu dispositivo, no dentro de PediTrack.',
  filesForm: 'Fotos y PDF de hasta 10 MB. Las fotos se reducen en tu teléfono antes de subirse.',
  titleRequired: 'Escribe un título.',
  tooLong: 'Este texto es demasiado largo.',
  backList: (name: string | undefined) => `← Documentos de ${name ?? ''}`.trimEnd(),
  backMine: '← Mis documentos',
  addTitle: 'Agregar documento',
  planMark: 'Plan completo',
  editTitle: 'Editar documento',
  edit: 'Editar',
  deleteDoc: 'Eliminar documento',
  deleting: 'Eliminando…',
  deleteFailed: 'No se pudo eliminar. Intenta de nuevo.',
  save: 'Guardar',
  saving: 'Guardando…',
  cancel: 'Cancelar',
  leaveTitle: '¿Descartar el documento?',
  leaveBody: 'Se perderá lo que capturaste.',
  labelTitle: 'Título',
  labelDate: 'Fecha del estudio',
  labelType: 'Tipo',
  labelPlace: 'Lugar o laboratorio',
  labelNote: 'Nota',
  optional: '(opcional)',
  required: '· Obligatorio',
  loadFailed: 'los documentos',
  sectionFailed: 'No se pudieron cargar los documentos.',
  gone: 'No se encontró este documento.',
  dateInvalid: 'Elige una fecha válida.',
  typeRequired: 'Elige un tipo.',
  dateFuture: (today: string) => `La fecha no puede ser posterior a hoy (${today}).`,
  dateBeforeBirth: (name: string, birth: string) =>
    `La fecha es anterior al nacimiento de ${name} (${birth}).`,
  fileTooLarge:
    'Este archivo no se puede agregar: pesa más de 10 MB. El límite para un PDF es 10 MB.',
  fileNotAllowed: 'Este archivo no se puede agregar: solo se aceptan fotos y PDF.',
  linkAddress: 'Dirección de la liga',
  linkName: 'Nombre',
  linkInvalid: 'Solo se aceptan ligas seguras que empiezan con https://',
  noAttachments: 'Agrega al menos un archivo o una liga',
  saveFailed: 'No se pudo guardar. Intenta de nuevo.',
  openFailed: 'No se pudo cargar el archivo.',
  conflictTitle: 'Alguien cambió este documento mientras lo editabas',
  conflictAction: 'Ver la versión nueva',
  savedVersionTitle: 'Versión guardada',
  close: 'Cerrar',
  noAttachmentsSaved: 'Sin archivos ni ligas.',
  uploadsPending: 'Espera a que terminen de subirse los archivos.',
  deleteTitle: '¿Eliminar este documento?',
  deleteBody: 'Se eliminará con sus archivos y ligas. No se puede deshacer.',
  deleteCancel: 'Cancelar',
  deleteConfirm: 'Eliminar',
  caregiver:
    'Puedes ver y abrir los documentos. Agregar, editar y eliminar es de la dueña y los Tutores.',
  offlineAdd: 'Agregar necesita conexión.',
  offlineFile: 'Abrir el archivo necesita conexión.',
  offlineLink: 'Abrir la liga necesita conexión.',
  offlineEdit: 'Editar y eliminar necesitan conexión.',
  mine: 'Tus documentos son privados. Solo los ven los Tutores de tu familia si compartes tus consultas.',
} as const

/** «1.4 MB» from 1 MiB up, «612 KB» below it (a tenth of a megabyte is the precision the mock shows). */
export function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** «Foto · 1.4 MB» / «PDF · 612 KB»: what the file is and how big. */
export function fileKindLine(kind: string, bytes: number): string {
  return `${kind === 'pdf' ? 'PDF' : 'Foto'} · ${formatSize(bytes)}`
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** «1 archivo · 1 liga», «3 archivos», «2 ligas»; empty when there is neither. */
export function attachmentsLine(files: number, links: number): string {
  const parts: string[] = []
  if (files > 0) parts.push(plural(files, 'archivo', 'archivos'))
  if (links > 0) parts.push(plural(links, 'liga', 'ligas'))
  return parts.join(' · ')
}

/** «12 documentos» / «1 documento». */
export function countLine(n: number): string {
  return plural(n, 'documento', 'documentos')
}

/** «Tipo · 3 oct 2026». */
export function typeDateLine(type: DocumentType, studyDate: string): string {
  return `${TYPE_NAMES[type]} · ${formatDateShortNoPad(studyDate)}`
}

const shortDay = (instant: string) => formatDayMonth(instant).replace(/^0/, '')

/** «Agregado el 4 oct por Ana» (the name is optional: a purged author leaves none). */
export function addedLine(createdAt: string, name: string | null): string {
  return `Agregado el ${shortDay(createdAt)}${name ? ` por ${name}` : ''}`
}

/** «Corregido el 8 dic por Ana». */
export function correctedLine(at: string, name: string | null): string {
  return `Corregido el ${shortDay(at)}${name ? ` por ${name}` : ''}`
}

/** «2 de 10» (the number of files or links of the limit). */
export function countOf(n: number, max: number): string {
  return `${n} de ${max}`
}
