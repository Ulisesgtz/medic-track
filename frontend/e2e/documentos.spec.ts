import { readFileSync } from 'node:fs'
import type { APIRequestContext, Page } from '@playwright/test'
import { expectNoA11yViolations } from './a11y'
import { acceptViaApi, apiPost, designs, expect, inviteViaApi, localToday, PNG_BASE64, queryDb, secondPerson, seedChild, setAccountPlan, test } from './helpers'

// specs/103-documentos-y-estudios: studies and papers of a child and of the person — files (PDF and photos) and links — kept encrypted,
// in both designs. The app stores and opens what the family uploads; it never reads a file nor visits a link. Requires the backend
// running locally with the in-memory photo bucket (scripts/e2e-local.sh does it).

const API = 'http://localhost:8080'
const HOST = 'imagenes.hospital.example'

/** A PDF by its first bytes with binary noise after them, so a byte-for-byte comparison means something. */
const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n%'), Buffer.from(Array.from({ length: 4096 }, (_, i) => (i * 37 + 11) % 256)), Buffer.from('\n%%EOF\n')])
const PNG = Buffer.from(PNG_BASE64, 'base64')

/** A document saved through the API (a PDF, no links unless asked), as the person whose token this is. */
async function documentViaApi(request: APIRequestContext, token: string, base: string, over: Record<string, unknown> = {}) {
  const up = await apiPost(request, token, `${base}/document-uploads`, { kind: 'pdf', name: 'biometria.pdf', dataBase64: PDF.toString('base64') })
  return apiPost(request, token, `${base}/documents`, {
    title: 'Biometría hemática',
    type: 'lab_test',
    studyDate: localToday().day,
    place: 'Laboratorio Ángeles',
    note: 'con ayuno',
    uploads: [up.uploadId],
    links: [],
    ...over,
  })
}

/** Clicks the button that opens a file and returns the bytes the browser was given. */
async function downloaded(page: Page, name: string): Promise<Buffer> {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name, exact: true }).click()])
  const path = await download.path()
  return readFileSync(path)
}

const save = (page: Page) => page.getByRole('button', { name: 'Guardar', exact: true }).click()

