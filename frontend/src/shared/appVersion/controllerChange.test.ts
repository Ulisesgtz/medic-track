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

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

function setup(controller: unknown, unsaved = false, getRegistration?: () => Promise<{ active?: unknown } | undefined>) {
  const serviceWorker = container(controller)
  const deps = {
    ...(getRegistration ? { getRegistration } : {}),
    serviceWorker,
    reload: vi.fn(),
    hasUnsavedWork: vi.fn(() => unsaved),
    markNewVersionDetected: vi.fn(),
  }
  const stop = watchControllerChange(deps)
  const change = () => serviceWorker.dispatchEvent(new Event('controllerchange'))
  return { deps, change, stop, serviceWorker }
}

afterEach(() => {
  vi.mocked(reloadApp).mockClear()
  resetRequestedUpdate()
  vi.unstubAllGlobals()
})

describe('watchControllerChange (specs/101)', () => {
  it('a hard-reloaded tab with an active worker already installed follows the first change: reloads when it holds nothing', async () => {
    const { deps, change } = setup(null, false, async () => ({ active: {} }))
    await settle()

    change()

    expect(deps.reload).toHaveBeenCalledTimes(1)
  })

  it('a hard-reloaded tab with an active worker already installed keeps its form and shows the notice', async () => {
    const { deps, change } = setup(null, true, async () => ({ active: {} }))
    await settle()

    change()

    expect(deps.reload).not.toHaveBeenCalled()
    expect(deps.markNewVersionDetected).toHaveBeenCalledTimes(1)
  })

  it('a first installation whose worker is already active when the lookup answers is not a version change', async () => {
    const worker = {}
    const { deps, change, serviceWorker } = setup(null, false, async () => ({ active: worker }))
    await settle()

    ;(serviceWorker as unknown as { controller: unknown }).controller = worker
    change()

    expect(deps.reload).not.toHaveBeenCalled()
    expect(deps.markNewVersionDetected).not.toHaveBeenCalled()
    change() // a later version is followed
    expect(deps.reload).toHaveBeenCalledTimes(1)
  })

  it('a different worker than the observed one taking over reloads when nothing is typed', async () => {
    const { deps, change, serviceWorker } = setup(null, false, async () => ({ active: {} }))
    await settle()

    ;(serviceWorker as unknown as { controller: unknown }).controller = {}
    change()

    expect(deps.reload).toHaveBeenCalledTimes(1)
  })

  it('a different worker than the observed one keeps the form and shows the notice', async () => {
    const { deps, change, serviceWorker } = setup(null, true, async () => ({ active: {} }))
    await settle()

    ;(serviceWorker as unknown as { controller: unknown }).controller = {}
    change()

    expect(deps.reload).not.toHaveBeenCalled()
    expect(deps.markNewVersionDetected).toHaveBeenCalledTimes(1)
  })

  it('a registration with no active worker is a first installation: the first change is ignored', async () => {
    const { deps, change } = setup(null, false, async () => ({ active: null }))
    await settle()

    change()

    expect(deps.reload).not.toHaveBeenCalled()
  })

  it('a change that arrives before the registration answers is treated as the first installation', async () => {
    let answer!: (value: { active: unknown }) => void
    const { deps, change } = setup(null, false, () => new Promise((resolve) => (answer = resolve)))

    await Promise.resolve() // the lookup has started but not answered
    change()
    answer({ active: {} })
    await settle()

    expect(deps.reload).not.toHaveBeenCalled()
    change() // a later version is followed
    expect(deps.reload).toHaveBeenCalledTimes(1)
  })

  it('a failing or empty registration lookup keeps the first-installation rule', async () => {
    for (const lookup of [async () => Promise.reject(new Error('x')), async () => undefined]) {
      const { deps, change } = setup(null, false, lookup)
      await settle()

      change()

      expect(deps.reload).not.toHaveBeenCalled()
    }
  })

  it('a lookup that throws synchronously keeps the first-installation rule', async () => {
    const { deps, change } = setup(null, false, () => {
      throw new Error('x')
    })
    await settle()

    change()

    expect(deps.reload).not.toHaveBeenCalled()
  })

  it('by default asks the browser container for its registration', async () => {
    const serviceWorker = container(null)
    ;(serviceWorker as unknown as { getRegistration: () => Promise<unknown> }).getRegistration = vi.fn(async () => ({ active: {} }))
    vi.stubGlobal('navigator', { serviceWorker })
    const stop = watchControllerChange()
    await settle()

    serviceWorker.dispatchEvent(new Event('controllerchange'))

    expect(reloadApp).toHaveBeenCalledTimes(1)
    stop()
  })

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
