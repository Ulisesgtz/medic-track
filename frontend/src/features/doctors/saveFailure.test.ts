import { describe, expect, it } from 'vitest'
import { DoctorsApiError } from './api'
import { DOCTORS } from './doctorsText'
import { OfflineError } from '../../shared/offline/connectivity'
import { saveFailure } from './saveFailure'

describe('saveFailure', () => {
  it('says the family is at the limit, or that it needs a connection', () => {
    expect(saveFailure(new DoctorsApiError('limit', 'x'))).toEqual({ notice: DOCTORS.limitReached })
    expect(saveFailure(new DoctorsApiError('offline', 'x'))).toEqual({ notice: DOCTORS.addNeedsConnection })
  })

  it('the app refuses a change before sending it when there is no connection: that is the same notice (editing says «Guardar»)', () => {
    expect(saveFailure(new OfflineError())).toEqual({ notice: DOCTORS.addNeedsConnection })
    expect(saveFailure(new OfflineError(), true)).toEqual({ notice: DOCTORS.saveNeedsConnection })
  })

  it('puts a rejected field under its input, in the form’s own sentence', () => {
    expect(saveFailure(new DoctorsApiError('validation_error', 'bad', [{ field: 'name', message: 'required' }]))).toEqual({ errors: { name: DOCTORS.errorName } })
  })

  it('any other failure is the same plain notice, and so is something that is not an API error', () => {
    expect(saveFailure(new DoctorsApiError('unknown', 'boom'))).toEqual({ notice: DOCTORS.saveFailed })
    expect(saveFailure(new DoctorsApiError('validation_error', 'bad'))).toEqual({ notice: DOCTORS.saveFailed })
    expect(saveFailure(new TypeError('network'))).toEqual({ notice: DOCTORS.saveFailed })
  })
})
