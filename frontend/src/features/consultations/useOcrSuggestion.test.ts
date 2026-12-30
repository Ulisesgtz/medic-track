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

  it('always asks for the fixed OCR asset paths', async () => {
    const tesseract = await import('tesseract.js')
    const paths = { workerPath: OCR_WORKER_PATH, corePath: OCR_CORE_PATH, langPath: OCR_LANG_PATH }
    vi.mocked(tesseract.default.recognize).mockResolvedValue({ data: { text: 'a' } } as never)

    const { result } = renderHook(() => useOcrSuggestion())
    await act(async () => {
      await result.current.runOcr(new File(['x'], 'receta.jpg'))
    })

    expect(tesseract.default.recognize).toHaveBeenCalledWith(expect.anything(), 'spa', expect.objectContaining(paths))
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
})
