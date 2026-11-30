// specs/085: every word of the screen that opens when the body of a reminder is tapped (contracts/ui.md). It only says what the
// reminder said and what the family marked — never «olvidaste», never a reproach for a dose nobody marked (Principio I).
// `doseNoticeText.test.ts` keeps the wording honest.

export const NOTICE = {
  titleDose: 'Toma programada',
  titleActivity: 'Actividad programada',
  genericDose: 'Hay una toma programada',
  genericActivity: 'Hay una actividad registrada para ahora.',
  take: 'Tomada',
  done: 'Realizado',
  detail: 'Ver detalle',
  home: 'Ir al inicio',
  open: 'Abrir PediTrack',
  checking: 'Revisando la toma…',
  unavailable: 'Esta toma ya no está disponible.',
  expired: 'Este aviso ya venció.',
  notFound: 'No encontramos este aviso.',
  /** The state couldn't be read (no connection, a failure): the mark is still offered and says what it needs when it is tapped. */
  unread: 'No pudimos revisar esta toma.',
  markFailed: 'No pudimos marcar la toma. Inténtalo otra vez.',
  markedAt: (time: string) => `Marcada a las ${time}`,
  markedBy: (name: string, time: string) => (name ? `Ya está marcada · por ${name}, ${time}` : `Ya está marcada · ${time}`),
} as const

/** «Realizado» for an activity, «Tomada» for the rest: the name of the button, which is also what it says. */
export const markLabel = (kind: string | undefined): string => (kind === 'activity' ? NOTICE.done : NOTICE.take)
