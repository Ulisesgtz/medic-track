import { describe, expect, it } from 'vitest'
import type { ReminderPayload } from '../reminders/notification'
import type { DoseState } from './api'
import { NOTICE } from './doseNoticeText'
import { noticeView } from './noticeView'

const at = (hour: number, minute = 0) => new Date(2026, 11, 1, hour, minute).toISOString()
const payload = (extra: Partial<ReminderPayload> = {}): ReminderPayload => ({
  kind: 'detailed', doseId: 'd1', consultationId: 'c1', scheduledAt: at(8), medication: 'Amoxicilina', child: 'Mateo', actionToken: 't', ...extra,
})
const state = (extra: Partial<DoseState> = {}): DoseState => ({ status: 'due', kind: 'medication', scheduledAt: at(8), takenBy: null, mine: false, ...extra })

describe('noticeView', () => {
  it('says nothing about the dose while the reminder is being read', () => {
    const view = noticeView({ payload: undefined, state: null, problem: null })
    expect(view.message).toBe(NOTICE.checking)
    expect(view.links).toEqual([])
    expect(view.mark).toBeNull()
  })

  it('cannot find a reminder that is not there, and offers to open the app', () => {
    const view = noticeView({ payload: null, state: null, problem: null })
    expect(view.message).toBe(NOTICE.notFound)
    expect(view.links).toEqual([{ label: NOTICE.open, to: '/home' }])
  })

  it('says the reminder expired', () => {
    const view = noticeView({ payload: payload(), state: null, problem: 'expired' })
    expect(view.message).toBe(NOTICE.expired)
    expect(view.mark).toBeNull()
    expect(view.links[0].label).toBe(NOTICE.open)
  })

  it('offers «Tomada» for a dose that can be marked, in every pending state', () => {
    for (const status of ['pending', 'due', 'unregistered'] as const) {
      const view = noticeView({ payload: payload(), state: state({ status }), problem: null })
      expect(view.mark).toBe('Tomada')
      expect(view.message).toBe('')
      expect(view.time).toMatch(/^\d\d:\d\d$/)
      expect(view.line).toBe('Amoxicilina · Mateo')
      expect(view.links).toEqual([{ label: NOTICE.detail, to: '/consultations/c1' }])
    }
  })

  it('says «Realizado» for an activity and keeps a generic reminder generic', () => {
    const activity = payload({ kind: 'generic', medication: undefined, child: undefined, source: 'activity', consultationId: undefined, routineId: 'r1' })
    const view = noticeView({ payload: activity, state: state({ kind: 'activity' }), problem: null })
    expect(view.mark).toBe('Realizado')
    expect(view.title).toBe(NOTICE.titleActivity)
    expect(view.line).toBe(NOTICE.genericActivity)
    expect(view.links[0].to).toBe('/actividades/r1')
    expect(noticeView({ payload: payload({ kind: 'generic', medication: undefined }), state: state(), problem: null }).line).toBe(NOTICE.genericDose)
  })

  it('knows an activity from the reminder while the state is not read yet', () => {
    expect(noticeView({ payload: payload({ source: 'activity' }), state: null, problem: 'unread' }).mark).toBe('Realizado')
  })

  it('waits for the state before offering the mark, and offers it anyway when the state could not be read', () => {
    const waiting = noticeView({ payload: payload(), state: null, problem: null })
    expect(waiting.mark).toBeNull()
    expect(waiting.message).toBe(NOTICE.checking)
    const unread = noticeView({ payload: payload(), state: null, problem: 'unread' })
    expect(unread.mark).toBe('Tomada')
    expect(unread.message).toBe(NOTICE.unread)
  })

  it('says the hour the person marked it, and who when it was somebody else', () => {
    const mine = noticeView({ payload: payload(), state: state({ status: 'taken', mine: true, takenBy: { name: 'Ana', at: at(8, 2) } }), problem: null })
    expect(mine.message).toBe('Marcada a las 08:02')
    expect(mine.mark).toBeNull()
    expect(mine.links.map((l) => l.label)).toEqual([NOTICE.detail, NOTICE.home])

    const other = noticeView({ payload: payload(), state: state({ status: 'taken', takenBy: { name: 'Luis', at: at(8, 1) } }), problem: null })
    expect(other.message).toBe('Ya está marcada · por Luis, 08:01')
    expect(other.mark).toBeNull()
    expect(other.links.map((l) => l.label)).toEqual([NOTICE.detail])
  })

  it('says a canceled dose is no longer available, from the state or from the refused mark', () => {
    for (const facts of [{ state: state({ status: 'canceled' }), problem: null }, { state: null, problem: 'unavailable' as const }]) {
      const view = noticeView({ payload: payload(), ...facts })
      expect(view.message).toBe(NOTICE.unavailable)
      expect(view.mark).toBeNull()
      expect(view.links).toEqual([{ label: NOTICE.home, to: '/home' }])
    }
  })
})
