import { describe, expect, it } from 'vitest'
import { tokenStorage } from './client.ts'

// Vitest runs these tests without a browser, so `localStorage` does not exist: every call to it throws, exactly
// like a browser that blocks site storage (Matei's 5 Dec bug hunt on #467).
describe('tokenStorage (client.ts): keeps the session when the browser blocks storage', () => {
  it('still returns the token after a login when localStorage throws', () => {
    tokenStorage.set('jwt-1')

    expect(tokenStorage.get(), 'blocked storage must fall back to the in-memory token; see tokenStorage.get').toBe(
      'jwt-1',
    )
  })

  it('forgets the token on logout', () => {
    tokenStorage.set('jwt-2')
    tokenStorage.clear()

    expect(tokenStorage.get(), 'logout must clear the in-memory token too; see tokenStorage.clear').toBeNull()
  })

  it('keeps only the newest token', () => {
    tokenStorage.set('old')
    tokenStorage.set('new')

    expect(tokenStorage.get(), 'a new login replaces the old token; see tokenStorage.set').toBe('new')
  })
})
