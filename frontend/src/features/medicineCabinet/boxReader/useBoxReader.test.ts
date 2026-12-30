import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useBoxReader } from './useBoxReader'
import * as canvas from './canvas'
import * as orientation from '../../consultations/orientation'
import * as upright from '../../consultations/uprightPhoto'
import { openReader } from './reader'
import type { PageMode, Recognition } from './types'

vi.mock('./canvas', () => ({ sizeOf: vi.fn(), renderCopy: vi.fn(), grayPixels: vi.fn() }))
vi.mock('./reader', () => ({ openReader: vi.fn() }))

const word = (text: string) => ({ text, confidence: 90, bbox: { x0: 100, y0: 100, x1: 300, y1: 180 } })
const found = (...texts: string[]): Recognition => ({ text: texts.join(' '), confidence: 90, blocks: [{ paragraphs: [{ lines: [{ words: texts.map(word) }] }] }] })
const line = (text: string): Recognition => ({ text, confidence: 90, blocks: null })

/** A promise the test resolves when it wants. */
function later<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

let recognize: ReturnType<typeof vi.fn<(image: Blob, mode: PageMode) => Promise<Recognition>>>
let close: ReturnType<typeof vi.fn<() => void>>
let urls = 0
const revoke = vi.fn()

beforeEach(() => {
  urls = 0
  URL.createObjectURL = vi.fn(() => `blob:${++urls}`)
  URL.revokeObjectURL = revoke
  recognize = vi.fn(async (_image: Blob, mode: PageMode) => (mode === '11' ? found('TEMPRA', '500') : line('TEMPRA®')))
  close = vi.fn()
  vi.mocked(openReader).mockImplementation(() => ({ recognize, close }))
  vi.mocked(canvas.sizeOf).mockResolvedValue({ width: 1200, height: 800 })
  vi.mocked(canvas.renderCopy).mockImplementation(async (image) => image)
  vi.mocked(canvas.grayPixels).mockImplementation(async (_image, _crop, size) => new Uint8Array(size.width * size.height))
  vi.spyOn(upright, 'uprightForOcr').mockImplementation(async (file) => new Blob([file.name]))
  vi.spyOn(orientation, 'rotatedCopy').mockResolvedValue(new Blob(['turned']))
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

const photoFile = (name = 'caja.jpg') => new File(['x'], name)

async function opened(name?: string) {
  const hook = renderHook(() => useBoxReader())
  await act(async () => {
    await hook.result.current.open(photoFile(name))
  })
  return hook
}

describe('useBoxReader', () => {
  it('starts idle and empty', () => {
    const { result } = renderHook(() => useBoxReader())
    expect(result.current).toMatchObject({ photo: null, words: [], status: 'idle', progress: 0 })
    expect(openReader).not.toHaveBeenCalled()
  })

  it('open shows the upright photo and the detected words', async () => {
    const { result } = await opened()
    expect(result.current.photo).toMatchObject({ url: 'blob:1', width: 1200, height: 800 })
    expect(result.current.words.map((w) => w.text)).toEqual(['TEMPRA', '500'])
    expect(result.current.status).toBe('ready')
    expect(result.current.progress).toBe(1)
  })

  it('shows the photo while it is still detecting, with the progress, and lets a region be read', async () => {
    const detection = later<Recognition>()
    recognize.mockImplementation((_image, mode) => (mode === '11' ? detection.promise : Promise.resolve(line('500 mg'))))
    const { result } = renderHook(() => useBoxReader())
    let opening!: Promise<void>
    act(() => {
      opening = result.current.open(photoFile())
    })
    await waitFor(() => expect(result.current.photo).not.toBeNull())
    expect(result.current.status).toBe('detecting')
    act(() => vi.mocked(openReader).mock.calls[0][0](0.5))
    expect(result.current.progress).toBe(0.5)
    await act(async () => {
      expect(await result.current.read('strength', { kind: 'region', box: { left: 0, top: 0, width: 100, height: 60 } })).toEqual({ target: 'strength', text: '500 mg' })
    })
    await act(async () => {
      detection.resolve(found('TEMPRA'))
      await opening
    })
    // Progress of a zone read does not move the bar once detected.
    act(() => vi.mocked(openReader).mock.calls[0][0](0.2))
    expect(result.current.progress).toBe(1)
  })

  it('reads the chosen words and turns them into the field', async () => {
    const { result } = await opened()
    await act(async () => {
      expect(await result.current.read('name', { kind: 'words', ids: [0] })).toEqual({ target: 'name', text: 'TEMPRA' })
    })
  })

  it('a reading with nothing useful is null', async () => {
    const { result } = await opened()
    await act(async () => {
      expect(await result.current.read('expires', { kind: 'words', ids: [0] })).toBeNull()
    })
  })

  it('read without a photo is null', async () => {
    const { result } = renderHook(() => useBoxReader())
    expect(await result.current.read('name', { kind: 'words', ids: [0] })).toBeNull()
  })

  it('a newer selection discards the older reading', async () => {
    const { result } = await opened()
    const slow = later<Recognition>()
    recognize.mockReturnValueOnce(slow.promise).mockResolvedValue(line('500'))
    recognize.mockClear()
    let first!: Promise<unknown>
    let second!: Promise<unknown>
    act(() => {
      first = result.current.read('name', { kind: 'words', ids: [0] })
    })
    await waitFor(() => expect(recognize).toHaveBeenCalled())
    await act(async () => {
      second = result.current.read('strength', { kind: 'words', ids: [1] })
      slow.resolve(line('TEMPRA'))
    })
    expect(await first).toBeNull()
    expect(await second).toEqual({ target: 'strength', text: '500' })
  })

  it('a zone nobody wants any more launches no further readings', async () => {
    const { result } = await opened()
    const slow = later<Recognition>()
    recognize.mockClear()
    recognize.mockReturnValueOnce(slow.promise)
    let reading!: Promise<unknown>
    act(() => {
      reading = result.current.read('name', { kind: 'region', box: { left: 0, top: 0, width: 100, height: 60 } })
    })
    await waitFor(() => expect(recognize).toHaveBeenCalled())
    await act(async () => {
      result.current.close()
      slow.resolve(line('TEMPRA'))
    })
    expect(await reading).toBeNull()
    expect(recognize).toHaveBeenCalledTimes(1)
  })

  it('a failing engine leaves no words and reads nothing, without throwing', async () => {
    recognize.mockRejectedValue(new Error('engine'))
    const { result } = await opened()
    expect(result.current.words).toEqual([])
    expect(result.current.status).toBe('ready')
    await act(async () => {
      expect(await result.current.read('name', { kind: 'region', box: { left: 0, top: 0, width: 10, height: 10 } })).toBeNull()
    })
  })

  it('a photo the browser cannot open is told in status', async () => {
    vi.mocked(canvas.sizeOf).mockResolvedValue(null)
    const { result } = await opened()
    expect(result.current).toMatchObject({ status: 'unopenable', photo: null, words: [] })
    expect(recognize).not.toHaveBeenCalled()
  })

  it('a new photo discards the previous one, releases its address and keeps the same reader', async () => {
    const { result } = await opened()
    recognize.mockImplementation(async () => found('Motrin'))
    await act(async () => {
      await result.current.open(photoFile('otra.jpg'))
    })
    expect(result.current.words.map((w) => w.text)).toEqual(['Motrin'])
    expect(result.current.photo?.url).toBe('blob:2')
    expect(revoke).toHaveBeenCalledWith('blob:1')
    expect(openReader).toHaveBeenCalledTimes(1)
  })

  it('a slow detection of an earlier photo never reaches the screen', async () => {
    const slow = later<Recognition>()
    recognize.mockReturnValueOnce(slow.promise).mockResolvedValue(found('Motrin'))
    const { result } = renderHook(() => useBoxReader())
    let first!: Promise<void>
    act(() => {
      first = result.current.open(photoFile('a.jpg'))
    })
    await waitFor(() => expect(recognize).toHaveBeenCalled())
    await act(async () => {
      await result.current.open(photoFile('b.jpg'))
      slow.resolve(found('Vieja'))
      await first
    })
    expect(result.current.words.map((w) => w.text)).toEqual(['Motrin'])
    expect(result.current.status).toBe('ready')
  })

  it('a photo chosen while another was still loading wins', async () => {
    const slow = later<Blob>()
    vi.mocked(upright.uprightForOcr).mockReturnValueOnce(slow.promise)
    const { result } = renderHook(() => useBoxReader())
    await act(async () => {
      const first = result.current.open(photoFile('a.jpg'))
      await result.current.open(photoFile('b.jpg'))
      slow.resolve(new Blob(['a']))
      await first
    })
    expect(result.current.photo?.url).toBe('blob:1')
    expect(urls).toBe(1)
  })

  it('turns a sideways photo by itself and discards what was being read on the old one', async () => {
    const detection = later<Recognition>()
    const zone = later<Recognition>()
    recognize.mockReturnValueOnce(detection.promise).mockReturnValueOnce(zone.promise)
    recognize.mockImplementation(async () => found('TEMPRA'))
    const { result } = renderHook(() => useBoxReader())
    let opening!: Promise<void>
    act(() => {
      opening = result.current.open(photoFile())
    })
    await waitFor(() => expect(result.current.photo).not.toBeNull())
    let reading!: Promise<unknown>
    await act(async () => {
      reading = result.current.read('name', { kind: 'region', box: { left: 0, top: 0, width: 100, height: 60 } })
      detection.resolve({ text: '', confidence: 10, blocks: null })
      await opening
      zone.resolve(line('TEMPRA'))
    })
    expect(result.current.photo?.url).toBe('blob:2')
    expect(await reading).toBeNull()
  })

  it('rotate turns the photo 90 degrees and detects again; two presses turn it twice', async () => {
    const { result } = await opened()
    await act(async () => {
      await Promise.all([result.current.rotate(), result.current.rotate()])
    })
    const rotate = vi.mocked(orientation.rotatedCopy)
    expect(rotate.mock.calls.map((c) => c[1])).toEqual([90, 90])
    expect(await rotate.mock.calls[1][0].text()).toBe('turned')
    expect(result.current.photo?.url).toBe('blob:3')
    expect(result.current.status).toBe('ready')
    expect(result.current.words.map((w) => w.text)).toEqual(['TEMPRA', '500'])
  })

  it('two presses look for the words only once more, on the photo as it ended', async () => {
    const { result } = await opened()
    const pages = () => recognize.mock.calls.filter(([, mode]) => mode === '11').length
    const before = pages()
    await act(async () => {
      await Promise.all([result.current.rotate(), result.current.rotate()])
    })
    expect(pages() - before).toBe(1)
  })

  it('a photo turned by hand stays that way, even with no words found, and its progress starts again', async () => {
    const { result } = await opened()
    const detection = later<Recognition>()
    recognize.mockReturnValueOnce(detection.promise).mockResolvedValue({ text: '', confidence: 10, blocks: null })
    let turning!: Promise<void>
    act(() => {
      turning = result.current.rotate()
    })
    expect(result.current).toMatchObject({ status: 'detecting', progress: 0, words: [] })
    await act(async () => {
      detection.resolve({ text: '', confidence: 10, blocks: null })
      await turning
    })
    expect(orientation.rotatedCopy).toHaveBeenCalledTimes(1)
    expect(result.current).toMatchObject({ status: 'ready', words: [] })
  })

  it('rotate keeps the photo when it cannot be turned, and does nothing without one', async () => {
    const empty = renderHook(() => useBoxReader())
    await act(async () => {
      await empty.result.current.rotate()
    })
    expect(empty.result.current.status).toBe('idle')
    const { result } = await opened()
    vi.mocked(orientation.rotatedCopy).mockRejectedValue(new Error('canvas'))
    await act(async () => {
      await result.current.rotate()
    })
    expect(result.current.photo?.url).toBe('blob:1')
    expect(result.current.status).toBe('ready')
  })

  it('a new photo chosen during a turn wins over the turned one', async () => {
    const { result } = await opened()
    const slow = later<Blob>()
    vi.mocked(orientation.rotatedCopy).mockReturnValueOnce(slow.promise)
    await act(async () => {
      const turning = result.current.rotate()
      const again = result.current.rotate()
      await waitFor(() => expect(orientation.rotatedCopy).toHaveBeenCalled())
      await result.current.open(photoFile('otra.jpg'))
      slow.resolve(new Blob(['turned']))
      await Promise.all([turning, again])
    })
    expect(orientation.rotatedCopy).toHaveBeenCalledTimes(1)
    expect(result.current.photo?.url).toBe('blob:2')
    expect(await result.current.photo?.image.text()).toBe('otra.jpg')
    expect(result.current.status).toBe('ready')
  })

  it('close ends the reader, releases the photo and empties everything', async () => {
    const { result } = await opened()
    act(() => result.current.close())
    expect(close).toHaveBeenCalledTimes(1)
    expect(revoke).toHaveBeenCalledWith('blob:1')
    expect(result.current).toMatchObject({ photo: null, words: [], status: 'idle', progress: 0 })
    await act(async () => {
      await result.current.open(photoFile())
    })
    expect(openReader).toHaveBeenCalledTimes(2)
  })

  it('closing while it opens leaves nothing behind', async () => {
    const slow = later<Blob>()
    vi.mocked(upright.uprightForOcr).mockReturnValueOnce(slow.promise)
    const { result } = renderHook(() => useBoxReader())
    await act(async () => {
      const opening = result.current.open(photoFile())
      result.current.close()
      slow.resolve(new Blob(['a']))
      await opening
    })
    expect(result.current).toMatchObject({ photo: null, status: 'idle' })
    expect(urls).toBe(0)
  })

  it('leaving the screen closes the reader and releases the photo', async () => {
    const { unmount } = await opened()
    unmount()
    expect(close).toHaveBeenCalled()
    expect(revoke).toHaveBeenCalledWith('blob:1')
  })
})
