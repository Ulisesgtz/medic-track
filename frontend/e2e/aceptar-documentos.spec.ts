import type { Locator, Page } from '@playwright/test'
import { expectNoA11yViolations } from './a11y'
import { createClerkUser } from './clerkApi'
import { asInstalledApp, IPHONE, keptKeys, serviceWorkerReady } from './offlineHelpers'
import {
  allowClerkOn,
  currentAcceptance,
  designs,
  expect,
  fillSignup,
  finishEmailVerificationIfAsked,
  invitationUrl,
  inviteViaApi,
  localToday,
  makeAcceptancePending,
  PNG_BASE64,
  queryDb,
  secondPerson,
  seedAccount,
  seedActiveSubscription,
  seedChild,
  signInAs,
  stubBrowserPush,
  test,
  tickAcceptance,
  uniqueEmail,
} from './helpers'

// specs/111, history 1 (T027): no account is created without accepting the Terms and the privacy notice, by any of the three paths,
// and what was accepted stays on record. History 2 (T030): «Mi cuenta» says when and opens both documents. At 390 and 1280 px,
// with the real Clerk development instance. History 3 (T041), further down: an account that owes an acceptance. The download with the acceptances is covered by the Go tests (dataexport/legal_test.go).

const MISSING = 'Marca esta casilla para continuar.'
const TITLES = { terms: 'Términos y condiciones', privacy: 'Aviso de privacidad' }

const boxes = (page: Page) => page.getByRole('group', { name: 'Antes de crear tu cuenta' }).getByRole('checkbox')

/** Every `POST /accounts` the page sends from now on. */
function accountPosts(page: Page) {
  const sent: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/accounts') sent.push(request.url())
  })
  return sent
}

/** Sending without the boxes: the three say so, the first one takes the focus and no account is asked for. */
async function expectRefusedWithoutTheBoxes(page: Page, button: string, posts: string[]) {
  await expect(boxes(page)).toHaveCount(3)
  for (const box of await boxes(page).all()) await expect(box).not.toBeChecked()
  await page.getByRole('button', { name: button }).click()
  await expect(page.getByText(MISSING)).toHaveCount(3)
  await expect(boxes(page).first()).toBeFocused()
  expect(posts).toEqual([])
}

const acceptances = (email: string) =>
  queryDb<{ terms_version: string; privacy_version: string; consent_version: string }>(
    `SELECT l.terms_version, l.privacy_version, l.consent_version
       FROM legal_acceptances l JOIN accounts a ON a.id = l.account_id WHERE a.email = $1`,
    [email],
  )

/** One row, with the three versions the API calls current. */
async function expectOnRecord(page: Page, email: string) {
  const current = await currentAcceptance(page.context().request)
  expect(await acceptances(email)).toEqual([
    { terms_version: current.termsVersion, privacy_version: current.privacyVersion, consent_version: current.consentVersion },
  ])
}

/** Opens a document from the first box, reads it and closes it: the focus goes back to the link. */
async function readFromTheBoxes(page: Page, title: string) {
  const link = boxes(page).first().locator('..').getByRole('link', { name: title })
  await link.click()
  const dialog = page.getByRole('dialog', { name: title })
  await expect(dialog.getByText(/^Versión del \d{1,2} de \w+ de \d{4}$/)).toBeVisible()
  await expect(dialog.getByRole('heading', { level: 3 }).first()).toBeVisible()
  await expectNoA11yViolations(page, `la ventana de ${title}`)
  await dialog.getByRole('button', { name: 'Cerrar' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(link).toBeFocused()
}

/** Where a sentence wraps, every line of each document link answers to its own link, not to the one on the next line. */
async function expectLinksDoNotOverlap(page: Page) {
  const links = page.getByRole('group', { name: 'Antes de crear tu cuenta' }).getByRole('link')
  await expect(links).toHaveCount(2)
  await links.first().scrollIntoViewIfNeeded()
  const covered = await links.evaluateAll((all) =>
    all.flatMap((link) =>
      Array.from(link.getClientRects()).flatMap(({ left, top, width, height }) =>
        [0.1, 0.5, 0.9].flatMap((x) => [0.3, 0.5, 0.7].map((y) => document.elementFromPoint(left + width * x, top + height * y)))
          .filter((hit) => hit !== link)
          .map(() => link.textContent),
      ),
    ),
  )
  expect(covered, 'a link is covered by its neighbour').toEqual([])
}

/** The day of the account's acceptance as «Mi cuenta» writes it: the browser's (and this process's) zone is Mexico City. */
async function acceptedDay(email: string) {
  const [row] = await queryDb<{ accepted_at: Date }>(
    `SELECT l.accepted_at FROM legal_acceptances l JOIN accounts a ON a.id = l.account_id WHERE a.email = $1`,
    [email],
  )
  return new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Mexico_City' }).format(
    row.accepted_at,
  )
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow, 'the page scrolls sideways').toBeLessThanOrEqual(0)
}

