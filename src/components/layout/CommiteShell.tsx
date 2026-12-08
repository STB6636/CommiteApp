import { useState, useMemo, useEffect } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTheme } from '@/contexts/ThemeContext';
import {
  useAuthStore,
  isCommiteSuperAdmin,
  getCommiteRoleLabel,
  getAdminScopeSummary,
} from '@/stores/useAuthStore';
import { signOutCommiteApp } from '@/services/ssoService';
import { PORTAL_HOME_URL } from '@/lib/portalClient';

interface NavItemDef {
  id: string;
  to: string;
  label: string;
  shortLabel: string;
  icon: string;
  iconBg: string;
  group: string;
  show: boolean;
}

const ROUTE_META: Record<string, { title: string; subtitle: string; activeId: string }> = {
  '/dashboard': {
    activeId: 'dashboard',
    title: 'ภาพรวมระบบคณะกรรมการ',
    subtitle: 'สรุปสถานะโครงการ คำสั่งแต่งตั้ง และภาพรวมการปฏิบัติหน้าที่คณะกรรมการ',
  },
  '/projects': {
    activeId: 'projects',
    title: 'โครงการและคำสั่งแต่งตั้ง',
    subtitle: 'บริหารจัดการโครงการ เลขที่คำสั่งแต่งตั้ง และขอบเขตการดำเนินงาน',
  },
  '/committees': {
    activeId: 'committees',
    title: 'คณะกรรมการและคะแนน',
    subtitle: 'รายชื่อคณะกรรมการ บทบาทหน้าที่ การกระจายภาระงาน และคะแนนการมีส่วนร่วม',
  },
  '/personnel': {
    activeId: 'personnel',
    title: 'บุคลากรจาก Portal SSO',
    subtitle: 'รายชื่อบุคลากรและโครงสร้างหน่วยงานเชื่อมโยงแบบเรียลไทม์จาก Portal SSO-VR',
  },
  '/settings': {
    activeId: 'settings',
    title: 'ตั้งค่าระบบ',
    subtitle: 'ตั้งค่าเกณฑ์คะแนน ประเภทคณะกรรมการ และการเชื่อมต่อฐานข้อมูล commiteapp',
  },
};

