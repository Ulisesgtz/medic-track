import { test, expect, designs } from './helpers'

// bugfix/090: after a deploy the host answers a file that no longer exists with the index.html (200, text/html). The app's entry
// script then fails and React never mounts (blank screen on the installed app). public/boot-guard.js recovers once: clears the
// service workers and caches and reloads. Needs the BUILT app (the guard is copied by `vite build`; the dev server serves
// /src/main.tsx, not /assets/index-*.js): CI and scripts/e2e-local.sh serve `vite preview`.

test.describe('App tras un despliegue (archivo de entrada que ya no existe)', () => {
  for (const design of designs) {
    test(`se recupera sola y muestra la pantalla de entrada — diseño ${design.name}`, async ({ page, request }) => {
      const html = await (await request.get('/')).text()
      test.skip(!/\/assets\/index-[^"']+\.js/.test(html), 'needs the built app: npm run build && npx vite preview --port 5173 --strictPort')

      await page.setViewportSize(design.viewport)
      let served = 0
      await page.route(/\/assets\/index-[^/]+\.js$/, async (route) => {
        served += 1
        if (served === 1) {
          await route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html><body><div id="root"></div></body></html>' })
        } else {
          await route.continue()
        }
      })

      await page.goto('/login')
      await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible({ timeout: 15_000 })
      expect(served).toBeGreaterThanOrEqual(2)
    })
  }
})
