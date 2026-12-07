import { SKIP_WAITING } from '../offline/swRoutes'
import { markRequestedUpdate } from './controllerChange'
import { reloadApp } from './reload'

/** How long each step waits (the whole search for a new worker, then its taking over) before the page reloads anyway. */
export const ACTIVATE_TIMEOUT_MS = 3000

export interface ActivateDeps {
  getRegistration: () => Promise<ServiceWorkerRegistration | undefined>
  reload: () => void
  markRequestedUpdate: () => void
  /** Listens to the browser's `controllerchange`; returns the function that stops listening. */
  onControllerChange: (listener: () => void) => () => void
}

const browserDeps: ActivateDeps = {
  getRegistration: async () => navigator.serviceWorker?.getRegistration(),
  reload: reloadApp,
  markRequestedUpdate,
  onControllerChange: (listener) => {
    navigator.serviceWorker.addEventListener('controllerchange', listener)
    return () => navigator.serviceWorker.removeEventListener('controllerchange', listener)
  },
}

/** True if `subscribe`'s callback fires before `ms` passes; always stops listening. */
function happensWithin(subscribe: (fire: () => void) => () => void, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false
    let stop = () => {}
    const finish = (happened: boolean) => {
      settled = true
      clearTimeout(timer)
      stop()
      resolve(happened)
    }
    const timer = setTimeout(() => finish(false), ms)
    stop = subscribe(() => finish(true))
    if (settled) stop()
  })
}

/**
 * The version waiting to take over: the one already there or the one an update finds; null if none gets installed in time.
 * The WHOLE search (asking for the update and waiting for the installation) is bounded by `ACTIVATE_TIMEOUT_MS`; whatever it finds
 * afterwards is ignored, so a late answer can't make the page ask a worker to take over or reload a second time.
 */
function findWaiting(registration: ServiceWorkerRegistration): Promise<ServiceWorker | null> {
  return new Promise((resolve) => {
    let over = false
    let stopWatching = () => {}
    const finish = (found: ServiceWorker | null) => {
      if (over) return
      over = true
      clearTimeout(timer)
      stopWatching()
      resolve(found)
    }
    const timer = setTimeout(() => finish(null), ACTIVATE_TIMEOUT_MS)

    const search = async (): Promise<ServiceWorker | null> => {
      if (registration.waiting) return registration.waiting
      await registration.update()
      const candidate = registration.waiting ?? registration.installing
      if (!candidate || over) return null
      await new Promise<void>((settled) => {
        const check = () => {
          if (candidate.state === 'installed' || candidate.state === 'redundant') settled()
        }
        candidate.addEventListener('statechange', check)
        stopWatching = () => candidate.removeEventListener('statechange', check)
        check()
      })
      return candidate.state === 'installed' ? candidate : null
    }
    search().then(finish, () => finish(null))
  })
}

/**
 * «Actualizar» (specs/017, 101): makes the version that waits take over and reloads ONCE. The reload after a take-over belongs to
 * `watchControllerChange`; this one reloads only when there is nothing to take over, or it didn't in time. Never throws.
 */
export async function activateUpdate(overrides: Partial<ActivateDeps> = {}): Promise<void> {
  const deps = { ...browserDeps, ...overrides }
  try {
    const registration = await deps.getRegistration()
    const waiting = registration ? await findWaiting(registration) : null
    if (!waiting) return deps.reload()
    deps.markRequestedUpdate()
    // Listening starts before asking, so a fast take-over is not missed.
    const changed = happensWithin(deps.onControllerChange, ACTIVATE_TIMEOUT_MS)
    waiting.postMessage({ type: SKIP_WAITING })
    if (!(await changed)) deps.reload()
  } catch {
    deps.reload()
  }
}
