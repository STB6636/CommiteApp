import React from 'react';
import { BrowserRouter, HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { queryClient } from '@/lib/queryClient';
import { getAppRouterConfig } from '@/lib/routerConfig';
import { PortalOnlyGuard } from '@/components/auth/PortalOnlyGuard';
import { CommiteShell } from '@/components/layout/CommiteShell';
import { SsoCallbackPage } from '@/pages/SsoCallbackPage';
import { PortalAccessBlockedPage } from '@/pages/PortalAccessBlockedPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { PersonnelDirectoryPage } from '@/pages/PersonnelDirectoryPage';
import { PlaceholderModulePage } from '@/pages/PlaceholderModulePage';

function DynamicRouter({ children }: { children: React.ReactNode }) {
  const { mode, basename } = getAppRouterConfig();
  if (mode === 'browser') {
    return <BrowserRouter basename={basename}>{children}</BrowserRouter>;
  }
  return <HashRouter>{children}</HashRouter>;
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
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route
                path="/projects"
                element={
                  <PlaceholderModulePage
                    title="โครงการและคำสั่งแต่งตั้ง"
                    description="โมดูลจัดการรายการโครงการ คำสั่งแต่งตั้งคณะกรรมการ ประเภทงานจัดซื้อจัดจ้าง และเอกสารแนบ"
                    icon="fa-file-signature"
                  />
                }
              />
              <Route
                path="/committees"
                element={
                  <PlaceholderModulePage
                    title="คณะกรรมการและคะแนน"
                    description="โมดูลจัดสรรรายชื่อประธานกรรมการ กรรมการ และเลขานุการ พร้อมระบบคำนวณคะแนนและเกลี่ยภาระงานอย่างเป็นธรรม"
                    icon="fa-people-group"
                  />
                }
              />
              <Route path="/personnel" element={<PersonnelDirectoryPage />} />
              <Route
                path="/settings"
                element={
                  <PortalOnlyGuard requireSuperAdmin>
                    <PlaceholderModulePage
                      title="ตั้งค่าระบบคณะกรรมการ"
                      description="ตั้งค่าเกณฑ์น้ำหนักคะแนน ประเภทคณะกรรมการ ปีงบประมาณ และการบำรุงรักษาฐานข้อมูล commiteapp"
                      icon="fa-gears"
                    />
                  </PortalOnlyGuard>
                }
              />
            </Route>

            <Route
              path="/"
              element={
                <PortalOnlyGuard>
                  <Navigate to="/dashboard" replace />
                </PortalOnlyGuard>
              }
            />
            <Route
              path="*"
              element={
                <PortalOnlyGuard>
                  <Navigate to="/dashboard" replace />
                </PortalOnlyGuard>
              }
            />
          </Routes>
        </DynamicRouter>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

export default App;
