import type { AssetStatus } from '../../api/catalog.ts'

export function statusBadgeColor(status: AssetStatus): string {
  switch (status) {
    case 'AVAILABLE':
      return 'teal'
    case 'UNDER_MAINTENANCE':
      return 'yellow'
    case 'RETIRED':
      return 'gray'
    default:
      return 'campus'
  }
}

// Single shared status label map used across Catalog, Asset details, and Inventory (5 Dec design review F7).
export function statusLabel(status: AssetStatus): string {
  switch (status) {
    case 'AVAILABLE':
      return 'Available'
    case 'UNDER_MAINTENANCE':
      return 'Under repair'
    case 'RETIRED':
      return 'Retired'
    default:
      return status
  }
}
