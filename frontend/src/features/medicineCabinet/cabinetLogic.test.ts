import { describe, expect, it, vi, afterEach } from 'vitest'
import { cabinetAccess } from './cabinetAccess'
import { EMPTY_VALUES, acceptReading, isDirty, shownValues, toInput, validate, valuesOf, yearOptions } from './cabinetForm'
import {
  CABINET,
  addedBy,
  editedBy,
  entryCount,
  expiresDate,
  expiresLine,
  fromConsultation,
  listCount,
  noResults,
  quantityText,
  shortcutName,
  unitLabel,
} from './cabinetText'
import { CabinetApiError, createCabinetItem, deleteCabinetItem, fetchCabinet, fetchCabinetItem, fetchCabinetPhoto, updateCabinetItem } from './api'
import { account, item, stubApi } from './cabinet.test-utils'
import { CABINET_UNITS } from './types'
import type { Account } from '../home/types'

const asAccount = (a: unknown) => a as Account

describe('cabinetText (Principio I)', () => {
  const every: string[] = []
  const walk = (v: unknown) => {
    if (typeof v === 'string') every.push(v)
    else if (typeof v === 'function') every.push(String((v as (s: string) => string)('Zinc')))
    else if (v && typeof v === 'object') Object.values(v).forEach(walk)
  }
  walk(CABINET)
  every.push(
    expiresLine({ year: 2020, month: 1, day: 1 }),
    entryCount(1),
    entryCount(7),
    listCount(2, 7, true),
    listCount(1, 1, false),
    noResults('x'),
    quantityText(1, 'box'),
    quantityText(20, 'tablet'),
    quantityText(0, null),
    quantityText(null, 'box'),
    shortcutName('Amoxicilina'),
  )

  it('never says a medicine expired, can or can’t be used, nor advises', () => {
    for (const s of every) expect(s).not.toMatch(/caducad|vencid|se puede usar|no usar|tirar|urgente|alerta|debes|deber[ií]as|recomend|peligr/i)
  })

  it('has the photo screen’s sentences of the contract, with «haz clic en» and the mouse on the web (specs/113)', () => {
    const { picker } = CABINET
    expect(picker.ask.name).toEqual({ phone: 'Toca el nombre del medicamento', web: 'Haz clic en el nombre del medicamento' })
    expect(picker.ask.strength).toEqual({ phone: 'Toca la concentración', web: 'Haz clic en la concentración' })
    expect(picker.ask.expires).toEqual({ phone: 'Toca la fecha de caducidad', web: 'Haz clic en la fecha de caducidad' })
    expect(picker.help).toEqual({ phone: 'Si no está marcado, pasa el dedo encima.', web: 'Si no está marcado, arrastra el ratón encima.' })
    expect(picker.noTextHelp).toEqual({ phone: 'Pasa el dedo sobre el dato para leerlo.', web: 'Arrastra el ratón sobre el dato para leerlo.' })
    expect([picker.searching, picker.noText, picker.read, picker.unreadable, picker.unreadableHelp, picker.badDate, picker.badDateHelp, picker.moving, picker.now]).toEqual([
      'Buscando el texto de la foto…',
      'No encontramos texto.',
      'Leímos esto. Corrígelo si hace falta.',
      'No pudimos leer ahí.',
      'Marca otra vez o escríbelo a mano.',
      'No pudimos leer la fecha.',
      'Marca otra vez o elígela a mano.',
      'Estás moviendo la foto. Quita «Mover la foto» para marcar.',
      'Ahora',
    ])
    expect(`${picker.currentLead} «100 mg»${picker.currentRest}`).toBe('Ahora dice «100 mg». Se cambia si usas lo leído.')
    expect(picker.willBe).toBe('Se pondrá')
    expect(picker.known('Tempra')).toBe('Ya lo escribiste antes: «Tempra»')
    expect([picker.use, picker.skip, picker.done, picker.zoomIn, picker.zoomOut, picker.rotate, picker.move]).toEqual(['Usar', 'Saltar', 'Listo', 'Acercar', 'Alejar', 'Girar', 'Mover la foto'])
    expect([CABINET.photoKept, CABINET.openPhoto, CABINET.changePhoto, CABINET.readFromPhoto]).toEqual(['Ábrela para leer otro dato. Se guarda con el medicamento.', 'Abrir la foto', 'Cambiar foto', 'Leer de la foto'])
  })

  it('writes the date only as typed, with the quantity’s words', () => {
    expect(expiresDate({ year: 2027, month: 3, day: null })).toBe('mar 2027')
    expect(expiresLine({ year: 2027, month: 3, day: 12 })).toBe('Caduca: 12 mar 2027')
    expect(quantityText(2, 'bottle')).toBe('2 frascos')
    expect(quantityText(1, 'bottle')).toBe('1 frasco')
    expect(quantityText(100, 'ml')).toBe('100 ml')
    // Each on its own: the number, or the unit's name; nothing when both were left empty. 0 is a quantity.
    expect(quantityText(2, null)).toBe('2')
    expect(quantityText(0, null)).toBe('0')
    expect(quantityText(0, 'box')).toBe('0 cajas')
    expect(quantityText(null, 'bottle')).toBe('frascos')
    expect(quantityText(null, null)).toBe('')
    expect(quantityText(1, 'sachet')).toBe('1 sobre')
    expect(quantityText(2, 'sachet')).toBe('2 sobres')
    expect(quantityText(1, 'ampoule')).toBe('1 ampolleta')
    expect(quantityText(3, 'ampoule')).toBe('3 ampolletas')
    expect(quantityText(null, 'ampoule')).toBe('ampolletas')
    expect(CABINET_UNITS.map(unitLabel)).toEqual(['cajas', 'tabletas', 'frascos', 'sobres', 'ampolletas', 'ml'])
    expect(unitLabel('tablet')).toBe('tabletas')
    expect(listCount(7, 7, false)).toBe('7 medicamentos')
    expect(listCount(2, 7, true)).toBe('2 de 7 medicamentos')
    expect(entryCount(7)).toBe('7 medicamentos en el botiquín')
    expect(noResults('xyz')).toBe('Ningún medicamento del botiquín se llama «xyz».')
    expect(addedBy('Ana', new Date(2026, 10, 6, 12).toISOString())).toBe('Agregado por Ana · 6 nov')
    expect(editedBy('Luis', new Date(2026, 10, 7, 12).toISOString())).toBe('Editado por Luis · 7 nov')
    expect(fromConsultation('2026-10-18', 'Dra. Laura Cázares')).toEqual({
      lead: 'Desde la consulta del 18 oct',
      rest: ' · Dra. Laura Cázares. El nombre viene de la receta; puedes cambiarlo.',
    })
    expect(CABINET.removeTitle('Zinc')).toBe('¿Quitar Zinc?')
  })
})

