import type { BrowserContext, Page } from '@playwright/test'
import { test, expect, seedChild, designs } from './helpers'

// specs/101: a new version of the app WAITS (the service worker no longer activates itself on install) so the one that is open keeps
// its files; «Actualizar» (spec 017) makes the waiting version take over and reloads once; other tabs follow by themselves, unless a
// form holds work. Needs the BUILT app (the service worker precaches only there): `scripts/e2e-local.sh e2e/actualizar-version.spec.ts`.

test.use({ serviceWorkers: 'allow' })

let built = false
test.beforeAll(async ({ request }) => {
  const sw = await request.get('/sw.js')
  built = sw.ok() && (await sw.text()).includes('"url":"index.html"')
})
test.beforeEach(() => {
  test.skip(!built, 'needs the built app: npm run build && npx vite preview --port 5173 --strictPort')
})

/** The service worker is active (its precache done) and controls the page. */
async function serviceWorkerReady(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) await page.reload()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
}

const registrationState = (page: Page) =>
  page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration()
    return {
      waiting: registration?.waiting != null,
      installing: registration?.installing != null,
      active: registration?.active?.scriptURL ?? null,
      controller: navigator.serviceWorker.controller?.scriptURL ?? null,
    }
  })

/**
 * Publishes a «new version»: the browser is given the same worker under another address (a different script URL is always a new
 * worker; Playwright cannot change the bytes of the worker's own update request), and version.json says something else. The context
 * answers version.json, so every page of it sees the same «deployment». Returns once the new worker is installed and waiting.
 */
async function publishNewVersion(context: BrowserContext, page: Page) {
  await context.route('**/version.json*', (route) => route.fulfill({ json: { version: 'e2e-nueva' } }))
  await page.evaluate(async (url) => {
    await navigator.serviceWorker.register(url, { scope: '/' })
  }, `/sw.js?v=${Date.now()}`)
  await expect.poll(async () => (await registrationState(page)).waiting).toBe(true)
}

/** The page asks again whether there is a new version, as it does when the app comes back to the foreground. */
const askForNewVersion = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

/** Counts the navigations of the main frame of a page from now on. */
function countNavigations(page: Page) {
  const state = { count: 0 }
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) state.count += 1
  })
  return state
}

test.describe('Versión nueva que espera (spec 101)', () => {
  test('la versión nueva queda esperando y la abierta conserva sus archivos', async ({ page, context }) => {
    await seedChild(page, { withConsultation: false })
    await page.goto('/home')
    await serviceWorkerReady(page)
    const before = await registrationState(page)
    // One of the build's own scripts, as the page loaded it.
    const script = await page.evaluate(
      () => performance.getEntriesByType('resource').map((e) => e.name).find((name) => /\/assets\/[^/]+\.js$/.test(name)) ?? null,
    )
    expect(script).not.toBeNull()

    await publishNewVersion(context, page)

    const after = await registrationState(page)
    expect(after.waiting).toBe(true)
    expect(after.active).toBe(before.active)
    expect(after.controller).toBe(before.controller)
    expect(await page.evaluate(async (url) => (await caches.match(url!)) !== undefined, script)).toBe(true)
    expect(await page.evaluate(() => sessionStorage.getItem('peditrack.bootRecovery'))).toBeNull()
  })
})
