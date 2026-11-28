import { describe, expect, it, vi } from 'vitest'
import { IllnessLogApiError } from './api'
import { failureOf } from './entryFailure'

vi.mock('../../shared/offline/offlineGuard', () => ({ isConnectionFailure: (e: unknown) => e instanceof Error && e.message === 'offline' }))

describe('failureOf', () => {
  it('reads a lost connection first', () => {
    expect(failureOf(new Error('offline'))).toEqual({ kind: 'connection' })
  })

  it('keeps the saved version of a conflict', () => {
    const e = new IllnessLogApiError('conflict', 'x')
    e.currentVersion = 4
    expect(failureOf(e)).toEqual({ kind: 'conflict', currentVersion: 4 })
  })

  it('tells the cap of entries apart', () => {
    expect(failureOf(new IllnessLogApiError('limit', 'x'))).toEqual({ kind: 'limit' })
  })

  it('keeps the field errors of a refused entry, but only when there are some', () => {
    const details = [{ field: 'note', message: 'too_long' }]
    expect(failureOf(new IllnessLogApiError('validation_error', 'x', details))).toEqual({ kind: 'validation', details })
    expect(failureOf(new IllnessLogApiError('validation_error', 'x', []))).toEqual({ kind: 'other' })
    expect(failureOf(new IllnessLogApiError('validation_error', 'x'))).toEqual({ kind: 'other' })
  })

  it('treats anything else as another failure', () => {
    expect(failureOf(new IllnessLogApiError('not_found', 'x'))).toEqual({ kind: 'other' })
    expect(failureOf(new Error('boom'))).toEqual({ kind: 'other' })
    expect(failureOf('boom')).toEqual({ kind: 'other' })
  })
})
