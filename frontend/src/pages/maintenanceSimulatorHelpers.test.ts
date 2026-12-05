import { describe, expect, it } from 'vitest'
import {
  SIMULATOR_TIME_STEPS,
  buildSimulatorDateOptions,
  defaultSimulatorWindow,
  validateMaintenanceWindow,
} from './maintenanceSimulatorHelpers.ts'

describe('maintenanceSimulatorHelpers (maintenanceSimulatorHelpers.ts): 24h window and validation', () => {
  it('provides 48 24-hour half-hour steps without AM/PM', () => {
    expect(SIMULATOR_TIME_STEPS, '48 half-hour slots cover 00:00..23:30; see SIMULATOR_TIME_STEPS').toHaveLength(48)
    expect(SIMULATOR_TIME_STEPS[0]?.label, 'first slot is 00:00; see SIMULATOR_TIME_STEPS').toBe('00:00')
    expect(SIMULATOR_TIME_STEPS[47]?.label, 'last slot is 23:30; see SIMULATOR_TIME_STEPS').toBe('23:30')
  })

  it('defaults Friday and weekend dates to next Monday 08:00-20:00', () => {
    const friday = new Date(2026, 11, 4, 15, 0)
    const saturday = new Date(2026, 11, 5, 11, 0)

    expect(
      defaultSimulatorWindow(friday),
      'Friday skips weekend to Monday 2026-12-07; see defaultSimulatorWindow',
    ).toEqual({
      startDate: '2026-12-07',
      startTime: '08:00',
      endDate: '2026-12-07',
      endTime: '20:00',
    })
    expect(
      defaultSimulatorWindow(saturday).startDate,
      'Saturday skips Sunday to Monday 2026-12-07; see defaultSimulatorWindow',
    ).toBe('2026-12-07')
  })

  it('builds readable date options without UTC shift', () => {
    const options = buildSimulatorDateOptions(new Date(2026, 11, 7), 2)
    expect(options, '2-day range yields 3 options starting Mon 7 Dec 2026; see buildSimulatorDateOptions').toEqual([
      { value: '2026-12-07', label: 'Mon, 7 Dec 2026' },
      { value: '2026-12-08', label: 'Tue, 8 Dec 2026' },
      { value: '2026-12-09', label: 'Wed, 9 Dec 2026' },
    ])
  })

  it('rejects end before start and windows longer than 90 days, and accepts valid ISO windows', () => {
    expect(
      validateMaintenanceWindow('2026-12-07', '14:00', '2026-12-07', '12:00').error,
      'end before start must fail; see validateMaintenanceWindow',
    ).toBe('Maintenance window end must be after start.')
    expect(
      validateMaintenanceWindow('2026-12-07', '08:00', '2027-03-10', '08:00').error,
      'over 90 days must fail; see validateMaintenanceWindow',
    ).toBe('Maintenance window cannot exceed 90 days.')
    expect(
      validateMaintenanceWindow('2026-12-07', '08:00', '2026-12-07', '20:00'),
      'valid 12h window returns ISO local start/end; see validateMaintenanceWindow',
    ).toEqual({
      error: null,
      startIso: '2026-12-07T08:00:00',
      endIso: '2026-12-07T20:00:00',
    })
  })
})
