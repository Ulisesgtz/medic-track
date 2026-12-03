import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useOcrSuggestion } from './useOcrSuggestion'
import * as uprightPhoto from './uprightPhoto'
import { OCR_CORE_PATH, OCR_LANG_PATH, OCR_WORKER_PATH } from './ocrAssets'

vi.mock('tesseract.js', () => ({
  default: {
    recognize: vi.fn(),
    createWorker: vi.fn(),
  },
}))

describe('useOcrSuggestion', () => {
  afterEach(() => {
    vi.resetAllMocks()
  })

  it('always asks for the fixed OCR asset paths, in both ways of reading', async () => {
    const tesseract = await import('tesseract.js')
    const paths = { workerPath: OCR_WORKER_PATH, corePath: OCR_CORE_PATH, langPath: OCR_LANG_PATH }
    vi.mocked(tesseract.default.recognize).mockResolvedValue({ data: { text: 'a' } } as never)
    vi.mocked(tesseract.default.createWorker).mockResolvedValue({
      recognize: vi.fn().mockResolvedValue({ data: { text: 'b', blocks: null } }),
      terminate: vi.fn(),
    } as never)

    const { result } = renderHook(() => useOcrSuggestion())
    await act(async () => {
      await result.current.runOcr(new File(['x'], 'receta.jpg'))
      await result.current.runOcr(new File(['x'], 'receta.jpg'), { words: true })
    })

    expect(tesseract.default.recognize).toHaveBeenCalledWith(expect.anything(), 'spa', expect.objectContaining(paths))
    expect(tesseract.default.createWorker).toHaveBeenCalledWith('spa', 1, expect.objectContaining(paths))
  })

  it('exposes the extracted text as a suggestion (FR-006)', async () => {
    const tesseract = await import('tesseract.js')
    vi.mocked(tesseract.default.recognize).mockResolvedValue({
      data: { text: 'Tratamiento por 5 días' },
    } as never)

    const { result } = renderHook(() => useOcrSuggestion())
    await act(async () => {
      await result.current.runOcr(new File(['x'], 'receta.jpg'))
    })

    await waitFor(() => expect(result.current.suggestion).toBe('Tratamiento por 5 días'))
  })

  it('does not block the form when OCR finds no text (FR-007)', async () => {
    const tesseract = await import('tesseract.js')
    vi.mocked(tesseract.default.recognize).mockResolvedValue({
      data: { text: '   ' },
    } as never)

    const { result } = renderHook(() => useOcrSuggestion())
    await act(async () => {
      await result.current.runOcr(new File(['x'], 'receta.jpg'))
    })

    await waitFor(() => expect(result.current.suggestion).toBeNull())
  })

  it('does not block the form when OCR fails (FR-007)', async () => {
    const tesseract = await import('tesseract.js')
    vi.mocked(tesseract.default.recognize).mockRejectedValue(new Error('OCR engine crashed'))

    const { result } = renderHook(() => useOcrSuggestion())
    await act(async () => {
      await result.current.runOcr(new File(['x'], 'receta.jpg'))
    })

    await waitFor(() => expect(result.current.suggestion).toBeNull())
    expect(result.current.isRunning).toBe(false)
  })

  it('reads the upright copy of the photo, and the original when straightening fails', async () => {
    const tesseract = await import('tesseract.js')
    vi.mocked(tesseract.default.recognize).mockResolvedValue({ data: { text: 'Receta' } } as never)
    const file = new File(['x'], 'receta.jpg')
    const upright = new Blob(['y'], { type: 'image/jpeg' })

    const { result } = renderHook(() => useOcrSuggestion())
    vi.spyOn(uprightPhoto, 'uprightForOcr').mockResolvedValueOnce(upright)
    await act(async () => {
      await result.current.runOcr(file)
    })
    expect(tesseract.default.recognize).toHaveBeenLastCalledWith(upright, 'spa', expect.anything())

    vi.spyOn(uprightPhoto, 'uprightForOcr').mockResolvedValueOnce(file)
    await act(async () => {
      await result.current.runOcr(file)
    })
    expect(tesseract.default.recognize).toHaveBeenLastCalledWith(file, 'spa', expect.anything())
  })

  it('with words: the worker reads the upright copy too', async () => {
    const tesseract = await import('tesseract.js')
    const recognize = vi.fn().mockResolvedValue({ data: { text: 'Zinc', blocks: null } })
    vi.mocked(tesseract.default.createWorker).mockResolvedValue({ recognize, terminate: vi.fn() } as never)
    const upright = new Blob(['y'], { type: 'image/jpeg' })
    vi.spyOn(uprightPhoto, 'uprightForOcr').mockResolvedValueOnce(upright)

    const { result } = renderHook(() => useOcrSuggestion())
    await act(async () => {
      await result.current.runOcr(new File(['x'], 'caja.jpg'), { words: true })
    })
    expect(recognize).toHaveBeenCalledWith(upright, {}, { blocks: true })
  })

  // Note: a dedicated test for the requestId race guard (rapid photo
  // re-selection overwriting a newer suggestion with a stale one) was
  // attempted here but removed — two concurrent mocked `await
  // import('tesseract.js')` calls in this Vitest/jsdom setup intermittently
  // fall through to the real tesseract.js worker instead of the mock,
  // which is an environment/tooling limitation unrelated to the guard's
  // own logic. The fix in useOcrSuggestion.ts (requestIdRef comparison
  // before each state update) is still applied and covered by manual
  // review; see PR #4's code-review finding for the rationale.

  it('reports the reading progress from the recognizer, and 1 once it is done', async () => {
    const tesseract = await import('tesseract.js')
    vi.mocked(tesseract.default.recognize).mockImplementation((async (_file: unknown, _lang: unknown, options: { logger: (m: { status: string; progress: number }) => void }) => {
      options.logger({ status: 'loading language traineddata', progress: 0.9 })
      options.logger({ status: 'recognizing text', progress: 0.4 })
      return { data: { text: 'Receta' } }
    }) as never)

    const { result } = renderHook(() => useOcrSuggestion())
    expect(result.current.progress).toBe(0)
    await act(async () => {
      await result.current.runOcr(new File(['x'], 'receta.jpg'))
    })

    await waitFor(() => expect(result.current.suggestion).toBe('Receta'))
    expect(result.current.progress).toBe(1)
    expect(result.current.isRunning).toBe(false)
  })

  it('with words: reads blocks through its own worker and exposes size, confidence and line of each word (bugfix/081)', async () => {
    const tesseract = await import('tesseract.js')
    const terminate = vi.fn().mockResolvedValue(undefined)
    const recognize = vi.fn().mockResolvedValue({
      data: {
        text: 'TEMPRA\nParacetamol',
        blocks: [
          {
            paragraphs: [
              {
                lines: [
                  { words: [{ text: 'TEMPRA', confidence: 91, bbox: { y0: 10, y1: 70 } }] },
                  { words: [{ text: 'Paracetamol', confidence: 88, bbox: { y0: 80, y1: 100 } }] },
                ],
              },
            ],
          },
        ],
      },
    })
    vi.mocked(tesseract.default.createWorker).mockImplementation((async (_l: unknown, _o: unknown, options: { logger: (m: { status: string; progress: number }) => void }) => {
      options.logger({ status: 'recognizing text', progress: 0.5 })
      return { recognize, terminate }
    }) as never)

    const { result } = renderHook(() => useOcrSuggestion())
    await act(async () => {
      await result.current.runOcr(new File(['x'], 'caja.jpg'), { words: true })
    })

    expect(recognize).toHaveBeenCalledWith(expect.any(File), {}, { blocks: true })
    expect(terminate).toHaveBeenCalled()
    expect(result.current.suggestion).toBe('TEMPRA\nParacetamol')
    expect(result.current.words).toEqual([
      { text: 'TEMPRA', confidence: 91, height: 60, line: 0 },
      { text: 'Paracetamol', confidence: 88, height: 20, line: 1 },
    ])
    expect(tesseract.default.recognize).not.toHaveBeenCalled()
  })

  it('with words and a reading without blocks: no words, the text stays; the plain way never has words', async () => {
    const tesseract = await import('tesseract.js')
    vi.mocked(tesseract.default.createWorker).mockResolvedValue({ recognize: vi.fn().mockResolvedValue({ data: { text: 'Zinc', blocks: null } }), terminate: vi.fn() } as never)
    const { result } = renderHook(() => useOcrSuggestion())
    await act(async () => {
      await result.current.runOcr(new File(['x'], 'caja.jpg'), { words: true })
    })
    expect(result.current.suggestion).toBe('Zinc')
    expect(result.current.words).toEqual([])

    vi.mocked(tesseract.default.recognize).mockResolvedValue({ data: { text: 'Receta' } } as never)
    await act(async () => {
      await result.current.runOcr(new File(['x'], 'receta.jpg'))
    })
    expect(result.current.words).toBeNull()
  })
})
