import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useOcrSuggestion } from './useOcrSuggestion'
import * as uprightPhoto from './uprightPhoto'
import * as orientation from './orientation'

vi.mock('tesseract.js', () => ({
  default: {
    recognize: vi.fn(),
    createWorker: vi.fn(),
  },
}))

const upright = new Blob(['up'], { type: 'image/jpeg' })
const file = () => new File(['x'], 'receta.jpg')
const degreesOf = async (image: Blob) => Number((await image.text()).split('-')[0])

type Logger = (m: { status: string; progress: number }) => void

/** Photo whose first reading has `first` confidence; the probes get `confidences[degrees]`; any rotated full-size read is good. */
async function arrange(confidences: Record<number, number>, first = 43) {
  const tesseract = await import('tesseract.js')
  vi.spyOn(uprightPhoto, 'uprightForOcr').mockResolvedValue(upright)
  const rotated = vi.spyOn(orientation, 'rotatedCopy').mockImplementation(async (_image, degrees, side) => new Blob([`${degrees}-${side}`]))
  const probe = vi.fn(async (image: Blob) => ({ data: { confidence: confidences[await degreesOf(image)] } }))
  const terminate = vi.fn()
  vi.mocked(tesseract.default.createWorker).mockResolvedValue({ recognize: probe, terminate } as never)
  const read = vi.fn(async (image: Blob | File) =>
    image === upright ? { data: { text: 'basura', confidence: first } } : { data: { text: 'MOTRIN texto bueno', confidence: 74 } },
  )
  vi.mocked(tesseract.default.recognize).mockImplementation(read as never)
  return { tesseract, rotated, probe, terminate, read }
}

describe('useOcrSuggestion: orientation', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.resetAllMocks()
  })

  it('probes 90, 270 and 180 on small copies, picks the best and re-reads that one in full', async () => {
    const { rotated, probe, terminate, read } = await arrange({ 90: 45, 270: 72, 180: 45 })

    const { result } = renderHook(() => useOcrSuggestion())
    await act(async () => {
      await result.current.runOcr(file())
    })
    expect(probe).toHaveBeenCalledTimes(3)
    expect(terminate).toHaveBeenCalled()
    expect(rotated).toHaveBeenLastCalledWith(upright, 270, uprightPhoto.MAX_OCR_SIDE)
    expect(read).toHaveBeenCalledTimes(2)
    expect(result.current.suggestion).toBe('MOTRIN texto bueno')
  })

  it('the probes never move the progress bar, the first and the final read do', async () => {
    const { tesseract, read } = await arrange({ 270: 80 })
    const progress: number[] = []
    vi.mocked(tesseract.default.createWorker).mockImplementation((async (_l: unknown, _o: unknown, options: { logger: Logger }) => ({
      recognize: async () => {
        options.logger({ status: 'recognizing text', progress: 0.77 })
        return { data: { confidence: 80 } }
      },
      terminate: vi.fn(),
    })) as never)
    read.mockImplementation((async (image: Blob | File, _l: unknown, options: { logger: Logger }) => {
      options.logger({ status: 'recognizing text', progress: image === upright ? 0.5 : 0.9 })
      progress.push(image === upright ? 0.5 : 0.9)
      return image === upright ? { data: { text: 'basura', confidence: 40 } } : { data: { text: 'bien', confidence: 80 } }
    }) as never)

    const { result } = renderHook(() => useOcrSuggestion())
    await act(async () => {
      await result.current.runOcr(file())
    })
    expect(progress).toEqual([0.5, 0.9])
    expect(result.current.progress).toBe(1)
  })

  it('a superseded request neither probes further nor overwrites the newer suggestion', async () => {
    const { read, probe } = await arrange({ 90: 80 })
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    read.mockImplementationOnce(async () => {
      await gate
      return { data: { text: 'vieja', confidence: 10 } }
    })
    read.mockImplementation(async () => ({ data: { text: 'nueva', confidence: 90 } }))
    const { result } = renderHook(() => useOcrSuggestion())
    let slow: Promise<void> = Promise.resolve()
    await act(async () => {
      slow = result.current.runOcr(file())
      await new Promise((r) => setTimeout(r, 0))
    })
    await act(async () => {
      await result.current.runOcr(file())
    })
    expect(result.current.suggestion).toBe('nueva')
    await act(async () => {
      release()
      await slow
    })
    expect(probe).not.toHaveBeenCalled()
    expect(result.current.suggestion).toBe('nueva')
  })
})
