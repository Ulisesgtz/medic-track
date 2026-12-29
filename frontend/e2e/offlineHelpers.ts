import type { BrowserContext, Page } from '@playwright/test'
import { expect } from './helpers'

// specs/067: what a test needs to be «the app installed on a phone», shared by the specs that go offline.

export const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

/** The page runs as the app installed on the home screen (there is no real «display-mode» to emulate). */
export async function asInstalledApp(context: BrowserContext) {
  await context.addInitScript(() => {
    const original = window.matchMedia.bind(window)
    window.matchMedia = (query: string) =>
      query.includes('display-mode: standalone') ? ({ matches: true, media: query, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList) : original(query)
  })
}

/** The service worker is active (its precache done) and controls the page. */
export async function serviceWorkerReady(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) await page.reload()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
}

/** The answers the phone kept (keys only). */
export async function keptKeys(page: Page): Promise<string[]> {
  return page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const req = indexedDB.open('peditrack-offline')
        req.onerror = () => resolve([])
        req.onsuccess = () => {
          const db = req.result
          if (!db.objectStoreNames.contains('queries')) return resolve([])
          const keys = db.transaction('queries').objectStore('queries').getAllKeys()
          keys.onsuccess = () => resolve((keys.result as string[]).filter((k) => k !== '__meta__'))
          keys.onerror = () => resolve([])
        }
      }),
  )
}
