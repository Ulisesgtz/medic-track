import { reloadApp } from './reload'
import { hasUnsavedWork } from './unsavedWork'
import { markNewVersionDetected } from './useNewVersion'

export interface WatchDeps {
  serviceWorker: ServiceWorkerContainer | undefined
  reload: () => void
  hasUnsavedWork: () => boolean
  markNewVersionDetected: () => void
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
  const deps: WatchDeps = {
    serviceWorker: typeof navigator === 'undefined' ? undefined : navigator.serviceWorker,
    reload: reloadApp,
    hasUnsavedWork,
    markNewVersionDetected,
    ...overrides,
  }
  const serviceWorker = deps.serviceWorker
  if (!serviceWorker) return () => {}

  // The first installation's take-over (a page that started without a controller) is ignored ONCE; any later version in the same
  // page is followed like in any other tab.
  let hadController = serviceWorker.controller != null
  let reloading = false
  const onChange = () => {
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
