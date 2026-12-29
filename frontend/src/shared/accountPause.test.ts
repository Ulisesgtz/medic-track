import { afterEach, describe, expect, it, vi } from 'vitest'
import { ACCOUNT_PAUSED_EVENT, LEGAL_PENDING_EVENT, noticeAccountPause } from './accountPause'

// specs/070 and specs/111: the two 409s that close the app to the session, told apart by their `error`.

const reply = (status: number, body: string) => new Response(body, { status })

function listen() {
  const paused = vi.fn()
  const pending = vi.fn()
  window.addEventListener(ACCOUNT_PAUSED_EVENT, paused)
  window.addEventListener(LEGAL_PENDING_EVENT, pending)
  stop = () => {
    window.removeEventListener(ACCOUNT_PAUSED_EVENT, paused)
    window.removeEventListener(LEGAL_PENDING_EVENT, pending)
  }
  return { paused, pending }
}
let stop = () => {}
afterEach(() => stop())

describe('noticeAccountPause', () => {
  it('fires the legal event for a pending acceptance, leaving the original answer readable', async () => {
    const heard = listen()
    const response = reply(409, '{"error":"legal_acceptance_pending","message":"x"}')
    await noticeAccountPause(response.clone())
    expect(heard.pending).toHaveBeenCalledTimes(1)
    expect(heard.paused).not.toHaveBeenCalled()
    expect(await response.json()).toEqual({ error: 'legal_acceptance_pending', message: 'x' })
  })

  it('fires the pause event for an account in deletion', async () => {
    const heard = listen()
    await noticeAccountPause(reply(409, '{"error":"account_deletion_pending"}'))
    expect(heard.paused).toHaveBeenCalledTimes(1)
    expect(heard.pending).not.toHaveBeenCalled()
  })

  it.each([
    ['another 409', reply(409, '{"error":"legal_version_outdated"}')],
    ['a 409 that is not JSON', reply(409, 'conflict')],
    ['another status', reply(400, '{"error":"legal_acceptance_pending"}')],
  ])('says nothing for %s', async (_, response) => {
    const heard = listen()
    await noticeAccountPause(response)
    expect(heard.pending).not.toHaveBeenCalled()
    expect(heard.paused).not.toHaveBeenCalled()
  })
})
