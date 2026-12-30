import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { useRef, useState } from 'react'
import { BoxPhotoPicker } from './BoxPhotoPicker'
import type { DetectedWord, Reading, Selection, Target } from './boxReader/types'
import type { BoxReader } from './usePickerReading'
import { stubWeb } from './cabinet.test-utils'

const word = (id: number, text: string, line: number, left: number, height = 80): DetectedWord => ({ id, text, confidence: 90, line, box: { left, top: 100 + line * 200, width: 150, height } })
const WORDS = [word(0, 'infantil', 0, 400), word(1, 'Paracetamol', 0, 100), word(2, '500', 1, 100), word(3, 'letra', 2, 100, 12)]
const photo = { image: new Blob(), url: 'blob:1', width: 800, height: 800 }

type Read = (target: Target, selection: Selection) => Promise<Reading | null>
const onAccept = vi.fn()
const onClose = vi.fn()
const rotate = vi.fn(async () => {})
let read: ReturnType<typeof vi.fn<Read>>

interface Options {
  words?: DetectedWord[]
  status?: BoxReader['status']
  targets?: Target[]
  values?: Partial<Record<Target, string>>
  accepted?: Target[]
  knownName?: string
  url?: string | null
}

function Harness({ words = WORDS, status = 'ready', targets = ['name', 'strength', 'expires'], values, accepted = [], knownName, url = photo.url }: Options) {
  const opener = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(true)
  const [targetsOnce] = useState(targets)
  const reader: BoxReader = { photo: url ? { ...photo, url } : null, words, status, progress: 0.5, read, rotate, open: vi.fn(), close: vi.fn() }
  return (
    <>
      <button ref={opener} type="button">
        abrir
      </button>
      {open && (
        <BoxPhotoPicker
          reader={reader}
          targets={targetsOnce}
          values={{ name: '', strength: '', expires: '', ...values }}
          accepted={accepted}
          knownName={knownName}
          opener={opener}
          onAccept={onAccept}
          onClose={() => {
            onClose()
            setOpen(false)
          }}
        />
      )}
    </>
  )
}

const reading = (target: Target, text: string): Reading => ({ target, text })

/** A promise the test resolves when it wants. */
function later() {
  let resolve!: (value: Reading | null) => void
  const promise = new Promise<Reading | null>((r) => (resolve = r))
  return { promise, resolve }
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const press = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(button(name))
  })
}
const input = () => screen.getByRole('textbox')
const dialog = () => screen.getByRole('dialog', { name: 'Foto de la caja' })

