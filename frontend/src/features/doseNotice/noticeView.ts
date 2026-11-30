import { formatTime } from '../../shared/date'
import { targetUrl, type ReminderPayload } from '../reminders/notification'
import type { DoseState } from './api'
import { markLabel, NOTICE } from './doseNoticeText'

// specs/085 (contracts/ui.md): what the screen of a tapped reminder shows for each state, as a pure function of what is known. The
// component only draws it.

/** What went wrong reading or marking, as the screen tells them apart (nothing else is told). */
export type NoticeProblem = 'expired' | 'unavailable' | 'unread'

export interface NoticeLink {
  label: string
  to: string
}

export interface NoticeView {
  title: string
  /** The hour, large; empty when there is no reminder to speak of. */
  time: string
  /** With detail: «Amoxicilina · Mateo»; generic: that there is a dose. */
  line: string
  /** Under the line, announced to a screen reader (`role="status"`). */
  message: string
  /** The solid action, when the dose can still be marked. */
  mark: string | null
  links: NoticeLink[]
}

export interface NoticeFacts {
  /** `undefined` while the reminder is read; `null` when there is none. */
  payload: ReminderPayload | null | undefined
  state: DoseState | null
  problem: NoticeProblem | null
}

const HOME: NoticeLink = { label: NOTICE.home, to: '/home' }
const OPEN: NoticeLink = { label: NOTICE.open, to: '/home' }

function kindOf(payload: ReminderPayload, state: DoseState | null): string {
  return state?.kind ?? (payload.source === 'activity' ? 'activity' : 'medication')
}

function lineOf(payload: ReminderPayload, kind: string): string {
  if (payload.kind === 'detailed' && payload.medication) return [payload.medication, payload.child].filter(Boolean).join(' · ')
  return kind === 'activity' ? NOTICE.genericActivity : NOTICE.genericDose
}

/** The message of a dose somebody marked: «Marcada a las 08:02» if it was this device's person, else «Ya está marcada · por Luis, 08:01». */
function takenMessage(state: DoseState): string {
  const time = state.takenBy ? formatTime(state.takenBy.at) : ''
  return state.mine ? NOTICE.markedAt(time) : NOTICE.markedBy(state.takenBy?.name ?? '', time)
}

/** Nothing to show of the dose: the reminder isn't here, or its permission is gone. */
function withoutDose(message: string, link: NoticeLink): NoticeView {
  return { title: NOTICE.titleDose, time: '', line: '', message, mark: null, links: [link] }
}

/** What the reminder says by itself: when, which dose (or that there is one) and where «Ver detalle» goes. */
function baseView(payload: ReminderPayload, kind: string): NoticeView {
  return {
    title: kind === 'activity' ? NOTICE.titleActivity : NOTICE.titleDose,
    time: formatTime(payload.scheduledAt),
    line: lineOf(payload, kind),
    message: '',
    mark: null,
    links: [{ label: NOTICE.detail, to: targetUrl(payload) }],
  }
}

const isUnavailable = (state: DoseState | null, problem: NoticeProblem | null) => problem === 'unavailable' || state?.status === 'canceled'

/** The message of a dose that can still be marked: nothing, or that it is being read, or that it could not be. */
function pendingMessage(state: DoseState | null, problem: NoticeProblem | null): string {
  if (problem === 'unread') return NOTICE.unread
  return state ? '' : NOTICE.checking
}

/** The dose of a reminder that is here, with what its state adds: a message and the actions that still make sense. */
function doseView(payload: ReminderPayload, state: DoseState | null, problem: NoticeProblem | null): NoticeView {
  const kind = kindOf(payload, state)
  const view = baseView(payload, kind)
  if (isUnavailable(state, problem)) return { ...view, message: NOTICE.unavailable, links: [HOME] }
  if (state?.status === 'taken') return { ...view, message: takenMessage(state), links: state.mine ? [...view.links, HOME] : view.links }
  return { ...view, message: pendingMessage(state, problem), mark: state || problem ? markLabel(kind) : null }
}

export function noticeView({ payload, state, problem }: NoticeFacts): NoticeView {
  if (payload === null) return withoutDose(NOTICE.notFound, OPEN)
  if (payload === undefined) return { ...withoutDose(NOTICE.checking, OPEN), links: [] }
  if (problem === 'expired') return withoutDose(NOTICE.expired, OPEN)
  return doseView(payload, state, problem)
}
