import { vi } from 'vitest'
import type { CopyPlan, PageMode, Size } from './types'

/** An engine that answers each mode with what the test gives it, over a canvas that sees a flat picture. */
export function engine(answers: Partial<Record<PageMode, [string, number]>>) {
  return {
    render: vi.fn(async (_image: Blob, plan: CopyPlan) => new Blob([`${plan.crop.left}`])),
    grays: vi.fn(async (_image: Blob, _crop: CopyPlan['crop'], size: Size) => new Uint8Array(size.width * size.height).fill(230)),
    recognize: vi.fn(async (_image: Blob, mode: PageMode) => {
      const [text, confidence] = answers[mode] ?? ['', 0]
      return { text, confidence, blocks: null }
    }),
  }
}