describe('cabinetAccess', () => {
  it('the owner sees and edits; adds only with the paid plan', () => {
    expect(cabinetAccess(undefined)).toEqual({ ownerId: undefined, canView: false, canEdit: false, canAdd: false, isFree: false })
    expect(cabinetAccess(asAccount(account()))).toEqual({ ownerId: 'a1', canView: true, canEdit: true, canAdd: true, isFree: false })
    expect(cabinetAccess(asAccount(account({ plan: 'free' })))).toMatchObject({ canEdit: true, canAdd: false, isFree: true })
  })

  it('a member works with the family owner’s cabinet and plan', () => {
    const fam = (role: string, plan = 'paid') => asAccount(account({ plan: 'free', family: { role, ownerAccountId: 'owner', ownerName: 'Ana', plan, readOnly: plan !== 'paid' } }))
    expect(cabinetAccess(fam('tutor'))).toEqual({ ownerId: 'owner', canView: true, canEdit: true, canAdd: true, isFree: false })
    expect(cabinetAccess(fam('tutor', 'free'))).toMatchObject({ canView: true, canEdit: false, canAdd: false, isFree: true })
    expect(cabinetAccess(fam('caregiver'))).toMatchObject({ canView: true, canEdit: false, canAdd: false })
    expect(cabinetAccess(fam('child'))).toMatchObject({ canView: false })
  })
})

