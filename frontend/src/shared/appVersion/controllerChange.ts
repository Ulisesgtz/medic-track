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
  let hadController = serviceWorker.controller != null
  // A page that loaded WITHOUT a controller (a hard reload) is a first installation only if no active worker existed when it started.
  // If one did, a later version taking over is a real change and must not be swallowed. The answer is asynchronous: a change that
  // arrives before it resolves is treated as the first installation (ignored), the conservative reading that was always the case.
  if (!hadController) {
    Promise.resolve()
      .then(() => deps.getRegistration())
      .then((registration) => {
        if (registration?.active != null && !firstChangeSeen) hadController = true
      })
      .catch(() => {})
  }
  let reloading = false
  let firstChangeSeen = false
  const onChange = () => {
    firstChangeSeen = true
    if (reloading) return
    // A tab that asked to update reloads even if it started without a controller (a hard-reloaded page): it asked for this change.
    if (requested) {
      reloading = true
      deps.reload()
      return
    }
    if (!hadController) {
      hadController = true
      return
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
