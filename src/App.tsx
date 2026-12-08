import React, { Suspense, lazy } from 'react';
import { BrowserRouter, HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { queryClient } from '@/lib/queryClient';
import { getAppRouterConfig } from '@/lib/routerConfig';
import { PortalOnlyGuard } from '@/components/auth/PortalOnlyGuard';
import { CommiteShell } from '@/components/layout/CommiteShell';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ToastContainer } from '@/components/common/ToastContainer';
import { BmaFlipLoader } from '@/components/common/BmaFlipLoader';
import { SsoCallbackPage } from '@/pages/SsoCallbackPage';
import { PortalAccessBlockedPage } from '@/pages/PortalAccessBlockedPage';
import { isCommiteAdminOrAbove, useAuthStore } from '@/stores/useAuthStore';

// Lazy-loaded feature pages (Phases 4-7)
const DashboardPage = lazy(() =>
  import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const RankingPage = lazy(() =>
  import('@/pages/RankingPage').then((m) => ({ default: m.RankingPage }))
);
const PersonnelDirectoryPage = lazy(() =>
  import('@/pages/PersonnelDirectoryPage').then((m) => ({ default: m.PersonnelDirectoryPage }))
);
const ProjectsPage = lazy(() =>
  import('@/pages/ProjectsPage').then((m) => ({ default: m.ProjectsPage }))
);
const OverviewReportPage = lazy(() =>
  import('@/pages/OverviewReportPage').then((m) => ({ default: m.OverviewReportPage }))
);
const PersonReportPage = lazy(() =>
  import('@/pages/PersonReportPage').then((m) => ({ default: m.PersonReportPage }))
);
const MyProfilePage = lazy(() =>
  import('@/pages/MyProfilePage').then((m) => ({ default: m.MyProfilePage }))
);
const MyReportPage = lazy(() =>
  import('@/pages/MyReportPage').then((m) => ({ default: m.MyReportPage }))
);
const AuthorizedUsersPage = lazy(() =>
  import('@/pages/AuthorizedUsersPage').then((m) => ({ default: m.AuthorizedUsersPage }))
);
const OrgSettingsPage = lazy(() =>
  import('@/pages/OrgSettingsPage').then((m) => ({ default: m.OrgSettingsPage }))
);
const StructureReadOnlyPage = lazy(() =>
  import('@/pages/StructureReadOnlyPage').then((m) => ({ default: m.StructureReadOnlyPage }))
);
const PositionsReadOnlyPage = lazy(() =>
  import('@/pages/PositionsReadOnlyPage').then((m) => ({ default: m.PositionsReadOnlyPage }))
);
const CommitteeTypesSettingsPage = lazy(() =>
  import('@/pages/CommitteeTypesSettingsPage').then((m) => ({
    default: m.CommitteeTypesSettingsPage,
  }))
);
const ProjectTagsSettingsPage = lazy(() =>
  import('@/pages/ProjectTagsSettingsPage').then((m) => ({ default: m.ProjectTagsSettingsPage }))
);
const ReportLayoutSetupPage = lazy(() =>
  import('@/pages/ReportLayoutSetupPage').then((m) => ({ default: m.ReportLayoutSetupPage }))
);
const GeneralSettingsPage = lazy(() =>
  import('@/pages/GeneralSettingsPage').then((m) => ({ default: m.GeneralSettingsPage }))
);
const AuditLogsPage = lazy(() =>
  import('@/pages/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage }))
);

function DynamicRouter({ children }: { children: React.ReactNode }) {
  const { mode, basename } = getAppRouterConfig();
  if (mode === 'browser') {
    return <BrowserRouter basename={basename}>{children}</BrowserRouter>;
  }
  return <HashRouter>{children}</HashRouter>;
}

function RoleDefaultRedirect() {
  const user = useAuthStore((s) => s.user);
  const appPermission = useAuthStore((s) => s.appPermission);
  const target = isCommiteAdminOrAbove(user, appPermission) ? '/dashboard' : '/my-profile';
  return <Navigate to={target} replace />;
}

function PageSuspense({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<BmaFlipLoader mode="page" message="กำลังโหลดหน้าจอ..." />}>
      {children}
    </Suspense>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <DynamicRouter>
          <Routes>
            {/* Public SSO Handshake & Portal-Only Lock Screen */}
            <Route path="/sso-callback" element={<SsoCallbackPage />} />
            <Route path="/portal-required" element={<PortalAccessBlockedPage />} />

            {/* Protected App Routes — strictly require verified Portal SSO-VR session */}
            <Route
              element={
                <PortalOnlyGuard>
                  <CommiteShell />
                </PortalOnlyGuard>
              }
            >
              {/* Common routes (User, Admin, SuperAdmin) */}
              <Route
                path="/dashboard"
                element={
                  <PageSuspense>
                    <DashboardPage />
                  </PageSuspense>
                }
              />
              <Route
                path="/my-profile"
                element={
                  <PageSuspense>
                    <MyProfilePage />
                  </PageSuspense>
                }
              />
              <Route
                path="/my-report"
                element={
                  <PageSuspense>
                    <MyReportPage />
                  </PageSuspense>
                }
              />
              <Route
                path="/ranking"
                element={
                  <PageSuspense>
                    <RankingPage />
                  </PageSuspense>
                }
              />
              <Route
                path="/projects"
                element={
                  <PageSuspense>
                    <ProjectsPage />
                  </PageSuspense>
                }
              />

              {/* Admin & SuperAdmin routes */}
              <Route
                path="/personnel"
                element={
                  <PortalOnlyGuard requireAdmin>
                    <PageSuspense>
                      <PersonnelDirectoryPage />
                    </PageSuspense>
                  </PortalOnlyGuard>
                }
              />
              <Route
                path="/reports/overview"
                element={
                  <PortalOnlyGuard requireAdmin>
                    <PageSuspense>
                      <OverviewReportPage />
                    </PageSuspense>
                  </PortalOnlyGuard>
                }
              />
              <Route
                path="/reports/person"
                element={
                  <PortalOnlyGuard requireAdmin>
                    <PageSuspense>
                      <PersonReportPage />
                    </PageSuspense>
                  </PortalOnlyGuard>
                }
              />
              <Route
                path="/users"
                element={
                  <PortalOnlyGuard requireAdmin>
                    <PageSuspense>
                      <AuthorizedUsersPage />
                    </PageSuspense>
                  </PortalOnlyGuard>
                }
              />

              {/* SuperAdmin-only routes */}
              <Route
                path="/org"
                element={
                  <PortalOnlyGuard requireSuperAdmin>
                    <PageSuspense>
                      <OrgSettingsPage />
                    </PageSuspense>
                  </PortalOnlyGuard>
                }
              />
              <Route
                path="/settings/structure"
                element={
                  <PortalOnlyGuard requireSuperAdmin>
                    <PageSuspense>
                      <StructureReadOnlyPage />
                    </PageSuspense>
                  </PortalOnlyGuard>
                }
              />
              <Route
                path="/settings/personnel"
                element={
                  <PortalOnlyGuard requireSuperAdmin>
                    <PageSuspense>
                      <PositionsReadOnlyPage />
                    </PageSuspense>
                  </PortalOnlyGuard>
                }
              />
              <Route
                path="/settings/committee"
                element={
                  <PortalOnlyGuard requireSuperAdmin>
                    <PageSuspense>
                      <CommitteeTypesSettingsPage />
                    </PageSuspense>
                  </PortalOnlyGuard>
                }
              />
              <Route
                path="/settings/project-tags"
                element={
                  <PortalOnlyGuard requireSuperAdmin>
                    <PageSuspense>
                      <ProjectTagsSettingsPage />
                    </PageSuspense>
                  </PortalOnlyGuard>
                }
              />
              <Route
                path="/settings/report"
                element={
                  <PortalOnlyGuard requireSuperAdmin>
                    <PageSuspense>
                      <ReportLayoutSetupPage />
                    </PageSuspense>
                  </PortalOnlyGuard>
                }
              />
              <Route
                path="/settings/system"
                element={
                  <PortalOnlyGuard requireSuperAdmin>
                    <PageSuspense>
                      <GeneralSettingsPage />
                    </PageSuspense>
                  </PortalOnlyGuard>
                }
              />
              <Route
                path="/settings/*"
                element={
                  <PortalOnlyGuard requireSuperAdmin>
                    <Navigate to="/settings/structure" replace />
                  </PortalOnlyGuard>
                }
              />
              <Route
                path="/logs"
                element={
                  <PortalOnlyGuard requireSuperAdmin>
                    <PageSuspense>
                      <AuditLogsPage />
                    </PageSuspense>
                  </PortalOnlyGuard>
                }
              />
            </Route>

            <Route
              path="/"
              element={
                <PortalOnlyGuard>
                  <RoleDefaultRedirect />
                </PortalOnlyGuard>
              }
            />
            <Route
              path="*"
              element={
                <PortalOnlyGuard>
                  <RoleDefaultRedirect />
                </PortalOnlyGuard>
              }
            />
          </Routes>
        </DynamicRouter>

        {/* Global Modern Overlays & Notifications */}
        <ConfirmDialog />
        <ToastContainer />
        <BmaFlipLoader mode="mask" />
      </QueryClientProvider>
    </ThemeProvider>
  );
}

export default App;
