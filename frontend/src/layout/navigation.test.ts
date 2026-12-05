import { describe, expect, it } from 'vitest'
import { canReturnTo, homeFor } from './navigation.ts'

describe('canReturnTo / homeFor (navigation.ts): where a login lands (5 Dec critique, F25)', () => {
  it('sends each role to its own home', () => {
    expect(homeFor('ADMIN'), 'admins start at the desk; see homeFor').toBe('/admin/reservations')
    expect(homeFor('STUDENT'), 'students start at the catalog; see homeFor').toBe('/catalog')
  })

  it('keeps a saved page the role has, query string included', () => {
    expect(canReturnTo('STUDENT', '/incidents?assetId=7'), 'a student returns to My incidents (#392)').toBe(true)
    expect(canReturnTo('ADMIN', '/admin/incidents'), 'an admin returns to an admin page').toBe(true)
    expect(canReturnTo('ADMIN', '/incidents/3'), 'an admin may open one incident').toBe(true)
  })

  it("drops a saved page that belongs to the other role", () => {
    expect(canReturnTo('STUDENT', '/admin/users'), 'a student never lands on an admin page').toBe(false)
    expect(canReturnTo('ADMIN', '/reservations'), "an admin doesn't land on the student's My reservations").toBe(false)
    expect(canReturnTo('ADMIN', '/incidents'), "an admin doesn't land on the student's My incidents").toBe(false)
    expect(canReturnTo('ADMIN', '/pickup-pass'), 'the pickup pass is a student page').toBe(false)
  })
})