export function CommiteShell() {
  const { isDark, toggleTheme } = useTheme();
  const user = useAuthStore((s) => s.user);
  const personnel = useAuthStore((s) => s.personnel);
  const appPermission = useAuthStore((s) => s.appPermission);
  const location = useLocation();
  const navigate = useNavigate();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isSuper = isCommiteSuperAdmin(user, appPermission);
  const meta = ROUTE_META[location.pathname] ?? ROUTE_META['/dashboard'];

  useEffect(() => {
    document.title = `${meta.title} — ระบบบริหารจัดการรายชื่อคณะกรรมการ`;
  }, [meta.title]);

  const navItems = useMemo<NavItemDef[]>(
    () =>
      [
        {
          id: 'dashboard',
          group: 'หลัก',
          to: '/dashboard',
          label: 'ภาพรวม',
          shortLabel: 'ภาพรวม',
          icon: 'fa-chart-pie',
          iconBg: 'bg-teal-400/20 text-teal-200',
          show: true,
        },
        {
          id: 'projects',
          group: 'บริหารจัดการคณะกรรมการ',
          to: '/projects',
          label: 'โครงการและคำสั่งแต่งตั้ง',
          shortLabel: 'โครงการ',
          icon: 'fa-file-signature',
          iconBg: 'bg-emerald-400/20 text-emerald-200',
          show: true,
        },
        {
          id: 'committees',
          group: 'บริหารจัดการคณะกรรมการ',
          to: '/committees',
          label: 'คณะกรรมการและคะแนน',
          shortLabel: 'กรรมการ',
          icon: 'fa-people-group',
          iconBg: 'bg-amber-400/20 text-amber-200',
          show: true,
        },
        {
          id: 'personnel',
          group: 'ข้อมูลเชื่อมโยงกลาง',
          to: '/personnel',
          label: 'บุคลากรจาก Portal SSO',
          shortLabel: 'บุคลากร',
          icon: 'fa-address-book',
          iconBg: 'bg-sky-400/20 text-sky-200',
          show: true,
        },
        {
          id: 'settings',
          group: 'ข้อมูลเชื่อมโยงกลาง',
          to: '/settings',
          label: 'ตั้งค่าระบบ',
          shortLabel: 'ตั้งค่า',
          icon: 'fa-gears',
          iconBg: 'bg-rose-400/20 text-rose-200',
          show: isSuper,
        },
      ].filter((item) => item.show),
    [isSuper]
  );

  const groupedNav = useMemo(() => {
    const groups: Array<{ group: string; items: NavItemDef[] }> = [];
    for (const item of navItems) {
      let bucket = groups.find((g) => g.group === item.group);
      if (!bucket) {
        bucket = { group: item.group, items: [] };
        groups.push(bucket);
      }
      bucket.items.push(item);
    }
    return groups;
  }, [navItems]);

  const displayName =
    personnel?.full_name ||
    [personnel?.prefix_name, personnel?.first_name, personnel?.last_name]
      .filter(Boolean)
      .join(' ')
      .trim() ||
    user?.username ||
    'ผู้ใช้งาน';
  const initials = displayName.trim().slice(0, 2);
  const roleLabel = getCommiteRoleLabel(user, appPermission);
  const orgLabel = personnel?.department_name || personnel?.office_name || 'Portal SSO-VR';
  const scopeInfo = getAdminScopeSummary(user, appPermission, orgLabel);
  const yearBuddhist = new Date().getFullYear() + 543;

  const handleSignOut = async () => {
    await signOutCommiteApp();
    navigate('/portal-required', { replace: true });
  };

  const renderSidebar = () => (
    <div className="flex flex-col h-full bg-gradient-to-b from-[#0A342C] via-[#115E59] to-[#0F766E] dark:from-[#071F1A] dark:via-[#0D332B] dark:to-[#114B40] text-slate-100 border-r border-teal-400/20">
      <div className="px-4 py-4 border-b border-white/10 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-teal-400/20 border border-teal-300/35 flex items-center justify-center shrink-0">
          <i className="fa-solid fa-people-group text-[#F6DE51] text-lg" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold text-teal-200 truncate">สำนักเทศกิจ กรุงเทพมหานคร</p>
          <p className="font-extrabold text-sm text-white truncate">ระบบคณะกรรมการ</p>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="ปิดเมนู"
          className="lg:hidden w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center"
        >
          <i className="fa-solid fa-xmark" />
        </button>
      </div>

      {/* User Profile Capsule */}
      <div className="px-3.5 py-3 border-b border-white/10">
        <div className="w-full text-left p-2.5 rounded-2xl bg-white/10 border border-teal-300/20 flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#0F766E] to-[#2DD4BF] text-white font-extrabold text-xs flex items-center justify-center shrink-0 shadow-md border border-white/25">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-bold text-xs text-white truncate">{displayName}</p>
            <div className="flex items-center gap-1.5 mt-1">
              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-teal-300/20 text-teal-100 border border-teal-300/30 truncate">
                {roleLabel}
              </span>
              <span className="text-[10px] text-teal-200/80 truncate" title={orgLabel}>
                {orgLabel}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Grouped Navigation */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-3">
        {groupedNav.map((grp) => (
          <div key={grp.group} className="space-y-1">
            <p className="px-3 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-teal-200/70">
              {grp.group}
            </p>
            {grp.items.map((item) => (
              <NavLink
                key={item.id}
                to={item.to}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-semibold transition ${
                    isActive || meta.activeId === item.id
                      ? 'bg-gradient-to-r from-[#0D5E58] via-[#0F766E] to-[#14B8A6] text-white shadow-md shadow-teal-950/50'
                      : 'text-teal-100/85 hover:bg-white/10 hover:text-white'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs shrink-0 ${
                        isActive || meta.activeId === item.id ? 'bg-white/20 text-white' : item.iconBg
                      }`}
                    >
                      <i className={`fa-solid ${item.icon}`} />
                    </span>
                    <span className="flex-1 truncate">{item.label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      {/* Sidebar Footer */}
      <div className="p-3 border-t border-white/10 space-y-2">
        {PORTAL_HOME_URL ? (
          <a
            href={PORTAL_HOME_URL}
            className="w-full px-3 py-2 rounded-xl bg-teal-400/15 hover:bg-teal-400/25 border border-teal-300/30 text-xs font-bold text-teal-100 flex items-center justify-center gap-2 transition"
          >
            <i className="fa-solid fa-arrow-left" />
            <span>กลับ Portal SSO</span>
          </a>
        ) : (
          <button
            type="button"
            onClick={() => navigate('/portal-required')}
            className="w-full px-3 py-2 rounded-xl bg-teal-400/15 hover:bg-teal-400/25 border border-teal-300/30 text-xs font-bold text-teal-100 flex items-center justify-center gap-2 transition"
          >
            <i className="fa-solid fa-arrow-left" />
            <span>กลับ Portal SSO</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="w-full px-3 py-2 rounded-xl bg-white/8 hover:bg-rose-500/25 text-xs font-bold text-teal-100 hover:text-rose-200 flex items-center justify-center gap-2 transition"
        >
          <i className="fa-solid fa-right-from-bracket" />
          <span>ออกจากระบบ</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F2FAF7] dark:bg-[#0B1917] text-slate-800 dark:text-slate-100">
      <aside className="hidden lg:block w-72 shrink-0 sticky top-0 h-screen shadow-xl z-30 no-print">
        {renderSidebar()}
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-[9980] lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full shadow-2xl z-10">{renderSidebar()}</div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col min-h-screen pb-16 lg:pb-0">
        <header className="sticky top-0 z-20 bg-white/90 dark:bg-[#112622]/90 backdrop-blur-md border-b border-[#D2EBE2] dark:border-[#234D44] px-4 sm:px-6 py-3 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden w-9 h-9 rounded-xl border border-[#D2EBE2] dark:border-[#234D44] flex items-center justify-center text-slate-600 dark:text-slate-200 hover:bg-teal-50 dark:hover:bg-[#16332D]"
              aria-label="เปิดเมนู"
            >
              <i className="fa-solid fa-bars-staggered" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <button
                  type="button"
                  onClick={() => navigate('/dashboard')}
                  className="hover:text-[#0F766E] dark:hover:text-teal-300 transition"
                  title="หน้าหลัก"
                >
                  <i className="fa-solid fa-house" />
                </button>
                <span>/</span>
                <span className="text-[#0F766E] dark:text-teal-300 font-bold truncate">
                  {meta.title}
                </span>
              </div>
              <h1 className="text-base sm:text-lg font-extrabold text-slate-800 dark:text-white truncate leading-tight">
                {meta.title}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate hidden sm:block">
                {meta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              title={`${scopeInfo.levelLabel}: ${scopeInfo.orgName}`}
              className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border bg-sky-500/10 border-sky-500/25 text-sky-700 dark:text-sky-300 text-[11px] font-bold"
            >
              <i className="fa-solid fa-building-shield text-[10px]" />
              <span className="max-w-[200px] truncate">{scopeInfo.levelLabel}</span>
            </span>

            <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-teal-500/10 border border-teal-500/25 text-[11px] font-bold text-[#0F766E] dark:text-teal-300">
              <i className="fa-solid fa-shield-halved text-[10px]" />
              <span>SSO Verified</span>
            </span>

            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full border border-[#D2EBE2] dark:border-[#234D44] bg-[#F7FCFA] dark:bg-[#16332D] hover:bg-teal-100/70 dark:hover:bg-[#234D44] text-xs font-bold text-slate-700 dark:text-amber-300 transition"
            >
              <i className={`fa-solid ${isDark ? 'fa-sun' : 'fa-moon'}`} />
              <span className="hidden sm:inline">{isDark ? 'โหมดสว่าง' : 'โหมดถนอมสายตา'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">
          <Outlet />
        </main>

        <footer className="px-6 py-3 text-center text-xs text-slate-500 dark:text-slate-400 border-t border-[#D2EBE2] dark:border-[#234D44] no-print">
          ระบบบริหารจัดการรายชื่อคณะกรรมการ (Commite App) · สำนักเทศกิจ กรุงเทพมหานคร · พ.ศ. {yearBuddhist}
        </footer>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-[#112622]/95 backdrop-blur-md border-t border-[#D2EBE2] dark:border-[#234D44] px-2 py-1.5 flex items-center justify-around no-print">
        {navItems.slice(0, 5).map((item) => (
          <NavLink
            key={item.id}
            to={item.to}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 px-2 py-1 rounded-xl text-[10px] font-bold transition ${
                isActive ? 'text-[#0F766E] dark:text-teal-300' : 'text-slate-500 dark:text-slate-400'
              }`
            }
          >
            <i className={`fa-solid ${item.icon} text-sm`} />
            <span>{item.shortLabel}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