describe('cabinetForm', () => {
  const full = { ...EMPTY_VALUES, name: ' Zinc ', quantity: '2', unit: 'box' as const, month: '3', year: '2027' }

  it('checks what the server checks', () => {
    expect(validate(full)).toEqual({})
    // Only the name is required (the owner's change of 2026-12-30).
    expect(validate(EMPTY_VALUES)).toEqual({ name: CABINET.required.name })
    expect(validate({ ...EMPTY_VALUES, name: 'Zinc' })).toEqual({})
    expect(validate({ ...EMPTY_VALUES, name: 'Zinc', quantity: '0' })).toEqual({})
    expect(validate({ ...EMPTY_VALUES, name: 'Zinc', unit: 'ml' })).toEqual({})
    for (const half of [{ month: '3' }, { year: '2027' }, { day: '12' }, { year: '2027', day: '12' }]) {
      expect(validate({ ...EMPTY_VALUES, name: 'Zinc', ...half })).toEqual({ expires: 'Elige el mes y el año, o deja la fecha vacía.' })
    }
    expect(validate({ ...full, quantity: '1000' }).quantity).toBeDefined()
    expect(validate({ ...full, month: '2', day: '30' }).expires).toBe(CABINET.required.day)
    expect(validate({ ...full, day: '12' })).toEqual({})
  })

  it('builds the input and reads a saved medicine back', () => {
    expect(toInput({ ...full, strength: ' 500 mg ', note: ' cajón ' })).toEqual({
      name: 'Zinc',
      strength: '500 mg',
      quantity: 2,
      unit: 'box',
      expires: { year: 2027, month: 3, day: null },
      note: 'cajón',
    })
    expect(toInput({ ...full, day: '12' }).expires?.day).toBe(12)
    expect(toInput({ ...EMPTY_VALUES, name: 'Zinc' })).toEqual({ name: 'Zinc', strength: '', quantity: null, unit: null, expires: null, note: '' })
    expect(toInput({ ...EMPTY_VALUES, name: 'Zinc', quantity: '0' }).quantity).toBe(0)
    expect(valuesOf(item({ quantity: null, unit: null, expires: null }))).toMatchObject({ quantity: '', unit: '', month: '', year: '', day: '' })
    expect(valuesOf(item({ quantity: 0 })).quantity).toBe('0')
    expect(valuesOf(item({ expires: { year: 2027, month: 3, day: 12 } }))).toMatchObject({ name: 'Paracetamol infantil', quantity: '2', unit: 'bottle', day: '12' })
    expect(valuesOf(item()).day).toBe('')
    expect(isDirty(full, full)).toBe(false)
    expect(isDirty({ ...full, note: 'x' }, full)).toBe(true)
  })

  it('an accepted reading replaces its field, cut to the field’s length; the date replaces month, year and day', () => {
    const v = { ...EMPTY_VALUES, name: 'Mío', strength: '1 g', day: '12', quantity: '2', unit: 'box' as const, note: 'cajón' }
    expect(acceptReading(v, { target: 'name', text: 'a'.repeat(130) })).toEqual({ ...v, name: 'a'.repeat(120) })
    expect(acceptReading(v, { target: 'strength', text: 'b'.repeat(70) })).toEqual({ ...v, strength: 'b'.repeat(60) })
    expect(acceptReading(v, { target: 'expires', text: '03/27', expires: { year: 2027, month: 3, day: null } })).toEqual({ ...v, month: '3', year: '2027', day: '' })
    expect(acceptReading(v, { target: 'expires', text: '1/3/27', expires: { year: 2027, month: 3, day: 1 } })).toMatchObject({ day: '1' })
    expect(acceptReading(v, { target: 'expires', text: 'nada' })).toBe(v)
  })

  it('writes what the three readable fields say now', () => {
    expect(shownValues(EMPTY_VALUES)).toEqual({ name: '', strength: '', expires: '' })
    expect(shownValues({ ...EMPTY_VALUES, name: 'Zinc', month: '3', year: '2027' })).toEqual({ name: 'Zinc', strength: '', expires: 'mar 2027' })
    expect(shownValues({ ...EMPTY_VALUES, day: '12', month: '3', year: '2027' }).expires).toBe('12 mar 2027')
    expect(shownValues({ ...EMPTY_VALUES, year: '2027' }).expires).toBe('2027')
  })

  it('offers three years back and ten ahead, plus the saved one', () => {
    const years = yearOptions(new Date(2026, 0, 1))
    expect(years[0]).toBe(2023)
    expect(years.at(-1)).toBe(2036)
    expect(yearOptions(new Date(2026, 0, 1), '2050').at(-1)).toBe(2050)
    expect(yearOptions(new Date(2026, 0, 1), '2027')).toHaveLength(14)
  })
})

