// specs/099: every sentence of the family's directory of doctors (contracts/ui.md), from the delivered design. The app only keeps
// what the family wrote: nothing here rates, recommends or orders doctors by use (Principio I). doctorsText.test.ts reads them all.

export const DOCTORS = {
  title: 'Doctores',
  subtitle: 'Los doctores de tu familia, guardados una vez',
  backHome: '← Inicio',
  backList: '← Doctores',
  add: '+ Agregar doctor',
  call: 'Llamar',
  empty: 'Aún no hay doctores. Guarda a los de tu familia una vez y elígelos al anotar consultas y citas.',
  caregiverNote: 'Puedes ver y llamar a los doctores. Agregar y editar es de la dueña y los Tutores.',
  searchLabel: 'Buscar por nombre o especialidad',
  noResultsHint: 'Busca por nombre o por especialidad, por ejemplo «Pediatra».',
  loading: 'Cargando los doctores',
  loadFailed: 'los doctores',
  notAvailable: 'Tu rol en la familia no incluye el directorio de doctores.',
  notFound: 'No se encontró este doctor.',
  backToList: 'Volver a Doctores',
  // The detail.
  phoneLabel: 'Teléfono',
  place: 'Consultorio u hospital',
  address: 'Dirección',
  openInMaps: 'Abrir en Maps',
  note: 'Nota',
  edit: 'Editar',
  remove: 'Quitar del directorio',
  // The form.
  formAddTitle: 'Agregar doctor',
  formEditTitle: 'Editar doctor',
  nameLabel: 'Nombre del doctor',
  required: '· Obligatorio',
  optional: '(opcional)',
  specialtyLabel: 'Especialidad',
  specialtyPlaceholder: 'Pediatra, Dentista…',
  numberPlaceholder: '33 1234 5678',
  labelLabel: 'Etiqueta',
  labelPlaceholder: 'Consultorio, Celular',
  addPhone: '+ Agregar otro teléfono',
  maxPhones: 'Son 2 teléfonos, el máximo.',
  placeLabel: 'Consultorio u hospital',
  placePlaceholder: 'Hospital Ángeles',
  addressLabel: 'Dirección',
  mapsUrlLabel: 'Liga de Maps',
  mapsUrlPlaceholder: 'Pega aquí la liga de Google Maps',
  noteLabel: 'Nota',
  cancel: 'Cancelar',
  save: 'Guardar',
  saving: 'Guardando…',
  errorName: 'Escribe el nombre del doctor.',
  errorPhone: 'Revisa el teléfono.',
  errorMapsUrl: 'Revisa la liga de Maps.',
  errorTooLong: 'Es demasiado largo.',
  saveFailed: 'No se pudo guardar. Lo que escribiste sigue aquí. Intenta de nuevo.',
  limitReached: 'Tu familia ya guarda 200 doctores, el máximo. Quita uno para agregar otro.',
  leaveTitle: '¿Salir sin guardar?',
  leaveBody: 'Lo que escribiste en este doctor no se guardará.',
  // The «Doctor» field of a consultation and of an appointment (mock D).
  fieldListLabel: 'Sugerencias del directorio',
  saveToDirectory: 'Guardar en el directorio',
  saveToDirectoryBody: 'Lo verá toda la familia. Lo demás lo puedes completar después en Doctores.',
  notNow: 'Ahora no',
  change: 'Cambiar',
  close: 'Cerrar',
  chosenDoctor: 'Doctor elegido',
  doctorLabel: 'Doctor',
  // The doctor's detail: what is linked to this doctor (mock B).
  upcoming: 'Próximas citas',
  consultations: 'Consultas con este doctor',
  noUpcoming: 'Sin citas por venir con este doctor.',
  noConsultations: 'Aún no hay consultas ligadas a este doctor.',
  mine: 'Tuya',
  noSymptoms: 'Sin síntomas marcados',
  // «Agregar desde tus consultas» (mock F) and the removal's dialog (mock B2).
  fromNamesTitle: 'Agregar desde tus consultas',
  fromNamesSubtitle: 'Nombres que ya escribieron en consultas anteriores.',
  fromNamesNote: 'PediTrack no junta nombres por su cuenta. «Dr Pérez» y «Dr. Perez» salen como dos filas y tú decides cuáles agregar.',
  fromNamesEmpty: 'No hay nombres por agregar. Los doctores que escriban en consultas nuevas y no estén en el directorio saldrán aquí.',
  fromNamesLoadFailed: 'los nombres',
  addName: 'Agregar',
  removing: 'Quitando…',
  removeFailed: 'No se pudo quitar. Intenta de nuevo.',
  removeNeedsConnection: 'Quitar necesita conexión.',
  // Offline (spec 067).
  addNeedsConnection: 'Agregar necesita conexión.',
  saveNeedsConnection: 'Guardar necesita conexión.',
} as const

