import { formatTime } from '../../shared/date'
import { longDayText } from '../appointments/appointmentText'
import { saveNotice } from '../doseNotice/noticeStore'

/**
 * What the backend pushes for a dose reminder (specs/011-recordatorios-push,
 * contracts/reminders-api.md). In generic mode there is no medication and no child.
 */
export interface ReminderPayload {
  kind: 'detailed' | 'generic'
  doseId: string
  /** A medication's dose has a consultation; a supplement routine's (specs/033, `source: "supplement"`) has a routine instead. */
  consultationId?: string
  routineId?: string
  source?: 'supplement' | 'activity' | 'appointment'
  /** An appointment's reminder (specs/033, part 2): when it starts is `scheduledAt`; this is how long before it this one goes off. */
  appointmentId?: string
  leadMinutes?: number
  doctor?: string
  note?: string
  scheduledAt: string
  medication?: string
  child?: string
  actionToken?: string
  /** "child" for the reminder of a child's own phone (specs/047): tapping it opens the child's screen. */
  scope?: 'child'
}

export interface ReminderNotification {
  title: string
  options: NotificationOptions & { actions?: { action: string; title: string }[] }
}

/** The action of a reminder that marks its dose: «Tomada» on a dose, «Realizado» on an activity (the same action id, the server marks the dose). */
export const TAKEN_ACTION = 'taken'

/** Reads a push's data; anything that isn't a reminder is ignored (null). */
export function parsePayload(read: () => unknown): ReminderPayload | null {
  let data: unknown
  try {
    data = read()
  } catch {
    return null
  }
  if (!data || typeof data !== 'object') return null
  const p = data as Partial<ReminderPayload>
  if ((p.kind !== 'detailed' && p.kind !== 'generic') || (!p.doseId && !p.appointmentId) || (!p.consultationId && !p.routineId && !p.appointmentId) || !p.scheduledAt) return null
  return p as ReminderPayload
}

/** «hoy»,«mañana» or «el viernes 9 oct»: the day of an appointment as the device sees it. */
function dayWord(start: Date, now: Date): string {
  const days = Math.round((Date.UTC(start.getFullYear(), start.getMonth(), start.getDate()) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000)
  if (days === 0) return 'hoy'
  if (days === 1) return 'mañana'
  return `el ${longDayText(start)}`
}

/** «2 horas», «30 minutos», «1 día»: how long before the appointment a notice goes off. */
function leadText(minutes: number): string {
  const unit = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
  if (minutes % 1440 === 0) return unit(minutes / 1440, 'día', 'días')
  if (minutes % 60 === 0) return unit(minutes / 60, 'hora', 'horas')
  // A fixed-hour notice of the same day can be any number of minutes before: «3 h 10 min», not «190 minutos».
  if (minutes > 60) return `${Math.floor(minutes / 60)} h ${minutes % 60} min`
  return unit(minutes, 'minuto', 'minutos')
}

/**
 * The reminder of a next appointment (specs/033, part 2, mock section C): neutral, never an imperative («No olvides», «Lleva…»).
 * Generic: only that there is one and when — no child, doctor, exact time or note. With detail: the child, the doctor, the hour
 * and the note. «hoy, en 2 horas» when the same day, the day when it is further away.
 */
function buildAppointmentNotification(p: ReminderPayload, now: Date): ReminderNotification {
  const start = new Date(p.scheduledAt)
  const day = dayWord(start, now)
  const sameDay = day === 'hoy'
  const lead = p.leadMinutes ?? 0
  const when = sameDay && lead > 0 ? `hoy, en ${leadText(lead)}` : day
  const tag = `appointment-${p.appointmentId}-${p.leadMinutes ?? 0}`
  const data = p
  if (p.kind === 'detailed' && p.child) {
    const who = p.doctor ? `Con ${p.doctor}, ` : ''
    const note = p.note ? ` Nota: ${p.note}` : ''
    return {
      title: `Cita de ${p.child}: ${day} a las ${formatTime(p.scheduledAt)}`,
      options: { body: `${who}${sameDay && lead > 0 ? `en ${leadText(lead)}` : day}.${note}`, tag, icon: '/icon-192.png', badge: '/icon-192.png', data },
    }
  }
  return {
    title: 'Recordatorio de cita',
    options: { body: `Hay una cita registrada para ${when}.`, tag, icon: '/icon-192.png', badge: '/icon-192.png', data },
  }
}

/**
 * The reminder of an activity (specs/035, mock N1/N2): «Actividad programada», with the button «Realizado». Generic: that there is one
 * for now. With detail: the name and, for a child's, the child and the hour («Mateo · 15:00»); the person's own, only the hour.
 * Never an imperative (Principio I).
 */
function buildActivityNotification(p: ReminderPayload, time: string): ReminderNotification {
  const detailed = p.kind === 'detailed' && p.medication
  return {
    title: detailed ? `Actividad programada · ${p.medication}` : 'Actividad programada',
    options: {
      body: detailed ? [p.child, time].filter(Boolean).join(' · ') : 'Hay una actividad registrada para ahora.',
      tag: `dose-${p.doseId}`,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: p,
      ...(p.actionToken ? { actions: [{ action: TAKEN_ACTION, title: 'Realizado' }] } : {}),
    },
  }
}

/**
 * The notification shown for a reminder. It only repeats the schedule the tutor registered —
 * never an indication (Principio I). The time is in the device's own zone; `tag` makes a repeated
 * push replace the first one instead of stacking.
 */
export function buildNotification(p: ReminderPayload, now: Date = new Date()): ReminderNotification {
  if (p.source === 'appointment') return buildAppointmentNotification(p, now)
  const time = formatTime(p.scheduledAt)
  if (p.source === 'activity') return buildActivityNotification(p, time)
  const body =
    p.kind === 'detailed' && p.medication
      ? [p.medication, time, p.child].filter(Boolean).join(' · ')
      : `Hay una toma programada · ${time}`
  return {
    title: 'Toma programada',
    options: {
      body,
      tag: `dose-${p.doseId}`,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: p,
      ...(p.actionToken ? { actions: [{ action: TAKEN_ACTION, title: 'Tomada' }] } : {}),
    },
  }
}

/** Where tapping a reminder goes: the consultation of that dose. */
export function targetUrl(p: ReminderPayload): string {
  if (p.scope === 'child') return '/hijo/hoy'
  if (p.routineId) return `${p.source === 'activity' ? '/actividades' : '/suplementos'}/${p.routineId}`
  // An appointment's carries its consultation; one added without a consultation (specs/043) goes to the home.
  return p.consultationId ? `/consultations/${p.consultationId}` : '/home'
}

interface WindowClientLike {
  url: string
  focus(): Promise<WindowClientLike | null | void>
  navigate?(url: string): Promise<unknown>
}

interface ClientsLike {
  matchAll(options: { type: 'window'; includeUncontrolled: boolean }): Promise<readonly WindowClientLike[]>
  openWindow(url: string): Promise<unknown>
}

/**
 * Brings an open window of the app to the target, or opens a new one. Focus comes first — browsers
 * only allow it while the tap is fresh — and a window that can't be navigated (one this worker doesn't
 * control yet) falls back to a new window instead of doing nothing.
 */
export async function focusOrOpen(clients: ClientsLike, origin: string, path: string): Promise<void> {
  const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true })
  const mine = windows.find((w) => w.url.startsWith(origin))
  if (mine?.navigate) {
    try {
      const focused = (await mine.focus()) || mine
      await (focused.navigate ?? mine.navigate).call(focused, origin + path)
      return
    } catch {
      // Fall through to a new window.
    }
  }
  await clients.openWindow(origin + path)
}

