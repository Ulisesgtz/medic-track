import { afterEach, describe, expect, it, vi } from 'vitest'
import { markRequestedUpdate, resetRequestedUpdate, watchControllerChange } from './controllerChange'
import { reloadApp } from './reload'

vi.mock('./reload', () => ({ reloadApp: vi.fn() }))

/** A service worker container: an event target with the `controller` the page started with. */
function container(controller: unknown) {
  const target = new EventTarget() as EventTarget & { controller: unknown }
  target.controller = controller
  return target as unknown as ServiceWorkerContainer & EventTarget
}

function setup(controller: unknown, unsaved = false) {
  const serviceWorker = container(controller)
  const deps = {
    serviceWorker,
    reload: vi.fn(),
    hasUnsavedWork: vi.fn(() => unsaved),
    markNewVersionDetected: vi.fn(),
  }
  const stop = watchControllerChange(deps)
  const change = () => serviceWorker.dispatchEvent(new Event('controllerchange'))
  return { deps, change, stop }
}

afterEach(() => {
  vi.mocked(reloadApp).mockClear()
  resetRequestedUpdate()
  vi.unstubAllGlobals()
})

describe('watchControllerChange (specs/101)', () => {
  it('after the first installation, a later new version is followed like in any other tab', () => {
    const { deps, change } = setup(null)

    change() // the first installation takes the page: ignored
    change() // a later version takes over while the same page is still open

    expect(deps.reload).toHaveBeenCalledTimes(1)
  })

  it('a first-visit tab that asked to update reloads when the new version takes over', () => {
    const { deps, change } = setup(null, true)

    change() // the first installation takes the page
    markRequestedUpdate()
    change()

    expect(deps.reload).toHaveBeenCalledTimes(1)
  })

  it('a tab without a controller that asked to update reloads on the first change', () => {
    const { deps, change } = setup(null, true)

    markRequestedUpdate()
    change()

    expect(deps.reload).toHaveBeenCalledTimes(1)
    change()
    expect(deps.reload).toHaveBeenCalledTimes(1)
  })

  it('ignores the first installation: a page without a controller at start does not reload when it gets one', () => {
    const { deps, change } = setup(null)

    change()

    expect(deps.reload).not.toHaveBeenCalled()
    expect(deps.markNewVersionDetected).not.toHaveBeenCalled()
  })

  it('reloads when this tab asked to update, even with work in a form', () => {
    const { deps, change } = setup({}, true)
    markRequestedUpdate()

    change()

    expect(deps.reload).toHaveBeenCalledTimes(1)
    expect(deps.markNewVersionDetected).not.toHaveBeenCalled()
  })

  it('reloads another tab that holds nothing to lose', () => {
    const { deps, change } = setup({}, false)

    change()

    expect(deps.reload).toHaveBeenCalledTimes(1)
    expect(deps.markNewVersionDetected).not.toHaveBeenCalled()
  })

  it('reloads only once for repeated changes', () => {
    const { deps, change } = setup({})

    change()
    change()

    expect(deps.reload).toHaveBeenCalledTimes(1)
  })

  it('keeps a form with work: no reload, and the new-version notice is turned on', () => {
    const { deps, change } = setup({}, true)

    change()

    expect(deps.reload).not.toHaveBeenCalled()
    expect(deps.markNewVersionDetected).toHaveBeenCalledTimes(1)
  })

  it('stops listening when asked', () => {
    const { deps, change, stop } = setup({})

    stop()
    change()

    expect(deps.reload).not.toHaveBeenCalled()
  })

  it('does nothing, and does not throw, without service worker support', () => {
    const stop = watchControllerChange({ serviceWorker: undefined, reload: vi.fn() })

    expect(typeof stop).toBe('function')
    expect(() => stop()).not.toThrow()
  })

  it('by default uses the browser container and the app reload', () => {
    const serviceWorker = container({})
    vi.stubGlobal('navigator', { serviceWorker })
    const stop = watchControllerChange()

    serviceWorker.dispatchEvent(new Event('controllerchange'))

    expect(reloadApp).toHaveBeenCalledTimes(1)
    stop()
  })

  it('the default when there is no navigator at all is to do nothing', () => {
    vi.stubGlobal('navigator', undefined)

    expect(() => watchControllerChange()()).not.toThrow()
  })

  it('the default for a browser without the container is to do nothing', () => {
    vi.stubGlobal('navigator', {})

    expect(() => watchControllerChange()()).not.toThrow()
  })
})
