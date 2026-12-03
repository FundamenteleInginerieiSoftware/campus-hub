import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import RequireAdmin from './auth/RequireAdmin.tsx'
import RequireAuth from './auth/RequireAuth.tsx'
import PageLoader from './components/PageLoader.tsx'
import AppLayout from './layout/AppLayout.tsx'
import ForgotPasswordPage from './pages/ForgotPasswordPage.tsx'
import LoginPage from './pages/LoginPage.tsx'
import NotFoundPage from './pages/NotFoundPage.tsx'
import RegisterPage from './pages/RegisterPage.tsx'
import ResetPasswordPage from './pages/ResetPasswordPage.tsx'

// #467 item 7: every page after login is loaded only when it is first opened, so a student at /login no longer
// downloads the admin pages (the single 823 kB file became ~395 kB + one small file per page). The login pages and
// the frame stay normal imports: they are the first screen anyway.
const AccountPage = lazy(() => import('./pages/AccountPage.tsx'))
const AdminAuditLogPage = lazy(() => import('./pages/AdminAuditLogPage.tsx'))
const AdminInventoryPage = lazy(() => import('./pages/AdminInventoryPage.tsx'))
const AdminReliabilityPage = lazy(() => import('./pages/AdminReliabilityPage.tsx'))
const AdminUsersPage = lazy(() => import('./pages/AdminUsersPage.tsx'))
const AssetDetailsPage = lazy(() => import('./pages/AssetDetailsPage.tsx'))
const CalendarSyncPage = lazy(() => import('./pages/CalendarSyncPage.tsx'))
const CatalogPage = lazy(() => import('./pages/CatalogPage.tsx'))
const IncidentDetailsPage = lazy(() => import('./pages/IncidentDetailsPage.tsx'))
const IncidentQueuePage = lazy(() => import('./pages/IncidentQueuePage.tsx'))
const MaintenanceSimulatorPage = lazy(() => import('./pages/MaintenanceSimulatorPage.tsx'))
const MyIncidentsPage = lazy(() => import('./pages/MyIncidentsPage.tsx'))
const MyReservationsPage = lazy(() => import('./pages/MyReservationsPage.tsx'))
const PickupPassPage = lazy(() => import('./pages/PickupPassPage.tsx'))
const ProjectDetailsPage = lazy(() => import('./pages/ProjectDetailsPage.tsx'))
const ProjectsPage = lazy(() => import('./pages/ProjectsPage.tsx'))
const ReassignmentLogPage = lazy(() => import('./pages/ReassignmentLogPage.tsx'))
const ReservationsDeskPage = lazy(() => import('./pages/ReservationsDeskPage.tsx'))

// All pages of the app.
// Pages under <AppLayout> get the side menu and need a login; pages under "admin" also need ADMIN.
export default function App() {
  return (
    // A lazy page shows PageLoader while its file downloads (the nearest Suspense above it).
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        {/* Matei's forgot-password pages (#430). Public: the user can't log in, and the e-mailed link opens /reset-password?token=... */}
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />

        <Route
          element={
            <RequireAuth>
              <AppLayout />
            </RequireAuth>
          }
        >
          <Route index element={<Navigate to="/catalog" replace />} />

          {/* Student and admin */}
          <Route path="catalog" element={<CatalogPage />} />
          <Route path="catalog/:id" element={<AssetDetailsPage />} />
          <Route path="reservations" element={<MyReservationsPage />} />
          <Route path="calendar-sync" element={<CalendarSyncPage />} />
          <Route path="incidents" element={<MyIncidentsPage />} />
          {/* The reporter or an admin; the backend answers 404 for anyone else */}
          <Route path="incidents/:id" element={<IncidentDetailsPage />} />
          <Route path="pickup-pass" element={<PickupPassPage />} />
          <Route path="projects" element={<ProjectsPage />} />
          <Route path="projects/:slug" element={<ProjectDetailsPage />} />
          <Route path="account" element={<AccountPage />} />

          {/* Admin only */}
          <Route path="admin" element={<RequireAdmin />}>
            <Route index element={<Navigate to="reservations" replace />} />
            <Route path="reservations" element={<ReservationsDeskPage />} />
            <Route path="incidents" element={<IncidentQueuePage />} />
            <Route path="reassignments" element={<ReassignmentLogPage />} />
            <Route path="maintenance-simulator" element={<MaintenanceSimulatorPage />} />
            <Route path="users" element={<AdminUsersPage />} />
            <Route path="inventory" element={<AdminInventoryPage />} />
            <Route path="reliability" element={<AdminReliabilityPage />} />
            <Route path="audit-logs" element={<AdminAuditLogPage />} />
            <Route path="audit-log" element={<Navigate to="/admin/audit-logs" replace />} />
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  )
}
