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
 * Lets the pages of a context be told a version is published: their `fetch` of /version.json answers «e2e-nueva» while the page's
 * `__newVersion` is true. (Not `context.route`: WebKit's Playwright doesn't see the requests of a page a service worker controls.)
 * Call it before the first `goto` of the test.
 */
async function versionFeed(context: BrowserContext) {
  await context.addInitScript(() => {
    const original = window.fetch.bind(window)
    window.fetch = (input, init) =>
      String(input instanceof Request ? input.url : input).includes('/version.json') && (window as unknown as { __newVersion?: boolean }).__newVersion
        ? Promise.resolve(new Response(JSON.stringify({ version: 'e2e-nueva' }), { headers: { 'content-type': 'application/json' } }))
        : original(input, init)
  })
}

const setPublished = (page: Page, on: boolean) => page.evaluate((value) => void ((window as unknown as { __newVersion?: boolean }).__newVersion = value), on)

/**
 * Publishes a «new version»: the browser is given the same worker under another address (a different script URL is always a new
 * worker; Playwright cannot change the bytes of the worker's own update request), and /version.json says something else. Returns
 * once the new worker is installed and waiting.
 */
async function publishNewVersion(page: Page) {
  await setPublished(page, true)
  await page.evaluate(async (url) => {
    await navigator.serviceWorker.register(url, { scope: '/' })
  }, `/sw.js?v=${Date.now()}`)
  await expect.poll(async () => (await registrationState(page)).waiting).toBe(true)
}

/** The page asks again whether there is a new version, as it does when the app comes back to the foreground. */
const askForNewVersion = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

/**
 * Counts the page loads (the first one and every reload) from now on; the app's own route changes don't count. Firefox also fires a
 * `load` for the new page's initial `about:blank` (seen with the address of each event: `about:blank`, then the app's, then nothing
 * else), which is not a navigation of the app, so it is left out.
 */
function countNavigations(page: Page) {
  const state = { count: 0 }
  page.on('load', () => {
    if (page.url() !== 'about:blank') state.count += 1
  })
  return state
}

/** The page is controlled by a service worker (the first installation claims it at once, without a reload). */
// (Up to 20 s: the first install downloads the whole precache, and on a cold Firefox that can take longer than the default 5 s.)
const controlled = (page: Page) =>
  expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 20_000 }).toBe(true)


const updateButton = (page: Page) => page.getByRole('status').getByRole('button', { name: 'Actualizar' })

for (const design of designs) {
  test.describe(`Actualizar (spec 101) — ${design.name}`, () => {
    test.use({ viewport: design.viewport })

    test('la versión nueva queda esperando y la abierta conserva sus archivos', async ({ page, context }) => {
      await versionFeed(context)
      await seedChild(page, { withConsultation: false })
      await page.goto('/home')
      await serviceWorkerReady(page)
      const before = await registrationState(page)
      // One of the build's own scripts, as the page loaded it.
      const script = await page.evaluate(
        () => performance.getEntriesByType('resource').map((e) => e.name).find((name) => /\/assets\/[^/]+\.js$/.test(name)) ?? null,
      )
      expect(script).not.toBeNull()

      await publishNewVersion(page)

      const after = await registrationState(page)
      expect(after.waiting).toBe(true)
      expect(after.active).toBe(before.active)
      expect(after.controller).toBe(before.controller)
      expect(await page.evaluate(async (url) => (await caches.match(url!)) !== undefined, script)).toBe(true)
      expect(await page.evaluate(() => sessionStorage.getItem('peditrack.bootRecovery'))).toBeNull()
    })

    test('la primera visita queda controlada sin recargar la página', async ({ browser }) => {
      const context = await browser.newContext({ serviceWorkers: 'allow', viewport: design.viewport })
      const page = await context.newPage()
      const navigations = countNavigations(page)

      await page.goto('/login')
      await controlled(page)
      await page.waitForTimeout(1500)

      expect(navigations.count).toBe(1)
      await context.close()
    })

    test('cerrar la app y volver a abrirla trae la versión nueva', async ({ page, context }) => {
      await versionFeed(context)
      await seedChild(page, { withConsultation: false })
      await page.goto('/home')
      await serviceWorkerReady(page)
      // A page that stays so the context lives while the first one closes.
      const keeper = await context.newPage()
      await keeper.goto('/login')
      await publishNewVersion(page)
      await keeper.close()
      await setPublished(page, false)

      await page.close()
      const reopened = await context.newPage()
      await reopened.goto('/home')

      await expect(reopened.getByText('Mateo').first()).toBeVisible()
      // The version that was waiting is the active one. (`waiting` is not checked: the plugin's registerSW.js registers `/sw.js` on every
      // load, and to the browser that address is not the one this test published, so it queues its own copy.)
      await expect.poll(async () => (await registrationState(reopened)).active).toContain('sw.js?v=')
      expect(await reopened.evaluate(() => sessionStorage.getItem('peditrack.bootRecovery'))).toBeNull()
    })

    test('«Actualizar» activa la versión que espera y recarga una sola vez', async ({ page, context }) => {
      await versionFeed(context)
      await seedChild(page, { withConsultation: false })
      await page.goto('/home')
      await serviceWorkerReady(page)
      await publishNewVersion(page)
      await askForNewVersion(page)
      await expect(updateButton(page)).toBeVisible()
      await setPublished(page, false)
      const navigations = countNavigations(page)

      await updateButton(page).click()

      await expect.poll(() => navigations.count).toBe(1)
      await expect(page.getByText('Mateo').first()).toBeVisible()
      await page.waitForTimeout(1500)
      expect(navigations.count).toBe(1)
      // The published version took over (`waiting` is not checked, see the close-and-reopen test).
      expect((await registrationState(page)).active).toContain('sw.js?v=')
      await expect(page.getByText('Hay una versión nueva')).toHaveCount(0)
    })

    test('otras pestañas: la vacía recarga sola; la que tiene un formulario conserva lo escrito y avisa', async ({ page, context }) => {
      await versionFeed(context)
      const { childId } = await seedChild(page, { withConsultation: false })
      await page.goto('/home')
      await serviceWorkerReady(page)

      const withForm = await context.newPage()
      await withForm.goto(`/children/${childId}/consultations/new`)
      await controlled(withForm)
      await withForm.getByLabel('Doctor').fill('Dra. Laura Cázares')
      const empty = await context.newPage()
      await empty.goto('/home')
      await controlled(empty)
      const formNavigations = countNavigations(withForm)
      const emptyNavigations = countNavigations(empty)

      await publishNewVersion(page)
      await askForNewVersion(page)
      await expect(updateButton(page)).toBeVisible()
      await setPublished(page, false)
      await updateButton(page).click()

      await expect.poll(() => emptyNavigations.count).toBe(1)
      await expect(withForm.getByText('Hay una versión nueva')).toBeVisible()
      expect(formNavigations.count).toBe(0)
      await expect(withForm.getByLabel('Doctor')).toHaveValue('Dra. Laura Cázares')

      await updateButton(withForm).click()
      await expect(withForm.getByRole('dialog', { name: '¿Actualizar ahora?' })).toBeVisible()
      expect(formNavigations.count).toBe(0)
    })
  })
}
