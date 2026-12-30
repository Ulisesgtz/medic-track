import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CabinetFormPage } from './CabinetFormPage'
import * as canvas from './boxReader/canvas'
import { openReader } from './boxReader/reader'
import * as upright from '../consultations/uprightPhoto'
import { account, bodyOf, callsOf, item, renderAt, stubApi, stubWeb } from './cabinet.test-utils'

// The real reader hook and session, over a fake canvas and engine.
vi.mock('./boxReader/canvas', () => ({ sizeOf: vi.fn(), renderCopy: vi.fn(), grayPixels: vi.fn() }))
vi.mock('./boxReader/reader', () => ({ openReader: vi.fn() }))
vi.mock('../consultations/shrinkPhoto', () => ({
  shrinkPhoto: vi.fn(async (f: File) => f),
  blobToBase64: vi.fn(async () => 'BASE64'),
}))

const NEW = '/botiquin/nuevo'

// Each word of the fake photo is read back as itself; the date is far ahead on purpose.
const READS: Record<string, string> = { '100': 'TEMPRA®', '300': '500 mg', '500': 'CAD 03/45' }
const WORDS = ['TEMPRA', '500', 'CAD'].map((text, i) => ({ text, confidence: 90, bbox: { x0: 100, y0: 100 + 200 * i, x1: 300, y1: 180 + 200 * i } }))
const close = vi.fn()

/** The engine reads the crop it is given: the copy carries where it was cut from. */
function fakeEngine() {
  vi.mocked(canvas.sizeOf).mockResolvedValue({ width: 1200, height: 800 })
  vi.mocked(canvas.renderCopy).mockImplementation(async (_image, plan) => new Blob([String(Math.round((plan.crop.top + plan.crop.height / 2) / 200) * 200 - 100)]))
  vi.mocked(canvas.grayPixels).mockImplementation(async (_image, _crop, size) => new Uint8Array(size.width * size.height))
  vi.mocked(openReader).mockImplementation(() => ({
    close,
    recognize: async (image, mode) =>
      mode === '11'
        ? { text: '', confidence: 90, blocks: [{ paragraphs: [{ lines: [{ words: WORDS }] }] }] }
        : { text: READS[await image.text()] ?? '', confidence: 90, blocks: null },
  }))
  vi.spyOn(upright, 'uprightForOcr').mockImplementation(async (file) => file)
}

const photoFile = () => new File(['x'], 'caja.jpg', { type: 'image/jpeg' })

async function choosePhoto(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByLabelText('Nombre')
  await user.upload(screen.getByTestId('cabinet-gallery'), photoFile())
  const dialog = await screen.findByRole('dialog', { name: 'Foto de la caja' })
  await within(dialog).findByRole('button', { name: 'TEMPRA' })
  return dialog
}

function api(extra: Record<string, unknown> = {}) {
  return stubApi({
    'GET /accounts/me': { body: account() },
    'POST /accounts/a1/medicine-cabinet': { status: 201, body: item({ id: 'new1' }) },
    'GET /accounts/a1/medicine-cabinet/m1': { body: item({ hasPhoto: true, note: 'cajón', expires: { year: 2027, month: 3, day: 12 } }) },
    'GET /accounts/a1/medicine-cabinet/m1/photo': { body: { photoBase64: 'AAA' } },
    'PUT /accounts/a1/medicine-cabinet/m1': { body: item() },
    ...(extra as Record<string, { status?: number; body?: unknown }>),
  })
}

async function fillRequired(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Nombre'), 'Zinc')
  await user.type(screen.getByLabelText(/^Cantidad/), '2')
  await user.click(screen.getByRole('button', { name: 'cajas' }))
  await user.selectOptions(screen.getByLabelText('Mes'), '3')
  await user.selectOptions(screen.getByLabelText('Año'), '2027')
}

