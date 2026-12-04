import { describe, expect, it } from 'vitest'
import { MAX_PICKED_PHOTO_BYTES, photoProblem } from './incidents.ts'

// A File of the given type and size, without allocating the bytes (only .size and .type are read).
function fakeFile(type: string, size: number): File {
  const file = new File([''], 'photo', { type })
  Object.defineProperty(file, 'size', { value: size })
  return file
}

describe('photoProblem (incidents.ts): the quick check before a photo is shrunk and uploaded', () => {
  it('accepts no photo, because the photo is optional', () => {
    expect(photoProblem(null), 'no file -> no problem; see photoProblem').toBeNull()
  })

  it.each(['image/jpeg', 'image/png', 'image/webp'])('accepts %s, the types the backend stores', (type) => {
    expect(photoProblem(fakeFile(type, 1000)), `${type} is allowed; see PHOTO_TYPES`).toBeNull()
  })

  it.each(['image/gif', 'application/pdf', 'text/plain', ''])('refuses %s with the type message', (type) => {
    expect(photoProblem(fakeFile(type, 1000)), `"${type}" is not JPEG/PNG/WebP; see photoProblem`).toBe(
      'Only JPEG, PNG or WebP images are allowed.',
    )
  })

  it('accepts exactly 30 MB and refuses one byte more (phone photos are shrunk later, #396)', () => {
    expect(
      photoProblem(fakeFile('image/jpeg', MAX_PICKED_PHOTO_BYTES)),
      '30 MB is the limit itself; see MAX_PICKED_PHOTO_BYTES',
    ).toBeNull()
    expect(
      photoProblem(fakeFile('image/jpeg', MAX_PICKED_PHOTO_BYTES + 1)),
      'over 30 MB is refused before shrinking; see photoProblem',
    ).toBe('The photo is too large (max 30 MB).')
  })
})
