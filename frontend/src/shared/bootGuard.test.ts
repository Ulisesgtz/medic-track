/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'

// public/boot-guard.js: recovers once per session when the app's own files fail to load (bugfix/090).
const code = readFileSync(`${process.cwd()}/public/boot-guard.js`, 'utf8')

type Handler = (e: unknown) => void

function setup(opts: { sw?: boolean; caches?: boolean; marked?: boolean; offline?: boolean } = {}) {
  const { sw = true, caches = true, marked = false, offline = false } = opts
  const handlers: Record<string, Handler> = {}
  const store: Record<string, string> = marked ? { 'peditrack.bootRecovery': '1' } : {}
  const unregister = vi.fn(() => Promise.resolve(true))
  const del = vi.fn(() => Promise.resolve(true))
  const reload = vi.fn()
  const win: Record<string, unknown> = {
    addEventListener: (type: string, fn: Handler) => {
      handlers[type] = fn
    },
  }
  const navigatorMock = {
    onLine: !offline,
    ...(sw ? { serviceWorker: { getRegistrations: () => Promise.resolve([{ unregister }, { unregister }]) } } : {}),
  }
  const cachesMock = caches ? { keys: () => Promise.resolve(['a', 'b']), delete: del } : undefined
  const sessionStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => {
      store[k] = v
    },
    removeItem: (k: string) => {
      delete store[k]
    },
  }
  const location = { origin: 'http://localhost', href: 'http://localhost/', reload }
  new Function('window', 'navigator', 'caches', 'sessionStorage', 'location', code)(
    win,
    navigatorMock,
    cachesMock,
    sessionStorage,
    location,
  )
  const flush = () => new Promise((r) => setTimeout(r, 0))
  return { handlers, win, store, unregister, del, reload, flush }
}

const failing = (tagName: string, attr: 'src' | 'href', url: string) => ({
  target: { tagName, [attr]: url, rel: 'stylesheet' },
  preventDefault: vi.fn(),
})

describe('boot-guard', () => {
  it('recovers when an /assets script fails: unregisters workers, clears caches, reloads', async () => {
    const t = setup()
    t.handlers.error(failing('SCRIPT', 'src', 'http://localhost/assets/index-abc.js'))
    await t.flush()
    expect(t.unregister).toHaveBeenCalledTimes(2)
    expect(t.del).toHaveBeenCalledTimes(2)
    expect(t.reload).toHaveBeenCalledTimes(1)
    expect(t.store['peditrack.bootRecovery']).toBe('1')
  })

  it('recovers when an /assets stylesheet fails', async () => {
    const t = setup()
    t.handlers.error(failing('LINK', 'href', 'http://localhost/assets/index-abc.css'))
    await t.flush()
    expect(t.reload).toHaveBeenCalledTimes(1)
  })

  it('does nothing without a connection: the saved copy is what opens the app offline (specs/067)', async () => {
    const t = setup({ offline: true })
    t.handlers.error(failing('SCRIPT', 'src', 'http://localhost/assets/index-abc.js'))
    t.handlers['vite:preloadError']({ preventDefault: vi.fn() })
    await t.flush()
    expect(t.unregister).not.toHaveBeenCalled()
    expect(t.del).not.toHaveBeenCalled()
    expect(t.reload).not.toHaveBeenCalled()
    expect(t.store['peditrack.bootRecovery']).toBeUndefined()
  })

  it('recovers only once per session', async () => {
    const t = setup({ marked: true })
    t.handlers.error(failing('SCRIPT', 'src', 'http://localhost/assets/x.js'))
    await t.flush()
    expect(t.reload).not.toHaveBeenCalled()
    expect(t.unregister).not.toHaveBeenCalled()
  })

  it('ignores other origins, other paths and other elements', async () => {
    const t = setup()
    t.handlers.error(failing('SCRIPT', 'src', 'https://other.example/assets/x.js'))
    t.handlers.error(failing('SCRIPT', 'src', 'http://localhost/other/x.js'))
    t.handlers.error(failing('IMG', 'src', 'http://localhost/assets/x.png'))
    t.handlers.error({ target: {} })
    await t.flush()
    expect(t.reload).not.toHaveBeenCalled()
  })

  it('recovers on vite:preloadError and prevents the default', async () => {
    const t = setup()
    const event = { preventDefault: vi.fn() }
    t.handlers['vite:preloadError'](event)
    await t.flush()
    expect(event.preventDefault).toHaveBeenCalled()
    expect(t.reload).toHaveBeenCalledTimes(1)
  })

  it('still reloads without service workers or Cache Storage', async () => {
    const t = setup({ sw: false, caches: false })
    t.handlers.error(failing('SCRIPT', 'src', 'http://localhost/assets/x.js'))
    await t.flush()
    expect(t.reload).toHaveBeenCalledTimes(1)
  })

  it('__peditrackBooted clears the mark only after 30 s, so a permanent failure never loops', async () => {
    vi.useFakeTimers()
    try {
      const t = setup({ marked: true })
      ;(t.win.__peditrackBooted as () => void)()
      expect(t.store['peditrack.bootRecovery']).toBe('1')
      t.handlers.error(failing('SCRIPT', 'src', 'http://localhost/assets/x.js'))
      await vi.advanceTimersByTimeAsync(0)
      expect(t.reload).not.toHaveBeenCalled()

      await vi.advanceTimersByTimeAsync(30_000)
      expect(t.store['peditrack.bootRecovery']).toBeUndefined()
      t.handlers.error(failing('SCRIPT', 'src', 'http://localhost/assets/x.js'))
      await vi.advanceTimersByTimeAsync(0)
      expect(t.reload).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })
})
