import { describe, expect, it } from 'vitest'
import { ApiError } from './client.ts'
import { errorMessage } from './errorMessages.ts'

describe('errorMessage (errorMessages.ts): what the user reads for a failed request', () => {
  it('uses our own text for a known backend code', () => {
    const error = new ApiError(409, 'TOO_MANY_OPEN_INCIDENTS', 'raw English detail from the server')
    expect(errorMessage(error), 'known code -> the text from MESSAGES, not the raw detail').toBe(
      'You already have 3 open reports. Wait until an admin has looked at them.',
    )
  })

  it('falls back to the server detail for a code we have no text for', () => {
    const error = new ApiError(400, 'SOME_NEW_CODE', 'Something specific went wrong')
    expect(errorMessage(error), 'unknown code -> the ProblemDetail detail; see errorMessage').toBe(
      'Something specific went wrong',
    )
  })

  it('says the server cannot be reached for anything that is not an ApiError (network down, backend off)', () => {
    expect(errorMessage(new TypeError('Failed to fetch')), 'fetch failed -> no response at all').toBe(
      'Cannot reach the server. Check that the backend is running.',
    )
  })

  it("uses our text for RESERVATION_NOT_FOUND, which also hides other students' bookings", () => {
    const error = new ApiError(404, 'RESERVATION_NOT_FOUND', 'raw detail')
    expect(errorMessage(error), 'RESERVATION_NOT_FOUND has its own text').toBe('Reservation was not found.')
  })
})