for (const design of designs) {
  test.describe(`Documentos y estudios — diseño ${design.name}`, () => {
    test.use({ viewport: design.viewport })

    test('agrega un documento con un PDF, una foto y una liga, abre los archivos con sus mismos bytes y nadie visita la liga', async ({ page, context }) => {
      const owner = await seedChild(page, { withConsultation: false })
      // Whoever asks for the link's host (the page, a pop-up, a prefetch) is counted: it must stay at zero (SC-003).
      const visits: string[] = []
      await context.route(`**://${HOST}/**`, (route) => {
        visits.push(route.request().url())
        return route.abort()
      })
      page.on('request', (r) => {
        if (new URL(r.url()).hostname === HOST) visits.push(r.url())
      })

      await page.goto(`/children/${owner.childId}`)
      const section = page.getByRole('region', { name: 'Documentos', exact: true })
      await expect(section.getByText('Aún no hay documentos')).toBeVisible()
      await section.getByRole('link', { name: 'Agregar documento' }).click()
      await expect(page).toHaveURL(new RegExp(`/children/${owner.childId}/documentos/nuevo$`))
      await expect(page.getByRole('heading', { name: 'Agregar documento', level: 1 })).toBeVisible()
      await expectNoA11yViolations(page, `agregar documento (${design.name})`)

      // Nothing written: each field says what is missing.
      await save(page)
      await expect(page.getByText('Escribe un título.')).toBeVisible()
      await expect(page.getByText('Elige un tipo.')).toBeVisible()
      await expect(page.getByText('Agrega al menos un archivo o una liga')).toBeVisible()

      await page.getByLabel('Título').fill('  Biometría hemática ')
      await page.getByRole('radio', { name: 'Análisis de laboratorio' }).click()
      await page.getByLabel(/^Lugar/).fill('Laboratorio Ángeles')
      await page.getByLabel(/^Nota/).fill('con ayuno')

      await page.getByTestId('pdf-input').setInputFiles({ name: 'biometria.pdf', mimeType: 'application/pdf', buffer: PDF })
      await expect(page.getByText('biometria.pdf', { exact: true })).toBeVisible()
      const photoSent = page.waitForRequest((r) => r.url().endsWith('/document-uploads') && r.method() === 'POST' && r.postDataJSON().kind === 'photo')
      await page.getByTestId('photo-input').setInputFiles({ name: 'orden.png', mimeType: 'image/png', buffer: PNG })
      const photoBytes = Buffer.from((await photoSent).postDataJSON().dataBase64, 'base64')
      await expect(page.getByText('orden.png', { exact: true })).toBeVisible()
      await expect(page.getByText('2 de 10', { exact: true })).toBeVisible()

      await page.getByRole('button', { name: 'Agregar liga' }).click()
      await page.getByLabel('Liga 1', { exact: true }).fill(`https://${HOST}/visor?id=7`)
      await expect(page.getByText(`Se abre en: ${HOST}`)).toBeVisible()
      await page.getByLabel('Nombre de la liga 1 (opcional)').fill('Visor del hospital')
      await page.getByRole('button', { name: 'Agregar liga' }).click()
      await expect(page.getByText('La liga se abre en el sitio de quien te la dio; PediTrack no revisa su contenido.').first()).toBeVisible()
      await save(page)

      // The detail: the files, the link with its real domain, and the link is not even followed to show it.
      await expect(page).toHaveURL(new RegExp(`/children/${owner.childId}/documentos/[0-9a-f-]{36}$`))
      await expect(page.getByRole('heading', { name: 'Biometría hemática', level: 1 })).toBeVisible()
      await expect(page.getByText('con ayuno')).toBeVisible()
      await expect(page.getByText('Visor del hospital')).toBeVisible()
      await expect(page.getByText(`Se abre en: ${HOST}`)).toBeVisible()
      await expect(page.getByText('Se abren con el visor de tu dispositivo, no dentro de PediTrack.')).toBeVisible()
      const link = page.getByRole('link', { name: 'Abrir liga ↗' })
      await expect(link).toHaveAttribute('href', `https://${HOST}/visor?id=7`)
      await expect(link).toHaveAttribute('target', '_blank')
      await expect(link).toHaveAttribute('rel', /noopener/)
      await expect(link).toHaveAttribute('rel', /noreferrer/)
      await expectNoA11yViolations(page, `detalle del documento (${design.name})`)

      // SC-002: the file that comes out is the file that went in.
      expect((await downloaded(page, 'Abrir biometria.pdf')).equals(PDF)).toBe(true)
      expect((await downloaded(page, 'Abrir orden.png')).equals(photoBytes)).toBe(true)

      // What is in the database is not the address, and the list shows it with its counts.
      const plain = await queryDb<{ n: string }>(`SELECT count(*) AS n FROM document_links WHERE position('imagenes'::bytea in url_sealed) > 0`)
      expect(Number(plain[0].n)).toBe(0)
      await page.goto(`/children/${owner.childId}/documentos`)
      await expect(page.getByText('Biometría hemática').first()).toBeVisible()
      await expect(page.getByText('2 archivos · 1 liga').first()).toBeVisible()
      await expectNoA11yViolations(page, `lista de documentos (${design.name})`)
      expect(visits).toEqual([])
    })

    test('rechaza una liga javascript: o con usuario y contraseña, también en el servidor', async ({ page }) => {
      const owner = await seedChild(page, { withConsultation: false })
      const posted: string[] = []
      page.on('request', (r) => {
        if (r.method() === 'POST' && r.url().includes('/documents')) posted.push(r.url())
      })
      await page.goto(`/children/${owner.childId}/documentos/nuevo`)
      await page.getByLabel('Título').fill('Con liga mala')
      await page.getByRole('radio', { name: 'Otro' }).click()
      await page.getByRole('button', { name: 'Agregar liga' }).click()

      for (const bad of ['javascript:alert(1)', 'https://a:b@x.example/p']) {
        await page.getByLabel('Liga 1', { exact: true }).fill(bad)
        await save(page)
        await expect(page.getByText('Solo se aceptan ligas seguras que empiezan con https://')).toBeVisible()
        await expect(page.getByText(/Se abre en:/)).toHaveCount(0)
        await expect(page).toHaveURL(/\/documentos\/nuevo$/)
      }
      expect(posted).toEqual([])

      // The server says the same when somebody skips the form.
      const request = page.context().request
      for (const bad of ['javascript:alert(1)', 'https://a:b@x.example/p', 'http://x.example/p']) {
        const res = await request.post(`${API}/children/${owner.childId}/documents`, {
          headers: { Authorization: `Bearer ${owner.token}` },
          data: { title: 'x', type: 'other', studyDate: localToday().day, links: [{ url: bad }] },
        })
        expect(res.status(), bad).toBe(400)
        expect(await res.text()).not.toContain('alert(1)')
      }
    })

    test('edita, dos personas chocan y la segunda ve el aviso sin perder lo escrito; y eliminar es de verdad', async ({ page, browser }) => {
      const owner = await seedChild(page, { withConsultation: false })
      const request = page.context().request
      const doc = await documentViaApi(request, owner.token, `/children/${owner.childId}`)
      const tutor = await secondPerson(browser, design)
      await acceptViaApi(tutor.context.request, tutor.token, await inviteViaApi(request, owner.token, tutor.email, 'tutor'))

      const edit = `/children/${owner.childId}/documentos/${doc.id}/editar`
      await page.goto(edit)
      await tutor.page.goto(edit)
      await expect(page.getByLabel('Título')).toHaveValue('Biometría hemática')
      await expect(tutor.page.getByLabel('Título')).toHaveValue('Biometría hemática')
      await expect(page.getByText('biometria.pdf', { exact: true })).toBeVisible()

      await tutor.page.getByLabel('Título').fill('Versión de Luis')
      await tutor.page.getByTestId('pdf-input').setInputFiles({ name: 'de-luis.pdf', mimeType: 'application/pdf', buffer: PDF })
      await expect(tutor.page.getByText('de-luis.pdf', { exact: true })).toBeVisible()
      await expect(tutor.page.getByText(/Subiendo/)).toHaveCount(0)
      await save(tutor.page)
      await expect(tutor.page).toHaveURL(new RegExp(`/documentos/${doc.id}$`))

      await page.getByLabel('Título').fill('Versión de Ana')
      await save(page)
      await expect(page.getByText('Alguien cambió este documento mientras lo editabas')).toBeVisible()
      await expect(page.getByLabel('Título')).toHaveValue('Versión de Ana')
      await page.getByRole('button', { name: 'Ver la versión nueva' }).click()
      // The saved revision is read-only in a window of its own (with the file the other person added); the form keeps the typed title.
      const saved = page.getByRole('dialog', { name: 'Ver la versión nueva' })
      await expect(saved.getByText('Versión de Luis')).toBeVisible()
      await expect(saved.getByText('de-luis.pdf', { exact: true })).toBeVisible()
      await saved.getByRole('button', { name: 'Cerrar' }).click()
      await expect(saved).toHaveCount(0)
      await expect(page.getByLabel('Título')).toHaveValue('Versión de Ana')
      // The attachments follow the saved revision: the other person's file is in the form before saving again.
      await expect(page.getByText('de-luis.pdf', { exact: true })).toBeVisible()
      await expect(page.getByText('biometria.pdf', { exact: true })).toBeVisible()
      await save(page)
      await expect(page).toHaveURL(new RegExp(`/documentos/${doc.id}$`))
      await expect(page.getByRole('heading', { name: 'Versión de Ana', level: 1 })).toBeVisible()
      await expect(page.getByText(/Corregido el \d{1,2} [a-z]{3} por /)).toBeVisible()
      await expect(page.getByText('de-luis.pdf', { exact: true })).toBeVisible()
      await expect(page.getByText('biometria.pdf', { exact: true })).toBeVisible()
      await tutor.context.close()

      // Delete: the confirmation starts on «Cancelar», nothing happens until «Eliminar», and then it is gone for good.
      await page.getByRole('button', { name: 'Eliminar documento' }).click()
      const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog'))
      await expect(dialog.getByText('¿Eliminar este documento?')).toBeVisible()
      await expect(dialog.getByText('Se eliminará con sus archivos y ligas. No se puede deshacer.')).toBeVisible()
      await expect(dialog.getByRole('button', { name: 'Cancelar' })).toBeFocused()
      await dialog.getByRole('button', { name: 'Cancelar' }).click()
      await expect(page).toHaveURL(new RegExp(`/documentos/${doc.id}$`))
      await page.getByRole('button', { name: 'Eliminar documento' }).click()
      await dialog.getByRole('button', { name: 'Eliminar', exact: true }).click()
      await expect(page).toHaveURL(new RegExp(`/children/${owner.childId}/documentos$`))
      await expect(page.getByText('Aún no hay documentos')).toBeVisible()
      const gone = await request.get(`${API}/children/${owner.childId}/documents/${doc.id}`, { headers: { Authorization: `Bearer ${owner.token}` } })
      expect(gone.status()).toBe(404)
      const left = await queryDb<{ n: string }>('SELECT count(*) AS n FROM document_files WHERE document_id = $1', [doc.id])
      expect(Number(left[0].n)).toBe(0)
    })

    test('en el plan gratuito lo guardado se ve y se abre; agregar abre el aviso del plan sin pedir nada al servidor', async ({ page }) => {
      const owner = await seedChild(page, { withConsultation: false })
      const request = page.context().request
      await documentViaApi(request, owner.token, `/children/${owner.childId}`)
      await setAccountPlan(owner.accountId, 'free')

      const writes: string[] = []
      page.on('request', (r) => {
        if (r.method() !== 'GET' && /\/(documents|document-uploads)/.test(r.url())) writes.push(`${r.method()} ${r.url()}`)
      })
      await page.goto(`/children/${owner.childId}/documentos`)
      await expect(page.getByText('Biometría hemática').first()).toBeVisible()
      await expect(page.getByText('Plan completo', { exact: true })).toBeVisible()
      await page.getByRole('button', { name: '+ Agregar documento' }).click()
      const dialog = page.getByRole('dialog')
      await expect(dialog.getByRole('link', { name: /Ver el plan completo/ })).toBeVisible()
      await dialog.getByRole('button', { name: 'Ahora no' }).click()

      // What was kept before still opens.
      await page.getByText('Biometría hemática').first().click()
      await expect(page.getByRole('heading', { name: 'Biometría hemática', level: 1 })).toBeVisible()
      expect((await downloaded(page, 'Abrir biometria.pdf')).equals(PDF)).toBe(true)
      // «Nuevo» sin plan abre el aviso en lugar del formulario.
      await page.goto(`/children/${owner.childId}/documentos/nuevo`)
      await expect(page.getByRole('dialog').getByRole('link', { name: /Ver el plan completo/ })).toBeVisible()
      expect(writes).toEqual([])

      // The server decides too: nothing is written and nothing is stored.
      const refused = await request.post(`${API}/children/${owner.childId}/document-uploads`, {
        headers: { Authorization: `Bearer ${owner.token}` },
        data: { kind: 'pdf', name: 'otro.pdf', dataBase64: PDF.toString('base64') },
      })
      expect(refused.status()).toBe(422)
      expect((await refused.json()).reason).toBe('documents')
      const rows = await queryDb<{ n: string }>(`SELECT count(*) AS n FROM document_files WHERE account_id = $1 AND original_name = 'otro.pdf'`, [owner.accountId])
      expect(Number(rows[0].n)).toBe(0)
    })

    test('una Cuidadora ve y abre los documentos pero no escribe', async ({ page, browser }) => {
      const owner = await seedChild(page, { withConsultation: false })
      const request = page.context().request
      const doc = await documentViaApi(request, owner.token, `/children/${owner.childId}`)
      const guest = await secondPerson(browser, design)
      await acceptViaApi(guest.context.request, guest.token, await inviteViaApi(request, owner.token, guest.email, 'caregiver'))

      await guest.page.goto(`/children/${owner.childId}/documentos`)
      await expect(guest.page.getByText('Biometría hemática').first()).toBeVisible()
      await expect(guest.page.getByText('Puedes ver y abrir los documentos. Agregar, editar y eliminar es de la dueña y los Tutores.')).toBeVisible()
      await expect(guest.page.getByRole('link', { name: /Agregar documento/ })).toHaveCount(0)
      await expect(guest.page.getByRole('button', { name: /Agregar documento/ })).toHaveCount(0)

      await guest.page.goto(`/children/${owner.childId}/documentos/${doc.id}`)
      await expect(guest.page.getByRole('heading', { name: 'Biometría hemática', level: 1 })).toBeVisible()
      await expect(guest.page.getByRole('link', { name: 'Editar', exact: true })).toHaveCount(0)
      await expect(guest.page.getByRole('button', { name: 'Eliminar documento' })).toHaveCount(0)
      expect((await downloaded(guest.page, 'Abrir biometria.pdf')).equals(PDF)).toBe(true)

      const headers = { Authorization: `Bearer ${guest.token}` }
      const upload = await guest.context.request.post(`${API}/children/${owner.childId}/document-uploads`, {
        headers,
        data: { kind: 'pdf', name: 'a.pdf', dataBase64: PDF.toString('base64') },
      })
      expect(upload.status()).toBe(403)
      const del = await guest.context.request.delete(`${API}/children/${owner.childId}/documents/${doc.id}`, { headers })
      expect(del.status()).toBe(403)
      await guest.context.close()
    })

    test('los documentos del titular son suyos: no aparecen en el hijo ni los ve su familia', async ({ page, browser }) => {
      const owner = await seedChild(page, { withConsultation: false })
      const request = page.context().request
      const marker = `Póliza privada ${Date.now()}`
      await documentViaApi(request, owner.token, `/accounts/${owner.accountId}`, { title: marker, type: 'insurance' })

      // Hers, at /yo with its privacy sentence.
      await page.goto('/yo')
      const section = page.getByRole('region', { name: 'Documentos', exact: true })
      await expect(section.getByText(marker)).toBeVisible()
      await expect(section.getByText('Tus documentos son privados. Solo los ven los Tutores de tu familia si compartes tus consultas.')).toBeVisible()
      await page.goto('/yo/documentos')
      await expect(page.getByText(marker).first()).toBeVisible()

      // Not in the child's, neither in the screen nor in the API.
      await page.goto(`/children/${owner.childId}/documentos`)
      await expect(page.getByText('Aún no hay documentos').first()).toBeVisible()
      await expect(page.getByText(marker)).toHaveCount(0)
      const child = await request.get(`${API}/children/${owner.childId}/documents`, { headers: { Authorization: `Bearer ${owner.token}` } })
      expect((await child.json()).documents).toHaveLength(0)

      // Nor does a Tutor of her family reach it while she does not share.
      const guest = await secondPerson(browser, design)
      await acceptViaApi(guest.context.request, guest.token, await inviteViaApi(request, owner.token, guest.email, 'tutor'))
      const refused = await guest.context.request.get(`${API}/accounts/${owner.accountId}/documents`, { headers: { Authorization: `Bearer ${guest.token}` } })
      expect(refused.status()).toBe(403)
      expect(await refused.text()).not.toContain(marker)
      await guest.context.close()
    })
  })
}
