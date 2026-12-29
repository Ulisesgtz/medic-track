import type { Page } from '@playwright/test'
import { expectNoA11yViolations } from './a11y'
import { createClerkUser } from './clerkApi'
import {
  allowClerkOn,
  currentAcceptance,
  designs,
  expect,
  fillSignup,
  finishEmailVerificationIfAsked,
  invitationUrl,
  inviteViaApi,
  queryDb,
  secondPerson,
  seedChild,
  signInAs,
  test,
  tickAcceptance,
  uniqueEmail,
} from './helpers'

// specs/111, history 1 (T027): no account is created without accepting the Terms and the privacy notice, by any of the three paths,
// and what was accepted stays on record. History 2 (T030): «Mi cuenta» says when and opens both documents. At 390 and 1280 px,
// with the real Clerk development instance. The download with the acceptances is covered by the Go tests (dataexport/legal_test.go).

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