describe('api', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('calls the six routes under the owner’s account', async () => {
    const mock = stubApi({
      'GET /accounts/o1/medicine-cabinet': { body: { items: [], canAdd: true, canEdit: true, limit: 200 } },
      'POST /accounts/o1/medicine-cabinet': { status: 201, body: item() },
      'GET /accounts/o1/medicine-cabinet/m1': { body: item() },
      'PUT /accounts/o1/medicine-cabinet/m1': { body: item() },
      'DELETE /accounts/o1/medicine-cabinet/m1': { status: 204 },
      'GET /accounts/o1/medicine-cabinet/m1/photo': { body: { photoBase64: 'AA' } },
    })
    const input = { name: 'x', strength: '', quantity: 1, unit: 'ml' as const, expires: { year: 2027, month: 1, day: null }, note: '' }
    await fetchCabinet('o1', 't')
    await createCabinetItem('o1', input, 't')
    await fetchCabinetItem('o1', 'm1', 't')
    await updateCabinetItem('o1', 'm1', input, 't')
    await deleteCabinetItem('o1', 'm1', 't')
    expect(await fetchCabinetPhoto('o1', 'm1', 't')).toEqual({ photoBase64: 'AA' })
    expect(mock).toHaveBeenCalledTimes(6)
  })

  it('names each refusal', async () => {
    const kinds: [number, unknown, string][] = [
      [403, {}, 'forbidden'],
      [404, {}, 'not_found'],
      [400, { error: 'validation_error', details: [{ field: 'name', message: 'm' }] }, 'validation_error'],
      [422, { error: 'freemium_consultation_limit_exceeded', reason: 'medicine_cabinet' }, 'plan_required'],
      [422, { error: 'cabinet_limit_exceeded' }, 'limit'],
      [503, { error: 'photo_storage_unavailable' }, 'photo_storage'],
      [503, {}, 'unknown'],
      [500, {}, 'unknown'],
    ]
    for (const [status, body, kind] of kinds) {
      stubApi({ 'GET /accounts/o1/medicine-cabinet': { status, body } })
      const err = await fetchCabinet('o1', null).catch((e: unknown) => e)
      expect(err).toBeInstanceOf(CabinetApiError)
      expect((err as CabinetApiError).kind).toBe(kind)
    }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => Promise.reject(new Error('no json')) }))
    expect(((await fetchCabinet('o1', null).catch((e: unknown) => e)) as CabinetApiError).kind).toBe('unknown')
  })
})