/** «Ligar las 3 consultas con este nombre» (the box of the form that comes from F; unchecked until the parent marks it). */
export const linkConsultations = (n: number) => `Ligar ${n === 1 ? 'la consulta' : `las ${n} consultas`} con este nombre`

/** Under the box when the name has more consultations than one request links: only the most recent ones are (the server's cap). */
export const linkLimit = (n: number) => `Se ligan las ${n} más recientes. Las demás puedes ligarlas desde cada consulta.`

/** «3 consultas · última el 12 oct 2026» / «1 consulta · 14 nov 2025» (a date already written like «12 oct 2026»). */
export const namedConsultations = (count: number, date: string) => (count === 1 ? `1 consulta · ${date}` : `${count} consultas · última el ${date}`)

/** «5 nombres» / «1 nombre». */
export const namesCount = (n: number) => (n === 1 ? '1 nombre' : `${n} nombres`)

/** «Agregar a Dr Pérez al directorio»: the accessible name of a row's «Agregar». */
export const addNameLabel = (name: string) => `Agregar a ${name} al directorio`

/** B2: «¿Quitar a Dra. Laura Méndez del directorio?». */
export const removeTitle = (name: string) => `¿Quitar a ${name} del directorio?`

/** B2's body, with the consultations and appointments the person sees (0 and 0 says only that it can be added again). */
export function removeBody(consultations: number, appointments: number): string {
  const again = 'No se puede deshacer, pero puedes volver a agregarlo.'
  if (consultations === 0 && appointments === 0) return again
  const verb = consultations + appointments === 1 ? 'que ya tiene su nombre lo conserva' : 'que ya tienen su nombre lo conservan'
  return `${linkedThings(consultations, appointments)} ${verb} tal como están. Solo que en ellas el nombre quedará como texto: ya no abrirá este detalle ni tendrá «Llamar». ${again}`
}

/** «Las 4 consultas y las 2 citas», «La consulta», «Las 3 citas»: what the removal leaves as text, in the order of the design. */
function linkedThings(consultations: number, appointments: number): string {
  const c = consultations === 1 ? 'La consulta' : `Las ${consultations} consultas`
  const a = appointments === 1 ? 'la cita' : `las ${appointments} citas`
  if (consultations === 0) return a.charAt(0).toUpperCase() + a.slice(1)
  return appointments === 0 ? c : `${c} y ${a}`
}

/** The value of the home's row «Doctores»: «4 doctores guardados», or an invitation to start when there are none. */
export const doctorsSaved = (n: number) => (n === 0 ? 'Guarda a los doctores de tu familia' : n === 1 ? '1 doctor guardado' : `${n} doctores guardados`)

/** «1 doctor» / «4 doctores». */
export const countLabel = (n: number) => (n === 1 ? '1 doctor' : `${n} doctores`)

/** «No hay doctores con «cardio»», the search's answer when nothing matches. */
export const noResults = (q: string) => `No hay doctores con «${q}»`

/** «Agregar desde tus consultas · 5 nombres». */
export const fromNamesLink = (n: number) => `Agregar desde tus consultas · ${n === 1 ? '1 nombre' : `${n} nombres`}`

/** «Teléfono · Consultorio» in the detail, only «Teléfono» without a label. */
export const phoneTitle = (label: string | null) => (label ? `${DOCTORS.phoneLabel} · ${label}` : DOCTORS.phoneLabel)

/** «Teléfono» of the first row of the form, «Teléfono 2» of the second. */
export const phoneFieldLabel = (index: number) => (index === 0 ? DOCTORS.phoneLabel : `${DOCTORS.phoneLabel} ${index + 1}`)

/** The link of the form: «Buscar «Dra. Laura Méndez, Hospital Ángeles» en Google Maps». */
export const searchInMaps = (query: string) => `Buscar «${query}» en Google Maps`

/** The line under a name: «Pediatra · Hospital Ángeles», or only what there is. */
export const specialtyPlace = (specialty: string | null, place: string | null) => [specialty, place].filter((part) => !!part).join(' · ')

/** «Dr. Ernesto Vela» no está en tu directorio. Se guardará escrito así en esta consulta. (`where`: «esta consulta» / «esta cita»). */
export const notInDirectory = (name: string, where: string) => `«${name}» no está en tu directorio. Se guardará escrito así en ${where}.`

/** The accessible name of «Cambiar» in the chosen doctor's pill. */
export const changeDoctor = (name: string) => `Cambiar doctor, ahora ${name}`
