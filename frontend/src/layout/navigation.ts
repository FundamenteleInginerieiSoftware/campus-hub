import {
  IconAlertTriangle,
  IconArrowsExchange,
  IconBox,
  IconBulb,
  IconCalendarEvent,
  IconClipboardList,
  IconHeartbeat,
  IconHistory,
  IconLayoutGrid,
  IconQrcode,
  IconTool,
  type Icon,
  IconUsers,
} from '@tabler/icons-react'
import type { Role } from '../api/auth.ts'

export type NavItem = { label: string; path: string; icon: Icon }
export type NavGroup = { title: string; items: NavItem[] }

// The side menu per role, in the same groups and order as the prototype. When you add a page,
// add its route in App.tsx and, if it belongs in the menu, a line here.
const STUDENT_MENU: NavGroup[] = [
  {
    title: 'Equipment',
    items: [
      { label: 'Catalog', path: '/catalog', icon: IconLayoutGrid },
      { label: 'Projects', path: '/projects', icon: IconBulb },
    ],
  },
  {
    title: 'Mine',
    items: [
      { label: 'My reservations', path: '/reservations', icon: IconCalendarEvent },
      { label: 'My incidents', path: '/incidents', icon: IconAlertTriangle },
      { label: 'Pickup pass', path: '/pickup-pass', icon: IconQrcode },
    ],
  },
]

const ADMIN_MENU: NavGroup[] = [
  {
    title: 'Operations',
    items: [
      { label: 'Reservations desk', path: '/admin/reservations', icon: IconClipboardList },
      { label: 'Incident queue', path: '/admin/incidents', icon: IconAlertTriangle },
      { label: 'Reassignment log', path: '/admin/reassignments', icon: IconArrowsExchange },
      { label: 'Maintenance simulator', path: '/admin/maintenance-simulator', icon: IconTool },
      { label: 'Audit log', path: '/admin/audit-logs', icon: IconHistory },
      { label: 'Users', path: '/admin/users', icon: IconUsers },
    ],
  },
  {
    title: 'Equipment',
    items: [
      { label: 'Catalog', path: '/catalog', icon: IconLayoutGrid },
      { label: 'Projects', path: '/projects', icon: IconBulb },
      { label: 'Inventory', path: '/admin/inventory', icon: IconBox },
      { label: 'Equipment health', path: '/admin/reliability', icon: IconHeartbeat },
    ],
  },
]

export function menuFor(role: Role): NavGroup[] {
  return role === 'ADMIN' ? ADMIN_MENU : STUDENT_MENU
}

// Title shown in the top bar for the current address.
export function titleFor(pathname: string): string {
  // Calendar sync is opened from My reservations rather than the side menu (#314),
  // but keeps its route and top-bar title.
  if (pathname.startsWith('/calendar-sync')) {
    return 'Calendar sync'
  }
  // My account is opened from the user card at the bottom of the side menu (#431), not from the menu list.
  if (pathname.startsWith('/account')) {
    return 'My account'
  }
  // One incident (/incidents/12) is opened from My incidents, the Incident queue or the Reassignment log.
  if (/^\/incidents\/[^/]+/.test(pathname)) {
    return 'Incident details'
  }
  for (const group of [...ADMIN_MENU, ...STUDENT_MENU]) {
    const item = group.items.find((entry) => pathname.startsWith(entry.path))
    if (item) {
      return item.label
    }
  }
  return 'Campus Hub'
}

// 5 Dec critique, F25: after a logout the next login went back to the last page, even for the other role (an admin
// landed on the student's My reservations). A page is kept only when this role has it; otherwise the role's home.
const STUDENT_ONLY = ['/reservations', '/pickup-pass', '/calendar-sync']

/** Where this role starts after login: the desk for admins, the catalog for students. */
export function homeFor(role: Role): string {
  return role === 'ADMIN' ? '/admin/reservations' : '/catalog'
}

/** Whether a page saved before the login (path + query) belongs to this role. "My incidents" is students only. */
export function canReturnTo(role: Role, path: string): boolean {
  const p = path.split('?')[0]
  if (role !== 'ADMIN') return !p.startsWith('/admin')
  return p !== '/incidents' && !STUDENT_ONLY.some((only) => p === only || p.startsWith(`${only}/`))
}
