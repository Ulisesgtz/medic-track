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
  upcomingAppointments: LinkedAppointment[]
  consultations: LinkedConsultation[]
}

/** Whose a linked consultation or appointment is: a child's name, or the person's own («Tuya» when it is the session's). */
export interface LinkedSubject {
  childId?: string
  name: string
  own?: boolean
  mine?: boolean
}

export interface LinkedAppointment {
  id: string
  scheduledAt: string
  subject: LinkedSubject
  note: string
}

export interface LinkedConsultation {
  id: string
  consultDate: string
  subject: LinkedSubject
  symptoms: string[]
}

/** A name written in consultations that is not a doctor of the directory yet (state F). The consultations' ids only go back in a body. */
export interface UnlinkedName {
  name: string
  count: number
  lastDate: string
  consultationIds: string[]
}

/** What the router's state carries from one doctors screen to another (never the address: Principio II). */
export interface DoctorFormState {
  fromNames?: { name: string; count: number; consultationIds: string[] }
}