for (const design of designs) {
  test.describe(`Aceptar los documentos, ${design.name}`, () => {
    test.use({ viewport: design.viewport })

    test.beforeEach(async ({ page }) => {
      await allowClerkOn(page)
    })

    test('registro con correo: sin casillas no hay cuenta, los documentos se leen sin perder lo escrito y lo aceptado queda guardado', async ({ page }) => {
      const email = uniqueEmail('acepta')
      const posts = accountPosts(page)
      await page.goto('/signup')
      await fillSignup(page, { email })
      for (const box of await boxes(page).all()) await box.uncheck()

      await expectRefusedWithoutTheBoxes(page, 'Crear cuenta', posts)
      await expect(page.getByLabel('Código de verificación')).toHaveCount(0)
      await expectNoA11yViolations(page, 'el registro con las casillas señaladas')

      await readFromTheBoxes(page, TITLES.terms)
      await readFromTheBoxes(page, TITLES.privacy)
      await expect(page.getByLabel('Correo')).toHaveValue(email)
      await expect(page.locator('#children\\.0\\.firstName')).toHaveValue('Luis')
      await expect(boxes(page).first()).not.toBeChecked()

      await tickAcceptance(page)
      const created = page.waitForResponse(
        (response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/accounts',
      )
      await page.getByRole('button', { name: 'Crear cuenta' }).click()
      await finishEmailVerificationIfAsked(page)
      // The answer the app keeps as «my account» already says when, so «Mi cuenta» needs no reload.
      expect((await (await created).json()).legal.acceptedAt).not.toBeNull()
      await expect(page).toHaveURL(/\/home/, { timeout: 15_000 })
      await expectOnRecord(page, email)
    })

    test('«Ya casi terminas» (una sesión sin cuenta) también las pide', async ({ page }) => {
      const email = uniqueEmail('google')
      await createClerkUser(email)
      await signInAs(page, email)
      const posts = accountPosts(page)
      await page.goto('/registro/completar')
      await page.getByLabel('Tu nombre').fill('Ana')
      await page.getByLabel('Tu apellido').fill('Gómez')
      await page.locator('#children\\.0\\.firstName').fill('Luis')
      await page.locator('#children\\.0\\.lastName').fill('Gómez')
      await page.locator('#children\\.0\\.birthDate').fill('2020-01-15')

      await expectRefusedWithoutTheBoxes(page, 'Terminar mi registro', posts)
      await expectNoA11yViolations(page, '«Ya casi terminas» con las casillas señaladas')
      await expectLinksDoNotOverlap(page)
      await readFromTheBoxes(page, TITLES.privacy)
      await expect(page.getByLabel('Tu nombre')).toHaveValue('Ana')

      await tickAcceptance(page)
      await page.getByRole('button', { name: 'Terminar mi registro' }).click()
      await expect(page).toHaveURL(/\/home/, { timeout: 15_000 })
      await expectOnRecord(page, email)
    })

    test('quien crea su cuenta desde una invitación también las pide', async ({ page, browser }) => {
      const owner = await seedChild(page, { withConsultation: false })
      const guest = await secondPerson(browser, design, { account: false })
      const invitation = await inviteViaApi(page.context().request, owner.token, guest.email)
      const posts = accountPosts(guest.page)
      await guest.page.goto(invitationUrl(invitation))
      await guest.page.getByLabel('Nombre').fill('Luis')
      await guest.page.getByLabel('Apellido').fill('Pérez')

      await expectRefusedWithoutTheBoxes(guest.page, 'Continuar', posts)
      await expectNoA11yViolations(guest.page, 'la invitación con las casillas señaladas')
      await readFromTheBoxes(guest.page, TITLES.terms)
      await expect(guest.page.getByLabel('Nombre')).toHaveValue('Luis')

      await tickAcceptance(guest.page)
      await guest.page.getByRole('button', { name: 'Continuar' }).click()
      await expect(guest.page.getByRole('heading', { name: 'Ana te invita a su familia' })).toBeVisible()
      await expectOnRecord(guest.page, guest.email)
      await guest.context.close()
    })

    test('los dos documentos se abren sin sesión, desde «Iniciar sesión» y entre sí', async ({ page }) => {
      await page.goto('/login')
      await page.getByRole('main').getByRole('link', { name: 'Términos' }).click()

      await expect(page).toHaveURL(/\/terminos$/)
      await expect(page.getByRole('heading', { level: 1, name: TITLES.terms })).toBeVisible()
      await expect(page.getByText(/^Versión del \d{1,2} de \w+ de \d{4}$/)).toBeVisible()
      await expect(page.getByRole('note')).toContainText('Borrador para revisión legal')
      await expectNoA11yViolations(page, 'la página de los Términos')

      await page.getByRole('link', { name: TITLES.privacy }).first().click()
      await expect(page).toHaveURL(/\/aviso-de-privacidad$/)
      await expect(page.getByRole('heading', { level: 1, name: TITLES.privacy })).toBeVisible()
      await expectNoA11yViolations(page, 'la página del Aviso')
      await page.getByRole('link', { name: '← Iniciar sesión' }).click()
      await expect(page).toHaveURL(/\/login$/)
    })

    test('«Mi cuenta» dice cuándo se aceptaron, abre cada documento con un toque y cómo retirar el consentimiento', async ({ page }) => {
      const { email } = await seedChild(page, { withConsultation: false, plan: 'free' })
      // An acceptance at night in Mexico City: in UTC it is already the next day.
      await queryDb(
        `UPDATE legal_acceptances SET accepted_at = '2027-02-03T01:04:05Z' WHERE account_id = (SELECT id FROM accounts WHERE email = $1)`,
        [email],
      )
      expect(await acceptedDay(email)).toBe('2 de febrero de 2027')

      await page.goto('/cuenta')
      const card = page.getByRole('region', { name: 'Términos y privacidad' })
      await expect(card.getByText(`Los aceptaste el ${await acceptedDay(email)}.`)).toBeVisible()
      await expect(card).toContainText(
        'Para retirar tu consentimiento, elimina tu cuenta o escríbenos a privacidad@pedi-track.com.',
      )
      await expect(card.getByRole('link', { name: 'privacidad@pedi-track.com' })).toHaveAttribute(
        'href',
        'mailto:privacidad@pedi-track.com',
      )
      await expectNoA11yViolations(page, '«Mi cuenta» con los documentos')

      for (const [title, address] of [
        [TITLES.terms, /\/terminos$/],
        [TITLES.privacy, /\/aviso-de-privacidad$/],
      ] as const) {
        const link = card.getByRole('link', { name: title })
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        await link.click()
        await expect(page).toHaveURL(address)
        await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
        await expectNoA11yViolations(page, `la página de ${title} con sesión`)
        await page.getByRole('link', { name: '← Mi cuenta' }).click()
        await expect(page).toHaveURL(/\/cuenta$/)
      }

      // The link inside the Terms leads to the notice, and from there too the way back is «Mi cuenta».
      await card.getByRole('link', { name: TITLES.terms }).click()
      await expect(page.getByRole('heading', { level: 1, name: TITLES.terms })).toBeVisible()
      await page.getByRole('main').getByRole('link', { name: TITLES.privacy }).first().click()
      await expect(page).toHaveURL(/\/aviso-de-privacidad$/)
      await page.getByRole('link', { name: '← Mi cuenta' }).click()
      await expect(card).toBeVisible()

      await page.addStyleTag({ content: 'html { font-size: 200% }' })
      await expectNoHorizontalScroll(page)
    })

    test('en oscuro y con la letra al 200 % las casillas, la ventana y las páginas siguen legibles', async ({ page }) => {
      await page.emulateMedia({ colorScheme: 'dark' })
      await page.goto('/signup')
      await page.getByRole('button', { name: 'Crear cuenta' }).click()
      await expect(page.getByText(MISSING)).toHaveCount(3)
      await expectNoA11yViolations(page, 'el registro en oscuro')
      await readFromTheBoxes(page, TITLES.terms)

      await page.addStyleTag({ content: 'html { font-size: 200% }' })
      await expectNoHorizontalScroll(page)
      await expectLinksDoNotOverlap(page)
      await tickAcceptance(page)
      await boxes(page).first().locator('..').getByRole('link', { name: TITLES.privacy }).click()
      const dialog = page.getByRole('dialog', { name: TITLES.privacy })
      await expect(dialog.getByRole('heading', { level: 3 }).first()).toBeVisible()
      await expect(dialog.getByRole('button', { name: 'Cerrar' })).toBeInViewport()
      await expectNoHorizontalScroll(page)
      await dialog.getByRole('button', { name: 'Cerrar' }).click()

      await page.goto('/aviso-de-privacidad')
      await page.addStyleTag({ content: 'html { font-size: 200% }' })
      await expect(page.getByRole('heading', { level: 1, name: TITLES.privacy })).toBeVisible()
      await expect(page.getByRole('note')).toBeVisible()
      await expectNoHorizontalScroll(page)
      await expectNoA11yViolations(page, 'el Aviso en oscuro')
    })
  })
}

// ---- History 3 (T041): an account that owes an acceptance is asked over the app (contracts/ui.md §4).

const HEADINGS = { never: 'Antes de seguir usando PediTrack', outdated: 'Actualizamos nuestros documentos' }
const ACCEPT = 'Aceptar y continuar'
const CHILD = [{ firstName: 'Mateo', lastName: 'Morales', birthDate: '2021-03-14' }]

const request = (page: Page, kind: keyof typeof HEADINGS = 'never') => page.getByRole('dialog', { name: HEADINGS[kind] })

async function tickRequest(page: Page) {
  const inside = page.getByRole('group', { name: 'Tu aceptación' }).getByRole('checkbox')
  await expect(inside).toHaveCount(3)
  for (const box of await inside.all()) await box.check()
}

async function accept(page: Page, kind: keyof typeof HEADINGS = 'never') {
  await tickRequest(page)
  await page.getByRole('button', { name: ACCEPT }).click()
  await expect(request(page, kind)).toHaveCount(0)
}

/** Whether `locator`'s element can take the focus: nothing inside something `inert` can. */
const takesFocus = (locator: Locator) =>
  locator.evaluate((element: HTMLElement) => {
    element.focus()
    return document.activeElement === element
  })

/** Nothing scrolls sideways: not the page, nor any of the boxes of the request that scroll on their own. */
async function expectRequestFits(page: Page) {
  await expectNoHorizontalScroll(page)
  const wider = await page.getByRole('dialog').evaluate((dialog) =>
    [dialog, dialog.parentElement!, ...dialog.querySelectorAll('*')]
      .filter((el) => ['auto', 'scroll'].includes(getComputedStyle(el).overflowY) && el.scrollWidth > el.clientWidth + 1)
      .map((el) => el.className),
  )
  expect(wider, 'something scrolls sideways').toEqual([])
}

for (const design of designs) {
  test.describe(`Aceptar de nuevo, ${design.name}`, () => {
    test.use({ viewport: design.viewport })

    test.beforeEach(async ({ page }) => {
      await allowClerkOn(page)
    })

    test('sin haber aceptado: nada de atrás se usa, al aceptar se sigue y en otro navegador ya no se pregunta', async ({ page, browser }) => {
      const { account, email } = await seedAccount(page, CHILD, { acknowledgeDisclaimer: false, plan: 'free' })
      await makeAcceptancePending(account.id, 'never')
      await page.goto('/home')

      const dialog = request(page)
      await expect(dialog.getByRole('heading', { level: 1 })).toBeFocused()
      await expect(page.getByRole('dialog', { name: 'Antes de empezar' })).toHaveCount(0)
      await expect(page.getByRole('region', { name: 'Primeros pasos' })).toHaveCount(0)
      await expect(page.getByText('Qué cambió')).toHaveCount(0)

      // What is behind stays mounted but can't be used: no focus, no click, no Tab, no Escape.
      const behind = page.locator('#root a[href]').first()
      await expect(behind).toBeAttached()
      expect(await takesFocus(behind)).toBe(false)
      const spot = (await behind.boundingBox())!
      const onTop = await page.evaluate(
        ([x, y]) => !document.getElementById('root')!.contains(document.elementFromPoint(x, y)),
        [spot.x + spot.width / 2, spot.y + spot.height / 2],
      )
      expect(onTop, 'a click would reach the app').toBe(true)
      for (let i = 0; i < 24; i++) {
        await page.keyboard.press(i < 16 ? 'Tab' : 'Shift+Tab')
        expect(await dialog.evaluate((el) => el.contains(document.activeElement)), `Tab ${i} left the request`).toBe(true)
      }
      await page.keyboard.press('Escape')
      await expect(dialog).toBeVisible()
      await expect(page).toHaveURL(/\/home$/)

      await page.getByRole('button', { name: ACCEPT }).click()
      await expect(page.getByText(MISSING)).toHaveCount(3)
      await expect(page.getByRole('group', { name: 'Tu aceptación' }).getByRole('checkbox').first()).toBeFocused()
      expect(await acceptances(email)).toEqual([])

      await accept(page)
      await expectOnRecord(page, email)
      // Now the two windows of the home, one after the other.
      const notice = page.getByRole('dialog', { name: 'Antes de empezar' })
      await notice.getByRole('button', { name: 'Entendido' }).click()
      await expect(notice).toHaveCount(0)
      await expect(page.getByRole('region', { name: 'Primeros pasos' })).toBeVisible()
      expect(await takesFocus(page.locator('#root a[href]').first())).toBe(true)

      const other = await browser.newContext({ viewport: design.viewport })
      const second = await other.newPage()
      await allowClerkOn(second)
      await signInAs(second, email)
      await second.goto('/home')
      await expect(second.getByRole('main').getByRole('link', { name: 'Ver detalle de Mateo' })).toBeVisible()
      await expect(second.getByRole('dialog')).toHaveCount(0)
      await other.close()
    })

    test('una consulta a medio escribir sigue escrita: el guardado se rechaza, se acepta y se guarda', async ({ page }) => {
      const { accountId, childId } = await seedChild(page, { withConsultation: false })
      await page.goto(`/children/${childId}/consultations/new`)
      await page.getByLabel('Doctor').fill('Dra. Laura Cázares')
      await page.getByLabel('Fecha', { exact: true }).fill(localToday().day)
      await page.getByLabel('Foto de la receta').setInputFiles({ name: 'receta.png', mimeType: 'image/png', buffer: Buffer.from(PNG_BASE64, 'base64') })
      await page.locator('#medications\\.0\\.name').fill('Amoxicilina 250 mg')
      await page.locator('#medications\\.0\\.frequencyHours').fill('c/8 h')
      await page.locator('#medications\\.0\\.durationDays').fill('7 días')
      await page.locator('#medications\\.0\\.startTime').fill('08:00')
      await page.getByLabel('Notas previas a la consulta').fill('Comió poco desde el domingo')

      // The version is published while the form is open: the save gets the 409.
      await makeAcceptancePending(accountId, 'outdated')
      const refused = page.waitForResponse((r) => r.url().endsWith(`/children/${childId}/consultations`) && r.request().method() === 'POST')
      await page.getByRole('button', { name: 'Guardar consulta' }).click()
      expect((await refused).status()).toBe(409)

      await expect(request(page, 'outdated')).toBeVisible()
      // There is no change to tell with today's versions, so no «Qué cambió».
      await expect(page.getByText('Qué cambió')).toHaveCount(0)
      await accept(page, 'outdated')

      await expect(page).toHaveURL(new RegExp(`/children/${childId}/consultations/new$`))
      await expect(page.getByLabel('Doctor')).toHaveValue('Dra. Laura Cázares')
      await expect(page.getByLabel('Notas previas a la consulta')).toHaveValue('Comió poco desde el domingo')
      await expect(page.locator('#medications\\.0\\.name')).toHaveValue('Amoxicilina 250 mg')
      await page.getByRole('button', { name: 'Guardar consulta' }).click()
      await expect(page).toHaveURL(/\/consultations\/[0-9a-f-]{36}$/, { timeout: 15_000 })
    })

    test('sin aceptar se pueden descargar los datos, y eliminar la cuenta y arrepentirse', async ({ page }) => {
      const { accountId } = await seedChild(page)
      await makeAcceptancePending(accountId, 'never')
      await page.goto('/home')

      const download = page.waitForEvent('download')
      await request(page).getByRole('button', { name: 'Descargar mis datos' }).click()
      expect((await download).suggestedFilename()).toMatch(/\.zip$/)

      await request(page).getByRole('link', { name: 'Eliminar mi cuenta' }).click()
      await expect(page).toHaveURL(/\/cuenta\/eliminar$/)
      await expect(request(page)).toHaveCount(0)
      // Leaving without deleting brings it back.
      await page.goBack()
      await expect(request(page)).toBeVisible()
      await request(page).getByRole('link', { name: 'Eliminar mi cuenta' }).click()

      await page.getByLabel('Escribe ELIMINAR para confirmar').fill('ELIMINAR')
      await page.getByRole('button', { name: 'Eliminar mi cuenta' }).click()
      const paused = page.getByRole('heading', { level: 1, name: /Tu cuenta se borrará el/ })
      await expect(paused).toBeVisible({ timeout: 20_000 })
      // The paused account goes first: no request over it.
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await page.getByRole('button', { name: 'Cancelar la eliminación' }).click()
      await expect(paused).toHaveCount(0, { timeout: 20_000 })
      await expect(request(page)).toBeVisible()
      await accept(page)
      await expect(page.getByRole('main').getByRole('link', { name: 'Ver detalle de Mateo' })).toBeVisible()
    })

    test('cerrar sesión sin aceptar da de baja los avisos de este dispositivo', async ({ page }) => {
      await stubBrowserPush(page)
      const { account } = await seedAccount(page, CHILD)
      // Turning a device off keeps its row (`active = false`).
      const devices = () => queryDb('SELECT 1 FROM reminder_devices WHERE account_id = $1 AND active', [account.id])
      await page.goto('/home')
      await page.getByRole('navigation', { name: 'Más opciones' }).getByRole('button', { name: /^Recordatorios/ }).click()
      const card = page.getByRole('region', { name: 'Recordatorios de tomas' })
      await card.getByRole('button', { name: 'Activar recordatorios' }).click()
      await page.getByRole('dialog', { name: '¿Qué muestran los avisos?' }).getByRole('button', { name: /Texto genérico/ }).click()
      await expect(card).toContainText('Activos en este dispositivo.')
      expect(await devices()).toHaveLength(1)

      await makeAcceptancePending(account.id, 'never')
      // No reload (the stubbed subscription lives in the page): coming back to the tab asks again and gets the 409.
      await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
      const removed = page.waitForResponse((r) => r.url().endsWith('/reminder-devices/remove'))
      await request(page).getByRole('button', { name: 'Cerrar sesión' }).click()
      expect((await removed).status()).toBe(204)
      await expect(page).toHaveURL(/\/login/)
      await expect.poll(async () => (await devices()).length).toBe(0)
    })

    test('quien paga puede cancelar la renovación sin aceptar, y la solicitud sigue', async ({ page }) => {
      const { accountId } = await seedChild(page, { withConsultation: false, plan: 'free' })
      await seedActiveSubscription(accountId)
      await makeAcceptancePending(accountId, 'never')
      await page.goto('/home')
      const dialog = request(page)
      await tickRequest(page)
      await expect(dialog.getByRole('heading', { name: 'Tu suscripción' })).toBeVisible()
      await expect(dialog.getByText(/^Vigente hasta /)).toBeVisible()

      const cancel = dialog.getByRole('button', { name: 'Cancelar renovación' })
      const confirm = page.getByRole('dialog', { name: '¿Cancelar la renovación?' })
      await cancel.click()
      await expectNoA11yViolations(page, 'la confirmación sobre la solicitud')
      for (let i = 0; i < 6; i++) {
        await page.keyboard.press('Tab')
        expect(await confirm.evaluate((el) => el.contains(document.activeElement))).toBe(true)
      }
      await page.keyboard.press('Escape')
      await expect(confirm).toHaveCount(0)
      await expect(cancel).toBeFocused()

      await cancel.click()
      // A real click: it only lands if the window is on top of the request.
      await confirm.getByRole('button', { name: 'Cancelar renovación' }).click()
      await expect(confirm).toHaveCount(0)
      await expect(dialog.getByText(/No se renovará; tu plan sigue hasta/)).toBeFocused()
      await expect(cancel).toHaveCount(0)
      for (const box of await dialog.getByRole('checkbox').all()) await expect(box).toBeChecked()
      expect(await queryDb('SELECT status FROM subscriptions WHERE account_id = $1', [accountId])).toEqual([{ status: 'canceled' }])
    })

    test('se lee en claro y en oscuro, con la letra al 200 % y sin que el botón tape nada', async ({ page }) => {
      const { accountId } = await seedChild(page, { withConsultation: false, plan: 'free' })
      await seedActiveSubscription(accountId)
      await makeAcceptancePending(accountId, 'outdated')
      await page.goto('/home')
      const dialog = request(page, 'outdated')
      await expect(dialog.getByRole('button', { name: 'Cancelar renovación' })).toBeVisible()
      await expect(dialog.getByRole('checkbox')).toHaveCount(3)
      await expectNoA11yViolations(page, 'la solicitud en claro')
      await expectRequestFits(page)

      await page.emulateMedia({ colorScheme: 'dark' })
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
      await page.getByRole('button', { name: ACCEPT }).click()
      await expect(page.getByText(MISSING)).toHaveCount(3)
      await expectNoA11yViolations(page, 'la solicitud en oscuro, con las casillas señaladas')

      await page.addStyleTag({ content: 'html { font-size: 200% }' })
      await expectRequestFits(page)
      for (const target of [
        dialog.getByRole('button', { name: 'Descargar mis datos' }),
        dialog.getByRole('link', { name: 'Eliminar mi cuenta' }),
        dialog.getByRole('button', { name: 'Cerrar sesión' }),
        dialog.getByRole('button', { name: 'Cancelar renovación' }),
      ]) {
        await target.scrollIntoViewIfNeeded()
        expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44)
        // A trial click fails if something (the pinned button) is in the way.
        await target.click({ trial: true })
      }
      const button = page.getByRole('button', { name: ACCEPT })
      await button.scrollIntoViewIfNeeded()
      await expect(button).toBeInViewport()
      if (!design.isWeb) {
        const end = dialog.getByText('Eliminar tu cuenta también la cancela.')
        await end.scrollIntoViewIfNeeded()
        const [last, pinned] = [(await end.boundingBox())!, (await button.boundingBox())!]
        expect(last.y + last.height).toBeLessThanOrEqual(pinned.y)
      }
    })
  })
}

