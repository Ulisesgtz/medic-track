import { fileURLToPath } from 'node:url'
import type { Locator, Page, Request } from '@playwright/test'
import { expectNoA11yViolations } from './a11y'
import { allowClerkOn, designs, expect, seedChild, test } from './helpers'

// specs/113-tocar-dato-en-foto-botiquin: the parent points at each datum on the photo of a box, read for real in the browser, at 390
// and 1280 px. The box is an invented one, printed large and clean: «Nubrelix», «500 mg», «CAD 03/27», its lower part blank.

const BOX = fileURLToPath(new URL('./fixtures/caja-prueba.png', import.meta.url))
const API = 'http://localhost:8080'

interface Point {
  x: number
  y: number
}

/** The photo screen, once the words of the chosen box are marked (the reader's first load takes a while). */
async function choosePhoto(page: Page) {
  await page.getByTestId('cabinet-gallery').setInputFiles(BOX)
  const dialog = page.getByRole('dialog', { name: 'Foto de la caja' })
  await expect(dialog.getByRole('button', { name: 'Nubrelix' })).toBeAttached({ timeout: 60_000 })
  return dialog
}

async function openForm(page: Page) {
  await allowClerkOn(page)
  const owner = await seedChild(page, { withConsultation: false })
  await page.goto('/botiquin/nuevo')
  await expect(page.getByLabel('Nombre', { exact: true })).toBeVisible()
  return owner
}

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox()
  if (!box) throw new Error('not on screen')
  return box
}

/** A tap where the word is: the word's button is for keyboard and screen reader, the stage reads the finger. */
async function tapWord(page: Page, dialog: Locator, word: string) {
  const box = await boxOf(dialog.getByRole('button', { name: word, exact: true }))
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

async function drag(page: Page, from: Point, to: Point) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 6 })
  await page.mouse.up()
}

/** A drag over a part of the photo, given as shares of its size. */
async function dragOnPhoto(page: Page, dialog: Locator, from: Point, to: Point) {
  const photo = await boxOf(dialog.getByRole('img', { name: 'Foto de la caja' }))
  const at = (p: Point) => ({ x: photo.x + photo.width * p.x, y: photo.y + photo.height * p.y })
  await drag(page, at(from), at(to))
}

const use = (dialog: Locator) => dialog.getByRole('button', { name: 'Usar', exact: true })
const skip = (dialog: Locator) => dialog.getByRole('button', { name: 'Saltar', exact: true })
const reading = (dialog: Locator) => dialog.getByRole('textbox')

async function expectEmptyForm(page: Page) {
  await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue('')
  await expect(page.locator('#cabinet-strength')).toHaveValue('')
  await expect(page.getByLabel('Mes')).toHaveValue('')
  await expect(page.getByLabel('Año')).toHaveValue('')
}

/** Colors that change with the theme fade for a moment: axe would measure them half way. */
const settled = (page: Page) => page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition))

async function scanBothThemes(page: Page, label: string) {
  await expectNoA11yViolations(page, `${label}, claro`)
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await settled(page)
  await expectNoA11yViolations(page, `${label}, oscuro`)
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await settled(page)
}

