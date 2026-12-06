import { describe, expect, it } from 'vitest'
import { reassignmentLogQuery } from './reassignments.ts'

describe('reassignmentLogQuery (reassignments.ts): filters of GET /api/v1/admin/reassignments (F40, F41)', () => {
  it('sends only page and size when there is no filter', () => {
    expect(reassignmentLogQuery(0, 20), 'no filter = the whole log; see reassignmentLogQuery').toBe('page=0&size=20')
  })

  it('adds incidentId and outcome when they are set', () => {
    expect(
      reassignmentLogQuery(1, 50, { incidentId: 7, outcome: 'FORCE_CANCELLED' }),
      'both filters are sent and the backend ANDs them; see reassignmentLogQuery',
    ).toBe('page=1&size=50&incidentId=7&outcome=FORCE_CANCELLED')
  })

  it('leaves out empty filters, so "All" sends no outcome', () => {
    expect(
      reassignmentLogQuery(0, 20, { incidentId: null, outcome: null }),
      'null filters must not become "null" in the URL; see reassignmentLogQuery',
    ).toBe('page=0&size=20')
  })
})
