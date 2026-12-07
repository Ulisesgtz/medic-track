import { reloadApp } from './reload'
import { hasUnsavedWork } from './unsavedWork'
import { markNewVersionDetected } from './useNewVersion'

export interface WatchDeps {
  serviceWorker: ServiceWorkerContainer | undefined
  reload: () => void
  hasUnsavedWork: () => boolean
  markNewVersionDetected: () => void
  /** The registration of this page's scope, if any (default: the container's `getRegistration`). May reject or be absent. */
  getRegistration: () => Promise<{ active?: unknown } | undefined>
}

// «Actualizar» was tapped in THIS tab: it already confirmed losing what was typed.
let requested = false

export function markRequestedUpdate() {
  requested = true
}

/** For tests: forget that this tab asked to update. */
export function resetRequestedUpdate() {
  requested = false
}

/**
 * Follows the service worker's change of version (specs/101), once, from the app's start. When a new version takes over:
 * the first installation of a page that had no controller is ignored; a tab that asked to update reloads; any other tab reloads
 * only if no form holds work, and otherwise keeps it and shows «Hay una versión nueva». At most one reload per tab.
 */
export function watchControllerChange(overrides: Partial<WatchDeps> = {}): () => void {
  const container = 'serviceWorker' in overrides ? overrides.serviceWorker : typeof navigator === 'undefined' ? undefined : navigator.serviceWorker
  const deps: WatchDeps = {
    serviceWorker: container,
    reload: reloadApp,
    hasUnsavedWork,
    markNewVersionDetected,
    getRegistration: async () => container?.getRegistration?.(),
    ...overrides,
  }
  const serviceWorker = deps.serviceWorker
  if (!serviceWorker) return () => {}

  // The first installation's take-over (a page that started without a controller) is ignored ONCE; any later version in the same
  // page is followed like in any other tab.
  const startedWithController = serviceWorker.controller != null
  // A page that loaded WITHOUT a controller (a hard reload) asks which worker is active. On a REAL first installation the browser
  // sets `registration.active` before `clients.claim()` fires the first `controllerchange`, so its presence alone proves nothing:
  // what matters is its IDENTITY. If the worker that takes over is that same one, it is the first installation claiming the page;
  // if it is a different one, a real new version replaced it. The answer is asynchronous: a change that arrives before it resolves
  // is treated as the first installation (ignored).
  let observedActive: unknown = null
  if (!startedWithController) {
    Promise.resolve()
      .then(() => deps.getRegistration())
      .then((registration) => {
        if (!firstChangeSeen) observedActive = registration?.active ?? null
      })
      .catch(() => {})
  }
  let reloading = false
  let firstChangeSeen = false
  const onChange = () => {
    const isFirstChange = !firstChangeSeen
    firstChangeSeen = true
    if (reloading) return
    // A tab that asked to update reloads even if it started without a controller (a hard-reloaded page): it asked for this change.
    if (requested) {
      reloading = true
      deps.reload()
      return
    }
    if (!startedWithController && isFirstChange) {
      const replacedObserved = observedActive != null && serviceWorker.controller !== observedActive
      if (!replacedObserved) return
    }
    if (!deps.hasUnsavedWork()) {
      reloading = true
      deps.reload()
    } else {
      deps.markNewVersionDetected()
    }
  }
  serviceWorker.addEventListener('controllerchange', onChange)
  return () => serviceWorker.removeEventListener('controllerchange', onChange)
}