for (const design of designs) {
  test.describe(`Botiquín, leer de la foto, ${design.name}`, () => {
    test.use({ viewport: design.viewport, colorScheme: 'light' })
    // The reader works in the browser; on a shared runner its first load is slow.
    test.describe.configure({ timeout: 150_000 })

    test('nothing fills by itself; the name is tapped, used, completed by hand and saved', async ({ page }) => {
      await openForm(page)
      const dialog = await choosePhoto(page)
      await expectEmptyForm(page)
      await expect(dialog.getByText(design.isWeb ? 'Haz clic en el nombre del medicamento' : 'Toca el nombre del medicamento')).toBeVisible()
      await scanBothThemes(page, 'Pantalla de la foto')

      await tapWord(page, dialog, 'Nubrelix')
      await expect(reading(dialog)).toHaveValue('Nubrelix', { timeout: 30_000 })
      await expectEmptyForm(page)
      await scanBothThemes(page, 'Lectura por revisar')
      await use(dialog).click()
      await skip(dialog).click()
      await skip(dialog).click()
      await expect(dialog).toHaveCount(0)

      await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue('Nubrelix')
      await expect(page.getByText('Leído de tu foto')).toBeVisible()
      await scanBothThemes(page, 'Formulario con la foto recién elegida')
      await page.getByLabel('Cantidad').fill('2')
      await page.getByRole('button', { name: 'frascos' }).click()
      await page.getByLabel('Mes').selectOption('3')
      await page.getByLabel('Año').selectOption('2027')
      await page.getByRole('button', { name: 'Guardar en el botiquín' }).click()
      await expect(page.getByRole('heading', { name: 'Nubrelix', level: 1 })).toBeVisible()
      await expect(page.getByAltText('Foto de la caja')).toBeVisible()
    })

    test('zoom and move mark nothing; a marked zone is read, a blank one is not, and nothing leaves the device', async ({ page }) => {
      await openForm(page)
      const sent: Request[] = []
      page.on('request', (request) => sent.push(request))
      const dialog = await choosePhoto(page)

      const photo = dialog.getByRole('img', { name: 'Foto de la caja' })
      const whole = await boxOf(photo)
      await dialog.getByRole('button', { name: 'Acercar' }).click()
      await dialog.getByRole('button', { name: 'Acercar' }).click()
      const zoomed = await boxOf(photo)
      expect(zoomed.width).toBeGreaterThan(whole.width)
      await dialog.getByRole('button', { name: 'Mover la foto' }).click()
      const stage = await boxOf(dialog.getByTestId('photo-stage'))
      const middle = { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 }
      await drag(page, middle, { x: middle.x + 40, y: middle.y + 60 })
      expect((await boxOf(photo)).y).toBeGreaterThan(zoomed.y)
      await expect(dialog.getByTestId('zone')).toHaveCount(0)
      await expect(reading(dialog)).toHaveCount(0)
      await dialog.getByRole('button', { name: 'Mover la foto' }).click()
      await dialog.getByRole('button', { name: 'Alejar' }).click()
      await dialog.getByRole('button', { name: 'Alejar' }).click()

      // A blank part of the box, the kind the reader takes for a lone «o»: nothing is proposed.
      await dragOnPhoto(page, dialog, { x: 0.2, y: 0.82 }, { x: 0.8, y: 0.92 })
      await expect(dialog.getByText('No pudimos leer ahí.')).toBeVisible({ timeout: 30_000 })
      await expect(use(dialog)).toHaveCount(0)

      const word = await boxOf(dialog.getByRole('button', { name: 'Nubrelix' }))
      await drag(page, { x: word.x - 8, y: word.y - 8 }, { x: word.x + word.width + 8, y: word.y + word.height + 8 })
      await expect(dialog.getByTestId('zone')).toBeVisible()
      await expect(reading(dialog)).toHaveValue(/Nubrelix/, { timeout: 30_000 })
      await use(dialog).click()
      await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue(/Nubrelix/)
      await dialog.getByRole('button', { name: 'Listo' }).click()

      // Everything up to here, before saving: nothing was sent to the API, and no request carries the photo or what was read.
      expect(sent.filter((r) => r.url().startsWith(API) && r.method() !== 'GET').map((r) => r.url())).toEqual([])
      for (const request of sent.filter((r) => r.url().startsWith('http'))) {
        expect(decodeURIComponent(request.url())).not.toMatch(/nubrelix/i)
        const body = request.postData() ?? ''
        expect(body).not.toMatch(/nubrelix|data:image|iVBORw0KGgo/i)
        expect(body.length).toBeLessThan(10_000)
      }
    })

    test('a flat stroke across the name, as a finger passed over it, reads it', async ({ page }) => {
      await openForm(page)
      const dialog = await choosePhoto(page)
      const word = await boxOf(dialog.getByRole('button', { name: 'Nubrelix' }))
      const middle = word.y + word.height / 2
      await drag(page, { x: word.x - 8, y: middle }, { x: word.x + word.width + 8, y: middle })
      await expect(dialog.getByTestId('zone')).toBeVisible()
      await expect(reading(dialog)).toHaveValue('Nubrelix', { timeout: 30_000 })
    })

    test('name, strength and date one after the other', async ({ page }) => {
      await openForm(page)
      const dialog = await choosePhoto(page)
      await tapWord(page, dialog, 'Nubrelix')
      await expect(reading(dialog)).toHaveValue('Nubrelix', { timeout: 30_000 })
      await use(dialog).click()
      await tapWord(page, dialog, '500')
      await tapWord(page, dialog, 'mg')
      await expect(reading(dialog)).toHaveValue('500 mg', { timeout: 30_000 })
      await use(dialog).click()
      await tapWord(page, dialog, '03/27')
      await expect(dialog.getByText('mar 2027')).toBeVisible({ timeout: 30_000 })
      await use(dialog).click()
      await expect(dialog).toHaveCount(0)

      await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue('Nubrelix')
      await expect(page.locator('#cabinet-strength')).toHaveValue('500 mg')
      await expect(page.getByLabel('Mes')).toHaveValue('3')
      await expect(page.getByLabel('Año')).toHaveValue('2027')
      await expect(page.getByLabel('Día (opcional)')).toHaveValue('')
      await expect(page.getByLabel('Cantidad')).toHaveValue('')
      await expect(page.getByText('Leído de tu foto')).toHaveCount(3)
    })

    test('the date is skipped and read later from its field, with the keyboard', async ({ page }) => {
      await openForm(page)
      const dialog = await choosePhoto(page)
      await skip(dialog).click()
      await skip(dialog).click()
      await skip(dialog).click()
      await expect(dialog).toHaveCount(0)
      await expectEmptyForm(page)

      const readDate = page.getByRole('button', { name: 'Leer de la foto: Caducidad' })
      await readDate.press('Enter')
      await expect(dialog.getByText(design.isWeb ? 'Haz clic en la fecha de caducidad' : 'Toca la fecha de caducidad')).toBeVisible()
      await dialog.getByRole('button', { name: '03/27', exact: true }).press('Enter')
      await expect(dialog.getByText('mar 2027')).toBeVisible({ timeout: 30_000 })
      await use(dialog).press('Enter')
      await expect(dialog).toHaveCount(0)
      await expect(readDate).toBeFocused()
      await expect(page.getByLabel('Mes')).toHaveValue('3')
      await expect(page.getByLabel('Año')).toHaveValue('2027')
      await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue('')
    })
  })
}