describe('CabinetFormPage', () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:caja')
    URL.revokeObjectURL = vi.fn()
    fakeEngine()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('adds a medicine typed by hand and goes to its detail', async () => {
    const mock = api()
    renderAt(NEW, <CabinetFormPage />, NEW)
    const user = userEvent.setup()
    expect(await screen.findByRole('heading', { name: 'Agregar al botiquín', level: 1 })).toBeInTheDocument()
    expect(screen.getByText('Con foto, señalas en la caja cada dato y la app lo lee en tu teléfono.')).toBeInTheDocument()
    await fillRequired(user)
    await user.type(screen.getByLabelText(/Concentración/), '50 mg')
    await user.selectOptions(screen.getByLabelText('Día (opcional)'), '12')
    await user.type(screen.getByLabelText(/Nota/), 'cajón')
    await user.click(screen.getByRole('button', { name: 'Guardar en el botiquín' }))
    expect(await screen.findByText('DETALLE')).toBeInTheDocument()
    expect(bodyOf(mock, 'POST /accounts/a1/medicine-cabinet')).toEqual({
      name: 'Zinc',
      strength: '50 mg',
      quantity: 2,
      unit: 'box',
      expires: { year: 2027, month: 3, day: 12 },
      note: 'cajón',
    })
  })

  it('saves a medicine with only its name (the rest is optional)', async () => {
    const mock = api()
    renderAt(NEW, <CabinetFormPage />, NEW)
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Nombre'), 'Zinc')
    expect(screen.getByLabelText('Cantidad (opcional)')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: /^Caducidad ?\(opcional\)$/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Guardar en el botiquín' }))
    expect(await screen.findByText('DETALLE')).toBeInTheDocument()
    expect(bodyOf(mock, 'POST /accounts/a1/medicine-cabinet')).toEqual({ name: 'Zinc', strength: '', quantity: null, unit: null, expires: null, note: '' })
  })

  it('empties the quantity, the unit and the date of a saved medicine', async () => {
    const mock = api()
    renderAt('/botiquin/m1/editar', <CabinetFormPage />, '/botiquin/:itemId/editar')
    const user = userEvent.setup()
    await waitFor(() => expect(screen.getByLabelText('Nombre')).toHaveValue('Paracetamol infantil'))
    await user.clear(screen.getByLabelText(/^Cantidad/))
    await user.click(screen.getByRole('button', { name: 'frascos' }))
    for (const field of ['Mes', 'Año', 'Día (opcional)']) await user.selectOptions(screen.getByLabelText(field), '')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(bodyOf(mock, 'PUT /accounts/a1/medicine-cabinet/m1')).toMatchObject({ quantity: null, unit: null, expires: null }))
  })

  it('says what is missing before asking the server, and shows the server’s field messages', async () => {
    const mock = api({ 'POST /accounts/a1/medicine-cabinet': { status: 400, body: { error: 'validation_error', details: [{ field: 'name', message: 'Del servidor.' }] } } })
    renderAt(NEW, <CabinetFormPage />, NEW)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Guardar en el botiquín' }))
    expect(screen.getByText('Escribe el nombre del medicamento.')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Mes'), '3')
    await user.click(screen.getByRole('button', { name: 'Guardar en el botiquín' }))
    expect(screen.getByText('Elige el mes y el año, o deja la fecha vacía.')).toBeInTheDocument()
    expect(callsOf(mock)).not.toContain('POST /accounts/a1/medicine-cabinet')
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'cajas' }))
    await user.click(screen.getByRole('button', { name: 'tabletas' }))
    await user.click(screen.getByRole('button', { name: 'Guardar en el botiquín' }))
    expect(await screen.findByText('Del servidor.')).toBeInTheDocument()
  })

  it('opens the plan notice, says the cap, or that it could not save — keeping what was typed', async () => {
    api({ 'POST /accounts/a1/medicine-cabinet': { status: 422, body: { error: 'freemium_consultation_limit_exceeded', reason: 'medicine_cabinet' } } })
    const first = renderAt(NEW, <CabinetFormPage />, NEW)
    const user = userEvent.setup()
    await screen.findByLabelText('Nombre')
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Guardar en el botiquín' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Ahora no' }))
    expect(screen.getByLabelText('Nombre')).toHaveValue('Zinc')
    first.unmount()

    api({ 'POST /accounts/a1/medicine-cabinet': { status: 422, body: { error: 'cabinet_limit_exceeded' } } })
    const second = renderAt(NEW, <CabinetFormPage />, NEW)
    await screen.findByLabelText('Nombre')
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Guardar en el botiquín' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('El botiquín ya tiene el máximo de medicamentos')
    second.unmount()

    api({ 'POST /accounts/a1/medicine-cabinet': { status: 500, body: {} } })
    renderAt(NEW, <CabinetFormPage />, NEW)
    await screen.findByLabelText('Nombre')
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Guardar en el botiquín' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar')
  })

  it('when the photo storage does not answer it says so neutrally and keeps what was typed (specs/084)', async () => {
    const user = userEvent.setup()
    api({ 'POST /accounts/a1/medicine-cabinet': { status: 503, body: { error: 'photo_storage_unavailable', message: 'The photo storage did not respond; nothing was saved' } } })
    renderAt(NEW, <CabinetFormPage />, NEW)
    await screen.findByLabelText('Nombre')
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Guardar en el botiquín' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar. Intenta de nuevo.')
    expect(screen.getByLabelText('Nombre')).not.toHaveValue('')
  })

  it('choosing a photo opens its screen and fills nothing by itself, keeping what was typed', async () => {
    api()
    renderAt(NEW, <CabinetFormPage />, NEW)
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Nombre'), 'Mío')
    expect(screen.queryByRole('button', { name: /Leer de la foto/ })).not.toBeInTheDocument()
    const dialog = await choosePhoto(user)
    expect(within(dialog).getByRole('button', { name: 'TEMPRA' })).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre')).toHaveValue('Mío')
    expect(screen.getByLabelText(/Concentración/, { selector: '#cabinet-strength' })).toHaveValue('')
    expect(screen.getByLabelText('Mes')).toHaveValue('')
    expect(screen.queryByText('Leído de tu foto')).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Listo' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Abrir la foto' })).toHaveFocus()
    expect(screen.getByText('Ábrela para leer otro dato. Se guarda con el medicamento.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cambiar foto' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Leer de la foto/ })).toHaveLength(3)
  })

  it('each accepted reading replaces its field, marked until edited, and saving sends the same as ever', async () => {
    const mock = api()
    renderAt(NEW, <CabinetFormPage />, NEW)
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Nombre'), 'Mío')
    await user.selectOptions(screen.getByLabelText('Día (opcional)'), '12')
    await user.type(screen.getByLabelText(/^Cantidad/), '1')
    await user.click(screen.getByRole('button', { name: 'frascos' }))
    await user.type(screen.getByLabelText(/Nota/), 'cajón')
    const dialog = await choosePhoto(user)
    for (const word of ['TEMPRA', '500', 'CAD']) {
      await user.click(within(dialog).getByRole('button', { name: word }))
      await user.click(await within(dialog).findByRole('button', { name: 'Usar' }))
    }
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Nombre')).toHaveValue('TEMPRA')
    expect(screen.getByLabelText(/Concentración/, { selector: '#cabinet-strength' })).toHaveValue('500 mg')
    expect(screen.getByLabelText('Mes')).toHaveValue('3')
    expect(screen.getByLabelText('Año')).toHaveValue('2045')
    expect(screen.getByLabelText('Día (opcional)')).toHaveValue('')
    expect(screen.getByLabelText(/^Cantidad/)).toHaveValue('1')
    expect(screen.getByLabelText(/Nota/)).toHaveValue('cajón')
    expect(screen.getAllByText('Leído de tu foto')).toHaveLength(3)
    await user.type(screen.getByLabelText('Nombre'), ' x')
    expect(screen.getAllByText('Leído de tu foto')).toHaveLength(2)
    await user.click(screen.getByRole('button', { name: 'Guardar en el botiquín' }))
    await waitFor(() =>
      expect(bodyOf(mock, 'POST /accounts/a1/medicine-cabinet')).toEqual({
        name: 'TEMPRA x',
        strength: '500 mg',
        quantity: 1,
        unit: 'bottle',
        expires: { year: 2045, month: 3, day: null },
        note: 'cajón',
        photoBase64: 'BASE64',
      }),
    )
  })

  it('«Leer de la foto» asks only that datum and shows what the field already says', async () => {
    api()
    renderAt(NEW, <CabinetFormPage />, NEW)
    const user = userEvent.setup()
    await user.click(within(await choosePhoto(user)).getByRole('button', { name: 'Listo' }))
    await user.type(screen.getByLabelText(/Concentración/, { selector: '#cabinet-strength' }), '100 mg')
    const from = screen.getByRole('button', { name: 'Leer de la foto: Concentración' })
    await user.click(from)
    const dialog = screen.getByRole('dialog', { name: 'Foto de la caja' })
    expect(within(dialog).getByText('Toca la concentración')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: '500' }))
    expect(await within(dialog).findByText('«100 mg»')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Usar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(from).toHaveFocus()
    expect(screen.getByLabelText(/Concentración/, { selector: '#cabinet-strength' })).toHaveValue('500 mg')
    await user.click(screen.getByRole('button', { name: 'Abrir la foto' }))
    expect(within(screen.getByRole('dialog')).getByText('Toca el nombre del medicamento')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('changing the photo reads the new one and releases the old one, as leaving does', async () => {
    api()
    const { unmount } = renderAt(NEW, <CabinetFormPage />, NEW)
    const user = userEvent.setup()
    await user.click(within(await choosePhoto(user)).getByRole('button', { name: 'Listo' }))
    vi.mocked(URL.revokeObjectURL).mockClear()
    const dialog = await choosePhoto(user)
    expect(URL.revokeObjectURL).toHaveBeenCalled()
    await user.click(within(dialog).getByRole('button', { name: 'Listo' }))
    unmount()
    expect(close).toHaveBeenCalled()
  })

  it('offers a name the family already wrote when it shows in the photo, and sets it only when touched', async () => {
    api({ 'GET /accounts/a1/medicine-cabinet': { body: { items: [item({ name: 'Tempra' })], canEdit: true, canAdd: true, limit: 200 } } })
    renderAt(NEW, <CabinetFormPage />, NEW)
    const user = userEvent.setup()
    const dialog = await choosePhoto(user)
    const shortcut = await within(dialog).findByRole('button', { name: 'Ya lo escribiste antes: «Tempra»' })
    expect(screen.getByLabelText('Nombre')).toHaveValue('')
    await user.click(shortcut)
    expect(screen.getByLabelText('Nombre')).toHaveValue('Tempra')
    expect(screen.getByText('Leído de tu foto')).toBeInTheDocument()
  })

  it('a photo this browser cannot show is not opened: it says to type, and the photo is saved the same', async () => {
    vi.mocked(canvas.sizeOf).mockResolvedValue(null)
    const mock = api()
    renderAt(NEW, <CabinetFormPage />, NEW)
    const user = userEvent.setup()
    await screen.findByLabelText('Nombre')
    await user.upload(screen.getByTestId('cabinet-camera'), photoFile())
    expect(await screen.findByText('No pudimos abrir la foto')).toBeInTheDocument()
    expect(screen.getByText('Captúralo a mano. La foto se guarda con el medicamento.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Leer de la foto|Abrir la foto/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cambiar foto' })).toBeInTheDocument()
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Guardar en el botiquín' }))
    await waitFor(() => expect(bodyOf(mock, 'POST /accounts/a1/medicine-cabinet')?.photoBase64).toBe('BASE64'))
  })

  it('a saved photo is not read; a new one over it is', async () => {
    api()
    renderAt('/botiquin/m1/editar', <CabinetFormPage />, '/botiquin/:itemId/editar')
    const user = userEvent.setup()
    await screen.findByAltText('Foto de la caja')
    expect(screen.queryByRole('button', { name: /Leer de la foto|Abrir la foto/ })).not.toBeInTheDocument()
    const dialog = await choosePhoto(user)
    expect(screen.getByLabelText('Nombre')).toHaveValue('Paracetamol infantil')
    await user.click(within(dialog).getByRole('button', { name: 'Listo' }))
    expect(screen.getByRole('button', { name: 'Abrir la foto' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Quitar foto' })).not.toBeInTheDocument()
  })

  it('from a consultation: the prescription’s name, its origin and the way back to it', async () => {
    api()
    stubWeb(true)
    renderAt({ pathname: NEW, state: { fromConsultation: { consultationId: 'c1', name: 'Amoxicilina', consultDate: '2026-10-18', doctor: 'Dra. Laura Cázares' } } }, <CabinetFormPage />, NEW)
    expect(await screen.findByText('Desde la consulta del 18 oct')).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre')).toHaveValue('Amoxicilina')
    expect(screen.getByText('De la receta')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← Consulta' })).toHaveAttribute('href', '/consultations/c1')
    expect(screen.getByRole('button', { name: 'Elegir foto' })).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByText('CONSULTA')).toBeInTheDocument()
  })

  it('asks before leaving with something typed', async () => {
    api()
    renderAt(NEW, <CabinetFormPage />, NEW)
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Nombre'), 'Zinc')
    await user.click(screen.getByRole('link', { name: '← Botiquín' }))
    let dialog = await screen.findByRole('dialog', { name: '¿Salir de todos modos?' })
    await user.click(within(dialog).getByRole('button', { name: 'Seguir editando' }))
    expect(screen.getByLabelText('Nombre')).toHaveValue('Zinc')
    await user.click(screen.getByRole('link', { name: '← Botiquín' }))
    dialog = await screen.findByRole('dialog', { name: '¿Salir de todos modos?' })
    await user.click(within(dialog).getByRole('button', { name: 'Descartar' }))
    expect(await screen.findByText('LISTA')).toBeInTheDocument()
  })

  it('edits a saved medicine: its values, its photo kept or removed', async () => {
    const mock = api()
    renderAt('/botiquin/m1/editar', <CabinetFormPage />, '/botiquin/:itemId/editar')
    const user = userEvent.setup()
    expect(await screen.findByRole('heading', { name: 'Editar medicamento', level: 1 })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('Nombre')).toHaveValue('Paracetamol infantil'))
    expect(screen.getByLabelText('Día (opcional)')).toHaveValue('12')
    expect(await screen.findByAltText('Foto de la caja')).toHaveAttribute('src', 'data:image/jpeg;base64,AAA')
    await user.clear(screen.getByLabelText(/^Cantidad/))
    await user.type(screen.getByLabelText(/^Cantidad/), '1')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(bodyOf(mock, 'PUT /accounts/a1/medicine-cabinet/m1')).toMatchObject({ quantity: 1, note: 'cajón' }))
    expect(bodyOf(mock, 'PUT /accounts/a1/medicine-cabinet/m1').photoBase64).toBeUndefined()
  })

  it('removing the saved photo sends it empty', async () => {
    const mock = api()
    renderAt('/botiquin/m1/editar', <CabinetFormPage />, '/botiquin/:itemId/editar')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Quitar foto' }))
    expect(screen.getByRole('button', { name: 'Tomar foto' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(bodyOf(mock, 'PUT /accounts/a1/medicine-cabinet/m1')?.photoBase64).toBe(''))
  })

  it('says when the medicine to edit could not load', async () => {
    stubApi({ 'GET /accounts/me': { body: account() }, 'GET /accounts/a1/medicine-cabinet/m1': { status: 500, body: {} } })
    renderAt('/botiquin/m1/editar', <CabinetFormPage />, '/botiquin/:itemId/editar')
    expect(await screen.findByText(/No pudimos cargar el botiquín/)).toBeInTheDocument()
  })
})