beforeEach(() => {
  read = vi.fn<Read>(async (target) => reading(target, target === 'name' ? 'Paracetamol' : '500 mg'))
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 400, height: 400 } as DOMRect)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('BoxPhotoPicker', () => {
  it('asks the name over the whole screen on the phone, with the focus on «Listo»', () => {
    render(<Harness />)
    expect(dialog()).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByText('Toca el nombre del medicamento')).toBeInTheDocument()
    expect(screen.getByText('Si no está marcado, pasa el dedo encima.')).toBeInTheDocument()
    expect(button('Listo')).toHaveFocus()
    expect(document.documentElement.style.overflow).toBe('hidden')
    expect(screen.queryByRole('button', { name: 'Usar' })).not.toBeInTheDocument()
    const slots = within(screen.getByRole('list', { name: 'Datos de la foto' })).getAllByRole('listitem')
    expect(slots.map((s) => s.textContent)).toEqual(['Nombre—', 'Concentración—', 'Caducidad—'])
    expect(slots[0]).toHaveAttribute('aria-current', 'step')
  })

  it('the web design lists the data at the side and speaks of the mouse', () => {
    stubWeb(true)
    render(<Harness accepted={['strength']} values={{ strength: '500 mg' }} />)
    expect(screen.getByText('Haz clic en el nombre del medicamento')).toBeInTheDocument()
    expect(screen.getByText('Si no está marcado, arrastra el ratón encima.')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Datos de la foto' })).not.toBeInTheDocument()
    expect(screen.getByText('Ahora')).toBeInTheDocument()
    expect(screen.getByText('✓ 500 mg')).toBeInTheDocument()
  })

  it('words are one tab stop in reading order, moved with the arrows', () => {
    render(<Harness />)
    const words = within(screen.getByRole('group', { name: 'Palabras de la foto' })).getAllByRole('button')
    expect(words.map((w) => w.getAttribute('aria-label'))).toEqual(['Paracetamol', 'infantil', '500', 'letra'])
    expect(words.map((w) => w.tabIndex)).toEqual([0, -1, -1, -1])
    act(() => words[0].focus())
    fireEvent.keyDown(words[0], { key: 'ArrowRight' })
    expect(words[1]).toHaveFocus()
    expect(words.map((w) => w.tabIndex)).toEqual([-1, 0, -1, -1])
    fireEvent.keyDown(words[1], { key: 'ArrowUp' })
    fireEvent.keyDown(words[0], { key: 'ArrowLeft' })
    expect(words[3]).toHaveFocus()
    fireEvent.keyDown(words[3], { key: 'a' })
    expect(words[3]).toHaveFocus()
  })

  it('choosing words reads them; a second word joins, and taking them all out asks again', async () => {
    render(<Harness />)
    await press('Paracetamol')
    expect(read).toHaveBeenLastCalledWith('name', { kind: 'words', ids: [1] })
    expect(button('Paracetamol')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('check')).toBeInTheDocument()
    expect(screen.getByText('Leímos esto. Corrígelo si hace falta.')).toBeInTheDocument()
    expect(input()).toHaveValue('Paracetamol')
    await press('infantil')
    expect(read).toHaveBeenLastCalledWith('name', { kind: 'words', ids: [1, 0] })
    await press('infantil')
    await press('Paracetamol')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByTestId('check')).not.toBeInTheDocument()
    expect(screen.getByText('Toca el nombre del medicamento')).toBeInTheDocument()
  })

  it('the reading is corrected before using it, and the three data follow one another', async () => {
    render(<Harness />)
    await press('Paracetamol')
    fireEvent.change(input(), { target: { value: '  Tempra  ' } })
    await press('Usar')
    expect(onAccept).toHaveBeenLastCalledWith({ target: 'name', text: 'Tempra' })
    expect(screen.getByText('Toca la concentración')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    await press('Saltar')
    expect(screen.getByText('Toca la fecha de caducidad')).toBeInTheDocument()
    await press('Saltar')
    expect(onClose).toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(button('abrir')).toHaveFocus()
    expect(onAccept).toHaveBeenCalledTimes(1)
  })

  it('keeps the focus inside when the pressed button goes away', async () => {
    render(<Harness />)
    await press('Paracetamol')
    act(() => button('Usar').focus())
    await press('Usar')
    expect(button('Listo')).toHaveFocus()
  })

  it('an empty text cannot be used', async () => {
    render(<Harness />)
    await press('Paracetamol')
    fireEvent.change(input(), { target: { value: '   ' } })
    expect(button('Usar')).toBeDisabled()
  })

  it('the date shows what was understood, is checked again when corrected, and proposes none when there is no possible one', async () => {
    read.mockResolvedValue({ target: 'expires', text: 'CAD 03/27', expires: { year: 2027, month: 3, day: null } })
    render(<Harness targets={['expires']} values={{ expires: 'ene 2026' }} />)
    await press('500')
    expect(screen.getByText('mar 2027')).toBeInTheDocument()
    expect(screen.getByText('«ene 2026»')).toBeInTheDocument()
    fireEvent.change(input(), { target: { value: '45/99' } })
    expect(button('Usar')).toBeDisabled()
    expect(screen.queryByText('mar 2027')).not.toBeInTheDocument()
    expect(screen.getByText(/No pudimos leer la fecha/)).toBeInTheDocument()
    fireEvent.change(input(), { target: { value: '12/04/2028' } })
    await press('Usar')
    expect(onAccept).toHaveBeenCalledWith({ target: 'expires', text: '12/04/2028', expires: { year: 2028, month: 4, day: 12 } })
    expect(onClose).toHaveBeenCalled()
  })

  it('says when nothing could be read, with the date’s own words', async () => {
    read.mockResolvedValue(null)
    const { unmount } = render(<Harness />)
    await press('500')
    expect(screen.getByText('No pudimos leer ahí.')).toBeInTheDocument()
    expect(screen.getByText('Marca otra vez o escríbelo a mano.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Usar' })).not.toBeInTheDocument()
    unmount()
    render(<Harness targets={['expires']} />)
    await press('500')
    expect(screen.getByText('No pudimos leer la fecha.')).toBeInTheDocument()
    expect(screen.getByText('Marca otra vez o elígela a mano.')).toBeInTheDocument()
  })

  it('a reading that arrives late for another datum or selection is not shown', async () => {
    const slow = later()
    const other = later()
    read.mockReturnValueOnce(slow.promise).mockReturnValueOnce(other.promise)
    render(<Harness />)
    await press('Paracetamol')
    expect(screen.getByText('Leyendo lo que señalaste…')).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
    await press('infantil')
    await act(async () => slow.resolve(reading('name', 'VIEJO')))
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    await press('Saltar')
    await act(async () => other.resolve(reading('name', 'TARDE')))
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.getByText('Toca la concentración')).toBeInTheDocument()
  })

  it('a zone drawn with the finger is read, also while the words are still being looked for', async () => {
    render(<Harness words={[]} status="detecting" />)
    expect(screen.getByText('Buscando el texto de la foto…')).toBeInTheDocument()
    expect(screen.getByText('Si no está marcado, pasa el dedo encima.')).toBeInTheDocument()
    const stage = screen.getByTestId('photo-stage')
    fireEvent.pointerDown(stage, { pointerId: 1, clientX: 50, clientY: 50 })
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: 150, clientY: 100 })
    await act(async () => {
      fireEvent.pointerUp(stage, { pointerId: 1, clientX: 150, clientY: 100 })
    })
    expect(read).toHaveBeenCalledWith('name', { kind: 'region', box: { left: 100, top: 100, width: 200, height: 100 } })
    expect(screen.getByTestId('zone')).toBeInTheDocument()
    expect(input()).toHaveValue('Paracetamol')
  })

  it('dims the photo once it has looked for the text, also when it found none, not while looking', () => {
    const { unmount } = render(<Harness words={[]} status="detecting" />)
    expect(screen.queryByTestId('dim')).not.toBeInTheDocument()
    unmount()
    render(<Harness words={[]} />)
    expect(screen.getByTestId('dim')).toBeInTheDocument()
  })

  it('with no words it asks to mark the place', () => {
    render(<Harness words={[]} />)
    expect(screen.getByText('No encontramos texto.')).toBeInTheDocument()
    expect(screen.getByText('Pasa el dedo sobre el dato para leerlo.')).toBeInTheDocument()
  })

  it('offers a known name as a shortcut, set only when touched', async () => {
    render(<Harness knownName="Tempra" />)
    await press('Ya lo escribiste antes: «Tempra»')
    expect(onAccept).toHaveBeenCalledWith({ target: 'name', text: 'Tempra' })
    expect(screen.getByText('Toca la concentración')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Ya lo escribiste/ })).not.toBeInTheDocument()
  })

  it('zooms, turns (forgetting what was chosen) and says when a finger moves the photo', async () => {
    render(<Harness />)
    const sheet = () => screen.getByRole('img', { name: 'Foto de la caja' }).parentElement!
    expect(sheet().style.width).toBe('400px')
    await press('Acercar')
    expect(sheet().style.width).toBe('600px')
    await press('Alejar')
    expect(sheet().style.width).toBe('400px')
    await press('Paracetamol')
    await press('Girar')
    expect(rotate).toHaveBeenCalled()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    await press('Mover la foto')
    expect(button('Mover la foto')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Estás moviendo la foto. Quita «Mover la foto» para marcar.')).toBeInTheDocument()
  })

  it('Escape closes it and gives the focus back', () => {
    render(<Harness />)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
    expect(button('abrir')).toHaveFocus()
    expect(document.documentElement.style.overflow).toBe('')
  })

  it('shows no photo while there is none', () => {
    render(<Harness url={null} words={[]} status="detecting" />)
    expect(screen.queryByRole('img', { name: 'Foto de la caja' })).not.toBeInTheDocument()
  })
})