/**
 * What tapping the BODY of a reminder does (specs/085). A dose's reminder (it carries the token that marks it) is kept for the screen
 * of that dose, in a cache of its own under a random id, and `/toma#<id>` opens: nothing about the dose or the token goes in the
 * address. An appointment's reminder, or one with no token, goes where it always did (`targetUrl`) — also when the cache fails, so
 * a tap never does nothing.
 */
export async function openNotice(
  payload: ReminderPayload,
  deps: { storage: Pick<CacheStorage, 'open'>; clients: ClientsLike; origin: string; now?: number },
): Promise<void> {
  if (payload.doseId && payload.actionToken) {
    try {
      const id = await saveNotice(deps.storage, payload, deps.now)
      await focusOrOpen(deps.clients, deps.origin, `/toma#${id}`)
      return
    } catch {
      // Falls through to the consultation, routine or home it used to open.
    }
  }
  await focusOrOpen(deps.clients, deps.origin, targetUrl(payload))
}

/**
 * The "Tomada" action: sends the reminder's own token (there is no session in a service worker).
 * True when the dose was marked.
 */
export async function markTaken(fetchFn: typeof fetch, apiBaseUrl: string, token: string): Promise<boolean> {
  try {
    const res = await fetchFn(`${apiBaseUrl}/reminders/actions/taken`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    })
    return res.ok
  } catch {
    return false
  }
}

/** Shown when "Tomada" couldn't mark the dose (no connection, reminder too old). */
/**
 * bugfix/061: a push this version of the app doesn't understand (sent by a newer API while the phone still runs the old service
 * worker) still shows something. iOS takes the push subscription away from an app that receives a push and shows nothing, and
 * the person had to turn reminders on again after an update. Neutral words; a tap opens the app.
 */
export const UNKNOWN_REMINDER: ReminderNotification = {
  title: 'PediTrack',
  options: { body: 'Tienes un aviso nuevo. Ábrelo en la app.', tag: 'peditrack-aviso', icon: '/icon-192.png' },
}

export const MARK_FAILED: ReminderNotification = {
  title: 'No se pudo marcar la toma',
  options: { body: 'Ábrela en la app para marcarla.', tag: 'dose-mark-failed', icon: '/icon-192.png' },
}
