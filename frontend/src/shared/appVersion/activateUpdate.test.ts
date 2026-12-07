import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ACTIVATE_TIMEOUT_MS, activateUpdate, type ActivateDeps } from './activateUpdate'

// A worker the page can talk to and watch change state.
class FakeWorker extends EventTarget {
  state: string
  postMessage = vi.fn()
  constructor(state: string) {
    super()
    this.state = state
  }
  become(state: string) {
    this.state = state
    this.dispatchEvent(new Event('statechange'))
  }
}

interface FakeRegistration {
  waiting: FakeWorker | null
  installing: FakeWorker | null
  update: ReturnType<typeof vi.fn>
}

function registration(parts: { waiting?: FakeWorker; installing?: FakeWorker; update?: (reg: FakeRegistration) => Promise<void> | void }) {
  const reg: FakeRegistration = {
    waiting: parts.waiting ?? null,
    installing: parts.installing ?? null,
    update: vi.fn(async () => parts.update?.(reg)),
  }
  return reg as unknown as ServiceWorkerRegistration & FakeRegistration
}

/** Dependencies with a fake service worker container: `change()` is the browser's `controllerchange`. */
function setup(reg: ServiceWorkerRegistration | undefined | Error) {
  const listeners = new Set<() => void>()
  const deps = {
    getRegistration: vi.fn(async () => {
      if (reg instanceof Error) throw reg
      return reg
    }),
    reload: vi.fn(),
    markRequestedUpdate: vi.fn(),
    onControllerChange: vi.fn((listener: () => void) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    }),
  } satisfies ActivateDeps
  return { deps, change: () => [...listeners].forEach((listener) => listener()), listeners }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('activateUpdate (specs/101)', () => {
  it('reloads when there is no registration', async () => {
    const none = setup(undefined)

    await activateUpdate(none.deps)

    expect(none.deps.reload).toHaveBeenCalledTimes(1)
    expect(none.deps.markRequestedUpdate).not.toHaveBeenCalled()
  })

  it('tells the waiting version to take over and leaves the reload to the listener when control changes', async () => {
    const waiting = new FakeWorker('installed')
    const { deps, change, listeners } = setup(registration({ waiting }))

    const done = activateUpdate(deps)
    await vi.advanceTimersByTimeAsync(0)
    expect(deps.markRequestedUpdate).toHaveBeenCalledTimes(1)
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })

    change()
    await done
    await vi.advanceTimersByTimeAsync(ACTIVATE_TIMEOUT_MS * 2)
    expect(deps.reload).not.toHaveBeenCalled()
    expect(listeners.size).toBe(0)
  })

  it('reloads once after the time limit when control never changes', async () => {
    const waiting = new FakeWorker('installed')
    const { deps, listeners } = setup(registration({ waiting }))

    const done = activateUpdate(deps)
    await vi.advanceTimersByTimeAsync(ACTIVATE_TIMEOUT_MS - 1)
    expect(deps.reload).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    await done

    expect(deps.reload).toHaveBeenCalledTimes(1)
    expect(listeners.size).toBe(0)
  })

  it('starts listening before it asks, so a fast change is not missed', async () => {
    const waiting = new FakeWorker('installed')
    const { deps } = setup(registration({ waiting }))
    const order: string[] = []
    deps.onControllerChange.mockImplementation(() => {
      order.push('listen')
      return () => {}
    })
    waiting.postMessage.mockImplementation(() => order.push('ask'))

    const done = activateUpdate(deps)
    await vi.advanceTimersByTimeAsync(ACTIVATE_TIMEOUT_MS)
    await done

    expect(order).toEqual(['listen', 'ask'])
  })

  it('without a waiting version looks for one, and a worker that finishes installing is activated', async () => {
    const installing = new FakeWorker('installing')
    const reg = registration({
      update: (r) => {
        r.installing = installing
      },
    })
    const { deps, change } = setup(reg)

    const done = activateUpdate(deps)
    await vi.advanceTimersByTimeAsync(0)
    expect(reg.update).toHaveBeenCalledTimes(1)
    expect(installing.postMessage).not.toHaveBeenCalled()

    installing.become('installed')
    await vi.advanceTimersByTimeAsync(0)
    expect(installing.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
    change()
    await done
    expect(deps.reload).not.toHaveBeenCalled()
  })

  it('uses a worker that was already installed when the search ended', async () => {
    const found = new FakeWorker('installed')
    const reg = registration({
      update: (r) => {
        r.waiting = found
      },
    })
    const { deps, change } = setup(reg)

    const done = activateUpdate(deps)
    await vi.advanceTimersByTimeAsync(0)
    expect(found.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
    change()
    await done
    expect(deps.reload).not.toHaveBeenCalled()
  })

  it('reloads when nothing new shows up', async () => {
    const nothing = setup(registration({}))

    await activateUpdate(nothing.deps)

    expect(nothing.deps.reload).toHaveBeenCalledTimes(1)
  })

  it('reloads when the new worker never finishes installing', async () => {
    const slow = new FakeWorker('installing')
    const stuck = setup(registration({ installing: slow }))

    const done = activateUpdate(stuck.deps)
    await vi.advanceTimersByTimeAsync(ACTIVATE_TIMEOUT_MS)
    await done

    expect(stuck.deps.reload).toHaveBeenCalledTimes(1)
    expect(slow.postMessage).not.toHaveBeenCalled()
  })

  it('bounds the whole search, including a registration.update() that never answers', async () => {
    const never = setup(registration({ update: () => new Promise<void>(() => {}) }))

    const done = activateUpdate(never.deps)
    await vi.advanceTimersByTimeAsync(ACTIVATE_TIMEOUT_MS - 1)
    expect(never.deps.reload).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    await done

    expect(never.deps.reload).toHaveBeenCalledTimes(1)
    expect(never.deps.markRequestedUpdate).not.toHaveBeenCalled()
  })

  it('a search that finishes after the time limit neither asks the worker to take over nor reloads a second time', async () => {
    const late = new FakeWorker('installed')
    let finish: () => void = () => {}
    const reg = registration({
      update: (r) =>
        new Promise<void>((resolve) => {
          finish = () => {
            r.waiting = late
            resolve()
          }
        }),
    })
    const { deps, listeners } = setup(reg)

    const done = activateUpdate(deps)
    await vi.advanceTimersByTimeAsync(ACTIVATE_TIMEOUT_MS)
    await done
    finish()
    await vi.advanceTimersByTimeAsync(ACTIVATE_TIMEOUT_MS * 2)

    expect(deps.reload).toHaveBeenCalledTimes(1)
    expect(late.postMessage).not.toHaveBeenCalled()
    expect(deps.markRequestedUpdate).not.toHaveBeenCalled()
    expect(listeners.size).toBe(0)
  })

  it('reloads at once when the new worker is discarded', async () => {
    const dropped = new FakeWorker('installing')
    const failed = setup(registration({ installing: dropped }))

    const done = activateUpdate(failed.deps)
    await vi.advanceTimersByTimeAsync(0)
    dropped.become('redundant')
    await done

    expect(failed.deps.reload).toHaveBeenCalledTimes(1)
    expect(dropped.postMessage).not.toHaveBeenCalled()
  })

  it('reloads when the worker it finds was already discarded', async () => {
    const gone = setup(registration({ installing: new FakeWorker('redundant') }))

    await activateUpdate(gone.deps)

    expect(gone.deps.reload).toHaveBeenCalledTimes(1)
    expect(gone.deps.markRequestedUpdate).not.toHaveBeenCalled()
  })

  it('reloads, never throws, when asking for the registration or for an update fails', async () => {
    const broken = setup(new Error('boom'))
    await expect(activateUpdate(broken.deps)).resolves.toBeUndefined()
    expect(broken.deps.reload).toHaveBeenCalledTimes(1)

    const offline = setup(registration({ update: () => Promise.reject(new Error('offline')) }))
    await expect(activateUpdate(offline.deps)).resolves.toBeUndefined()
    expect(offline.deps.reload).toHaveBeenCalledTimes(1)
  })

  it('by default asks the browser: no service worker means a plain reload', async () => {
    vi.stubGlobal('navigator', {})
    const reload = vi.fn()

    await activateUpdate({ reload })

    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('by default listens to the real controllerchange of the browser and stops after', async () => {
    const container = new EventTarget() as EventTarget & { getRegistration: () => Promise<unknown> }
    container.getRegistration = async () => registration({ waiting: new FakeWorker('installed') })
    vi.stubGlobal('navigator', { serviceWorker: container })
    const reload = vi.fn()

    const done = activateUpdate({ reload, markRequestedUpdate: vi.fn() })
    await vi.advanceTimersByTimeAsync(0)
    container.dispatchEvent(new Event('controllerchange'))
    await done

    expect(reload).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(ACTIVATE_TIMEOUT_MS)
    expect(reload).not.toHaveBeenCalled()
  })
})
