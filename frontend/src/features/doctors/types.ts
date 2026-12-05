// specs/099-directorio-doctores: the family's directory of doctors, as the API answers it (contracts/api.md).

export interface DoctorPhone {
  number: string
  label: string | null
}

export interface Doctor {
  id: string
  name: string
  specialty: string | null
  phones: DoctorPhone[]
  place: string | null
  address: string | null
  mapsUrl: string | null
  note: string | null
  createdBy: string | null
  createdAt: string
  updatedBy: string | null
  updatedAt: string | null
}

export interface DoctorList {
  doctors: Doctor[]
  canEdit: boolean
}

/** A doctor as the form sends it (create and edit: the whole doctor). Empty texts are sent as ''. */
export interface DoctorInput {
  name: string
  specialty: string
  phones: { number: string; label: string }[]
  place: string
  address: string
  mapsUrl: string
  note: string
}

/** What creating sends: the doctor plus the consultations and appointments to link at once (specs/099, «Agregar desde tus consultas»). */
export interface CreateDoctorInput extends DoctorInput {
  linkConsultationIds?: string[]
  linkAppointmentIds?: string[]
}

export interface CreatedDoctor extends Doctor {
  linked: { consultations: number; appointments: number }
}

/** The directory doctor a consultation or an appointment shows beside the name written (specs/099): only while the link is valid. */
export interface DoctorRef {
  id: string
  specialty: string | null
  phone: string | null
}

/** The doctor's detail: only what the person looking can open (R3). */
export interface DoctorDetail {
  doctor: Doctor
  canEdit: boolean
  upcomingAppointments: unknown[]
  consultations: unknown[]
}

/** What the router's state carries from one doctors screen to another (never the address: Principio II). */
export interface DoctorFormState {
  fromNames?: { name: string; count: number; consultationIds: string[] }
}