// The saved copy and the service worker only exist on the installed phone and the built app (specs/067; see sin-conexion.spec.ts).
test.describe('Aceptar de nuevo, sin conexión (app instalada, 390 px)', () => {
  test.use({ viewport: designs[0].viewport, userAgent: IPHONE, serviceWorkers: 'allow' })
  test.skip(({ browserName }) => browserName !== 'chromium', 'offline with a service worker is checked in Chromium')

  test('sin señal no se pide y se ve lo guardado; al volver la señal, aparece', async ({ page, context, request: api }) => {
    const sw = await api.get('/sw.js')
    test.skip(!sw.ok() || !(await sw.text()).includes('"url":"index.html"'), 'needs the built app (scripts/e2e-local.sh)')
    await asInstalledApp(context)
    const { accountId } = await seedChild(page)
    await page.goto('/home')
    await serviceWorkerReady(page)
    await expect(page.getByText('Mateo').first()).toBeVisible()
    await expect.poll(async () => (await keptKeys(page)).length).toBeGreaterThan(0)

    await makeAcceptancePending(accountId, 'never')
    await page.reload()
    await expect(request(page)).toBeVisible()

    await context.setOffline(true)
    await page.reload()
    await expect(page.locator('[data-offline-banner]')).toBeVisible()
    await expect(page.getByText('Mateo').first()).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await context.setOffline(false)
    await expect(request(page)).toBeVisible({ timeout: 30_000 })
  })
})
