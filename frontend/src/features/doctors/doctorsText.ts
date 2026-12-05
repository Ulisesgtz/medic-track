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
  // Offline (spec 067).
  addNeedsConnection: 'Agregar necesita conexión.',
  saveNeedsConnection: 'Guardar necesita conexión.',
} as const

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
