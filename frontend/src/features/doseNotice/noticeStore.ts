import type { ReminderPayload } from '../reminders/notification'

// specs/085 (research R2): the reminder a tap opens travels from the service worker to the screen through a cache of its own, under a
// random id — the address only carries `#<id>`, never the medication, the child or the token. The screen reads it once and deletes
// it; whatever isn't read is cleaned after 24 h (the life of the token). It never leaves the phone.

export const NOTICE_CACHE = 'peditrack-notice'
const KEY_PREFIX = '/__aviso/'
export const NOTICE_MAX_AGE_MS = 24 * 60 * 60 * 1000
const ID_PATTERN = /^[A-Za-z0-9_-]{22}$/

type Storage = Pick<CacheStorage, 'open'>

interface Saved {
  payload: ReminderPayload
  savedAt: number
}

function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function readSaved(cache: Cache, request: Request | string): Promise<Saved | null> {
  const response = await cache.match(request)
  if (!response) return null
  try {
    return (await response.json()) as Saved
  } catch {
    return null
  }
}

/** Deletes the entries older than a day (a reminder tapped long ago, a tab closed before reading). */
async function dropStale(cache: Cache, now: number): Promise<void> {
  for (const request of await cache.keys()) {
    const saved = await readSaved(cache, request)
    if (!saved || now - saved.savedAt > NOTICE_MAX_AGE_MS) await cache.delete(request)
  }
}

/** Keeps the reminder for the screen and says under which id. */
export async function saveNotice(storage: Storage, payload: ReminderPayload, now: number = Date.now()): Promise<string> {
  const cache = await storage.open(NOTICE_CACHE)
  await dropStale(cache, now)
  const id = randomId()
  const saved: Saved = { payload, savedAt: now }
  await cache.put(KEY_PREFIX + id, new Response(JSON.stringify(saved), { headers: { 'Content-Type': 'application/json' } }))
  return id
}

/** Reads the reminder of an id and deletes it; null when there is none, it is a day old or the id is not one of ours. */
export async function takeNotice(storage: Storage, id: string, now: number = Date.now()): Promise<ReminderPayload | null> {
  if (!ID_PATTERN.test(id)) return null
  const cache = await storage.open(NOTICE_CACHE)
  const saved = await readSaved(cache, KEY_PREFIX + id)
  await cache.delete(KEY_PREFIX + id)
  if (!saved || now - saved.savedAt > NOTICE_MAX_AGE_MS) return null
  return saved.payload
}

const readOnce = new Map<string, Promise<ReminderPayload | null>>()

/**
 * `takeNotice` for a screen: the same id gives the same answer while the page lives, so React drawing twice in development (or a
 * hash that repeats) doesn't find the entry already deleted. A reload does: the entry is gone and the screen says it can't find it.
 */
export function takeNoticeOnce(id: string): Promise<ReminderPayload | null> {
  let pending = readOnce.get(id)
  if (!pending) {
    pending = typeof caches === 'undefined' ? Promise.resolve(null) : takeNotice(caches, id).catch(() => null)
    readOnce.set(id, pending)
  }
  return pending
}
