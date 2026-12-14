import { useState, useMemo, useEffect } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CalendarRange,
  ChevronDown,
  Database,
  FileText,
  FolderKanban,
  History,
  IdCard,
  LayoutDashboard,
  LockOpen,
  LogOut,
  Menu,
  Moon,
  ServerCog,
  Settings,
  Sun,
  Table2,
  TableProperties,
  Tags,
  Users,
  UsersRound,
  UserSearch,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useTheme } from '@/contexts/ThemeContext';
import {
  useAuthStore,
  isCommiteSuperAdmin,
  isCommiteAdminOrAbove,
  getCommiteRoleLabel,
} from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { confirmDialog } from '@/stores/useConfirmStore';
import { toast } from '@/stores/useToastStore';
import { signOutCommiteApp } from '@/services/ssoService';
import { PORTAL_HOME_URL } from '@/lib/portalClient';
import { formatFullName } from '@/utils/formatters';
import { normalizeLogoUrl } from '@/components/common/BmaFlipLoader';
import { acquireBodyScrollLock } from '@/utils/scrollLock';
import { QUERY_KEYS } from '@/lib/queryClient';
import { supabase, isSupabaseConfigured } from '@/lib/supabaseClient';
import { commiteService } from '@/services/commiteService';
import { PersonProfileModal } from '@/components/modals/PersonProfileModal';
import { ProjectProfileModal } from '@/components/modals/ProjectProfileModal';

export interface CommiteNavLeaf {
  id: string;
  to: string;
  label: string;
  shortLabel: string;
  subtitle: string;
  icon: LucideIcon;
  group: string;
}

export interface CommiteNavAccordion {
  id: string;
  label: string;
  icon: LucideIcon;
  group: string;
  children: CommiteNavLeaf[];
}

export type CommiteNavEntry = CommiteNavLeaf | CommiteNavAccordion;

function isAccordion(entry: CommiteNavEntry): entry is CommiteNavAccordion {
  return 'children' in entry;
}

export function extractPublicSettingsMap(data: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!data) return out;
  if (Array.isArray(data)) {
    for (const item of data) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      if (typeof rec.key === 'string') {
        const val = rec.value;
        if (val !== null && val !== undefined) out[rec.key] = String(val);
      } else {
        for (const [k, v] of Object.entries(rec)) {
          if (v !== null && v !== undefined && typeof v !== 'object') {
            out[k] = String(v);
          }
        }
      }
    }
    return out;
  }
  if (typeof data === 'object') {
    for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
      if (v !== null && v !== undefined && typeof v !== 'object') {
        out[k] = String(v);
      }
    }
  }
  return out;
}

const SETTINGS_CHILDREN: CommiteNavLeaf[] = [
  {
    id: 'set_personnel_api',
    to: '/settings/personnel-api',
    label: 'ข้อมูลบุคลากร (API)',
    shortLabel: 'บุคลากร API',
    subtitle: 'เลือกประเภทบุคลากรจาก Portal SSO',
    icon: Database,
    group: 'จัดการระบบ',
  },
  {
    id: 'set_committee',
    to: '/settings/committee',
    label: 'ประเภทคณะกรรมการ',
    shortLabel: 'ประเภทกรรมการ',
    subtitle: 'ชื่อและสีประจำคณะกรรมการ',
    icon: UsersRound,
    group: 'จัดการระบบ',
  },
  {
    id: 'set_project',
    to: '/settings/project-tags',
    label: 'แท็กโครงการ',
    shortLabel: 'แท็กโครงการ',
    subtitle: 'แท็กรายละเอียดโครงการ',
    icon: Tags,
    group: 'จัดการระบบ',
  },
  {
    id: 'set_report',
    to: '/settings/report',
    label: 'โครงสร้างรายงาน',
    shortLabel: 'โครงสร้างรายงาน',
    subtitle: 'คอลัมน์ในเอกสารรายงาน',
    icon: Table2,
    group: 'จัดการระบบ',
  },
  {
    id: 'set_system',
    to: '/settings/system',
    label: 'ตั้งค่าทั่วไป',
    shortLabel: 'ตั้งค่าทั่วไป',
    subtitle: 'ชื่อระบบ / Template / Drive',
    icon: ServerCog,
    group: 'จัดการระบบ',
  },
  {
    id: 'set_database',
    to: '/settings/database',
    label: 'จัดการฐานข้อมูล',
    shortLabel: 'ฐานข้อมูล',
    subtitle: 'ตรวจสอบสุขภาพฐานข้อมูลและล้างข้อมูลทดสอบ',
    icon: Database,
    group: 'จัดการระบบ',
  },
];

export function buildCommiteMenuEntries(role: 'User' | 'Admin' | 'SuperAdmin'): CommiteNavEntry[] {
  if (role === 'User') {
    return [
      {
        id: 'my_profile',
        to: '/my-profile',
        label: 'โปรไฟล์ของฉัน',
        shortLabel: 'โปรไฟล์',
        subtitle: 'ประวัติการเป็นคณะกรรมการ',
        icon: IdCard,
        group: 'ข้อมูลของฉัน',
      },
      {
        id: 'my_report',
        to: '/my-report',
        label: 'รายงานของฉัน',
        shortLabel: 'รายงาน',
        subtitle: 'พิมพ์รายงานรายบุคคล',
        icon: FileText,
        group: 'ข้อมูลของฉัน',
      },
      {
        id: 'dashboard',
        to: '/dashboard',
        label: 'Dashboard',
        shortLabel: 'ภาพรวม',
        subtitle: 'ภาพรวมในสังกัดของท่าน',
        icon: LayoutDashboard,
        group: 'ข้อมูลหน่วยงาน',
      },
      {
        id: 'personnel',
        to: '/personnel',
        label: 'รายชื่อบุคลากร',
        shortLabel: 'บุคลากร',
        subtitle: 'เรียงคะแนนน้อย → มาก / ทะเบียนบุคลากร',
        icon: Users,
        group: 'ข้อมูลหน่วยงาน',
      },
      {
        id: 'projects',
        to: '/projects',
        label: 'โครงการ / กิจกรรม',
        shortLabel: 'โครงการ',
        subtitle: 'ดูข้อมูลโครงการ',
        icon: FolderKanban,
        group: 'ข้อมูลหน่วยงาน',
      },
    ];
  }

  const base: CommiteNavEntry[] = [
    {
      id: 'dashboard',
      to: '/dashboard',
      label: 'Dashboard',
      shortLabel: 'ภาพรวม',
      subtitle: 'ภาพรวมระบบ',
      icon: LayoutDashboard,
      group: 'ภาพรวม',
    },
    {
      id: 'personnel',
      to: '/personnel',
      label: 'รายชื่อบุคลากร',
      shortLabel: 'บุคลากร',
      subtitle: 'เรียงคะแนนน้อย → มาก / ทะเบียนบุคลากร',
      icon: Users,
      group: 'ภาพรวม',
    },
    {
      id: 'projects',
      to: '/projects',
      label: 'โครงการ / กิจกรรม',
      shortLabel: 'โครงการ',
      subtitle: 'แต่งตั้งคณะกรรมการ',
      icon: FolderKanban,
      group: 'งานคณะกรรมการ',
    },
    {
      id: 'rpt_overview',
      to: '/reports/overview',
      label: 'รายงานภาพรวม',
      shortLabel: 'รายงานรวม',
      subtitle: 'รายงานแยกตามสังกัด',
      icon: TableProperties,
      group: 'รายงาน',
    },
    {
      id: 'rpt_person',
      to: '/reports/person',
      label: 'รายงานรายบุคคล',
      shortLabel: 'รายบุคคล',
      subtitle: 'ประวัติการเป็นคณะกรรมการ',
      icon: UserSearch,
      group: 'รายงาน',
    },
  ];

  if (role === 'SuperAdmin') {
    base.push(
      {
        id: 'set',
        label: 'ตั้งค่าระบบ',
        icon: Settings,
        group: 'จัดการระบบ',
        children: SETTINGS_CHILDREN,
      },
      {
        id: 'logs',
        to: '/logs',
        label: 'ประวัติการใช้งาน',
        shortLabel: 'Log',
        subtitle: 'Activity Log',
        icon: History,
        group: 'จัดการระบบ',
      }
    );
  }

  return base;
}

export function CommiteShell() {
  const { isDark, toggleTheme } = useTheme();
  const queryClient = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();

  const user = useAuthStore((s) => s.user);
  const personnel = useAuthStore((s) => s.personnel);
  const appPermission = useAuthStore((s) => s.appPermission);

  const selectedFY = useUiStore((s) => s.selectedFY);
  const availableFYs = useUiStore((s) => s.availableFYs);
  const unlockAll = useUiStore((s) => s.unlockAll);
  const systemName = useUiStore((s) => s.systemName);
  const orgName = useUiStore((s) => s.orgName);
  const logoUrl = useUiStore((s) => s.logoUrl);
  const setSelectedFY = useUiStore((s) => s.setSelectedFY);
  const setActivePersonProfileId = useUiStore((s) => s.setActivePersonProfileId);
  const setActiveProjectProfileId = useUiStore((s) => s.setActiveProjectProfileId);
  const setBranding = useUiStore((s) => s.setBranding);
  const setUnlockAll = useUiStore((s) => s.setUnlockAll);

  // Hydrate Portal SSO public settings (orgName, orgSub, logoUrl)
  const { data: portalPublicSettings } = useQuery({
    queryKey: ['portal', 'public_settings'] as const,
    queryFn: async () => {
      if (!isSupabaseConfigured) return null;
      const { data, error } = await supabase.schema('public').rpc('fn_get_public_settings');
      if (error) return null;
      return extractPublicSettingsMap(data);
    },
    staleTime: 5 * 60_000,
    retry: 1,
  });

  useEffect(() => {
    if (!portalPublicSettings) return;
    setBranding({
      orgName: portalPublicSettings.bureau_name?.trim() || undefined,
      orgSub: portalPublicSettings.organization_name?.trim() || undefined,
      logoUrl: portalPublicSettings.logo_url?.trim() || undefined,
    });
  }, [portalPublicSettings, setBranding]);

  // Hydrate Commite App settings (systemName, unlockAll)
  const { data: appSettings } = useQuery({
    queryKey: QUERY_KEYS.settings,
    queryFn: () => commiteService.listSettings(),
    staleTime: 60_000,
    retry: 1,
  });

  useEffect(() => {
    if (!appSettings) return;
    setBranding({
      systemName: appSettings.systemName || undefined,
    });
    setUnlockAll(
      ['on', '1', 'true'].includes(String(appSettings.unlockAll ?? '').trim().toLowerCase())
    );
  }, [appSettings, setBranding, setUnlockAll]);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(location.pathname.startsWith('/settings'));
  const [logoBroken, setLogoBroken] = useState(false);

  const normalizedLogoUrl = useMemo(() => normalizeLogoUrl(logoUrl), [logoUrl]);

  useEffect(() => {
    setLogoBroken(false);
  }, [normalizedLogoUrl]);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const releaseScrollLock = acquireBodyScrollLock();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      releaseScrollLock();
    };
  }, [mobileMenuOpen]);

  const isSuper = isCommiteSuperAdmin(user, appPermission);
  const isAdmin = isCommiteAdminOrAbove(user, appPermission);
  const effectiveRole: 'User' | 'Admin' | 'SuperAdmin' = isSuper
    ? 'SuperAdmin'
    : isAdmin
      ? 'Admin'
      : 'User';

  const menuEntries = useMemo(() => buildCommiteMenuEntries(effectiveRole), [effectiveRole]);

  const flatLeaves = useMemo<CommiteNavLeaf[]>(() => {
    const out: CommiteNavLeaf[] = [];
    for (const entry of menuEntries) {
      if (isAccordion(entry)) {
        out.push(...entry.children);
      } else {
        out.push(entry);
      }
    }
    return out;
  }, [menuEntries]);

  const groupedEntries = useMemo(() => {
    const groups: Array<{ group: string; entries: CommiteNavEntry[] }> = [];
    for (const entry of menuEntries) {
      let bucket = groups.find((g) => g.group === entry.group);
      if (!bucket) {
        bucket = { group: entry.group, entries: [] };
        groups.push(bucket);
      }
      bucket.entries.push(entry);
    }
    return groups;
  }, [menuEntries]);

  const activeLeaf = useMemo(() => {
    return (
      flatLeaves.find((item) => location.pathname === item.to) ??
      flatLeaves.find((item) => location.pathname.startsWith(`${item.to}/`)) ??
      flatLeaves[0]
    );
  }, [flatLeaves, location.pathname]);

  useEffect(() => {
    if (location.pathname.startsWith('/settings')) {
      setSettingsOpen(true);
    }
  }, [location.pathname]);

  useEffect(() => {
    if (activeLeaf) {
      document.title = `${activeLeaf.label} — ${systemName}`;
    }
  }, [activeLeaf, systemName]);

  const displayName = formatFullName(personnel) || user?.username || 'ผู้ใช้งาน';
  const initials = displayName.trim().slice(0, 2) || 'ผช';
  const roleLabel = getCommiteRoleLabel(user, appPermission);
  const orgLabel = personnel?.department_name || personnel?.office_name || orgName;
  const sortedFYs = useMemo(() => {
    const years = new Set<number>(availableFYs);
    if (selectedFY !== 'all') {
      const selNum = Number(selectedFY);
      if (Number.isInteger(selNum) && selNum > 2400) {
        years.add(selNum);
      }
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [availableFYs, selectedFY]);
  const yearBuddhist = new Date().getFullYear() + 543;
  const PageIcon = activeLeaf?.icon ?? LayoutDashboard;

  const handleFYChange = (nextFY: string) => {
    setSelectedFY(nextFY);
    void queryClient.invalidateQueries();
    toast.info(
      nextFY === 'all' ? 'แสดงข้อมูลทุกปีงบประมาณ' : `สลับมุมมองเป็นปีงบประมาณ ${nextFY}`
    );
  };

  const handleOpenMyProfileCard = () => {
    const profileId = personnel?.id ?? user?.id ?? null;
    setActivePersonProfileId(profileId);
    setMobileMenuOpen(false);
  };

  const handleSignOut = async () => {
    const ok = await confirmDialog({
      variant: 'logout',
      title: 'ต้องการออกจากระบบหรือไม่?',
      subtitle: systemName,
      message: 'ระบบจะล้างเซสชันการใช้งานของท่านและกลับไปยังหน้า Portal SSO',
      confirmText: 'ออกจากระบบ',
      cancelText: 'อยู่ในระบบต่อ',
      userCard: {
        initials,
        name: displayName,
        role: roleLabel,
        org: orgLabel,
      },
    });
    if (!ok) return;

    await signOutCommiteApp();
    navigate('/portal-required', { replace: true });
  };

  const renderSidebar = () => (
    <div className="commite-sidebar flex flex-col h-full text-stone-100 border-r border-white/15 dark:border-[var(--border)]">
      {/* Brand Header */}
      <div className="px-4 py-4 border-b border-white/15 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0 overflow-hidden shadow-sm">
          {normalizedLogoUrl && !logoBroken ? (
            <img
              src={normalizedLogoUrl}
              alt={orgName}
              className="w-8 h-8 object-contain"
              onError={() => setLogoBroken(true)}
            />
          ) : (
            <UsersRound className="w-5 h-5 text-[#F6DE51]" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold text-[#F5F0BB]/90 truncate">{orgName}</p>
          <p className="font-extrabold text-sm text-white truncate">{systemName}</p>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="ปิดเมนู"
          className="lg:hidden w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Clickable User Profile Card */}
      <div className="px-3.5 py-3 border-b border-white/15">
        <button
          type="button"
          onClick={handleOpenMyProfileCard}
          title="ดูโปรไฟล์บุคลากรของฉัน"
          className="w-full text-left p-2.5 rounded-2xl bg-white/12 hover:bg-white/18 border border-white/20 flex items-center gap-3 transition group"
        >
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#73A9AD] via-[#558E93] to-[#2F5D62] text-white font-extrabold text-xs flex items-center justify-center shrink-0 shadow-md border border-white/30">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-bold text-xs text-white truncate group-hover:text-[#F5F0BB]">
              {displayName}
            </p>
            <div className="flex items-center gap-1.5 mt-1">
              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#F6DE51]/20 text-[#FDE68A] border border-[#F6DE51]/35 shrink-0">
                {roleLabel}
              </span>
              <span className="text-[10px] text-[#F5F0BB]/80 truncate" title={orgLabel}>
                {orgLabel}
              </span>
            </div>
          </div>
        </button>
      </div>

      {/* Role-Based Grouped Navigation */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-3" aria-label="เมนูหลัก">
        {groupedEntries.map((grp) => (
          <div key={grp.group} className="space-y-1">
            <p className="px-3 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-[#F5F0BB]/65">
              {grp.group}
            </p>

            {grp.entries.map((entry) => {
              if (isAccordion(entry)) {
                const Icon = entry.icon;
                const hasActiveChild = entry.children.some(
                  (c) => location.pathname === c.to || location.pathname.startsWith(`${c.to}/`)
                );

                return (
                  <div key={entry.id} className="space-y-1">
                    <button
                      type="button"
                      onClick={() => setSettingsOpen((prev) => !prev)}
                      aria-expanded={settingsOpen}
                      className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-semibold transition ${
                        hasActiveChild || settingsOpen
                          ? 'bg-white/14 text-white'
                          : 'text-[#FBF9EB]/85 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span className="w-7 h-7 rounded-lg bg-white/15 text-[#F5F0BB] flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" />
                      </span>
                      <span className="flex-1 text-left truncate">{entry.label}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#F5F0BB]/80 transition-transform duration-200 ${
                          settingsOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {settingsOpen && (
                      <div className="pl-4 space-y-0.5 border-l border-white/15 ml-6">
                        {entry.children.map((child) => {
                          const ChildIcon = child.icon;
                          return (
                            <NavLink
                              key={child.id}
                              to={child.to}
                              onClick={() => setMobileMenuOpen(false)}
                              className={({ isActive }) =>
                                `flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                                  isActive
                                    ? 'bg-white/22 text-white shadow-sm'
                                    : 'text-[#F5F0BB]/80 hover:bg-white/10 hover:text-white'
                                }`
                              }
                            >
                              <ChildIcon className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{child.label}</span>
                            </NavLink>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              }

              const Icon = entry.icon;
              return (
                <NavLink
                  key={entry.id}
                  to={entry.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `relative flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-semibold transition ${
                      isActive
                        ? 'bg-white/22 text-white shadow-md shadow-black/15 before:content-[""] before:absolute before:-left-3 before:top-2 before:bottom-2 before:w-1 before:rounded-r-full before:bg-[#F6DE51]'
                        : 'text-[#FBF9EB]/85 hover:bg-white/10 hover:text-white'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          isActive ? 'bg-white/25 text-[#F6DE51]' : 'bg-white/12 text-[#F5F0BB]'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <span className="flex-1 truncate">{entry.label}</span>
                    </>
                  )}
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Sidebar Footer */}
      <div className="p-3 border-t border-white/15 space-y-2">
        {PORTAL_HOME_URL ? (
          <a
            href={PORTAL_HOME_URL}
            className="w-full px-3 py-2 rounded-xl bg-white/14 hover:bg-white/22 border border-white/25 text-xs font-bold text-white flex items-center justify-center gap-2 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>กลับ Portal SSO</span>
          </a>
        ) : (
          <button
            type="button"
            onClick={() => navigate('/portal-required')}
            className="w-full px-3 py-2 rounded-xl bg-white/14 hover:bg-white/22 border border-white/25 text-xs font-bold text-white flex items-center justify-center gap-2 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>กลับ Portal SSO</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="w-full px-3 py-2 rounded-xl bg-black/15 hover:bg-rose-500/35 text-xs font-bold text-[#FBF9EB] hover:text-white flex items-center justify-center gap-2 transition"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>ออกจากระบบ</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[var(--bg)] text-[var(--text)]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-72 shrink-0 sticky top-0 h-screen shadow-xl z-30 no-print">
        {renderSidebar()}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-[9980] lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full shadow-2xl z-10">{renderSidebar()}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen pb-16 lg:pb-0">
        {/* Sticky Top Header (BMA Pastel Orange Gradient) */}
        <header className="commite-header sticky top-0 z-20 text-white shadow-md px-4 sm:px-6 py-3 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 flex items-center justify-center text-white transition shrink-0"
              aria-label="เปิดเมนู"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 hidden sm:flex items-center justify-center shrink-0">
              <PageIcon className="w-5 h-5 text-[#F6DE51]" />
            </div>

            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold text-white truncate leading-tight">
                {activeLeaf?.label ?? 'ภาพรวมระบบคณะกรรมการ'}
              </h1>
              {activeLeaf?.subtitle && (
                <p className="text-xs text-[#F5F0BB]/90 truncate hidden sm:block">
                  {activeLeaf.subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {unlockAll && (
              <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-purple-600/90 border border-purple-300/50 text-[11px] font-bold text-white shadow-xs">
                <LockOpen className="w-3 h-3" />
                <span>ปลดล็อกทั้งระบบ</span>
              </span>
            )}

            {/* Global Fiscal Year Selector (#fyPick) */}
            <label
              htmlFor="fyPick"
              className="relative inline-flex items-center gap-1.5 pl-2.5 pr-7 py-1.5 rounded-xl bg-[#2F5D62]/35 hover:bg-[#2F5D62]/50 border border-white/35 transition cursor-pointer shrink-0"
            >
              <CalendarRange className="w-3.5 h-3.5 text-[#F5F0BB] shrink-0" />
              <select
                id="fyPick"
                value={selectedFY}
                onChange={(e) => handleFYChange(e.target.value)}
                aria-label="เลือกปีงบประมาณ"
                title="เลือกปีงบประมาณ"
                className="appearance-none bg-transparent text-white text-xs font-bold leading-normal py-0.5 min-w-[84px] outline-none cursor-pointer whitespace-nowrap"
              >
                <option value="all" className="text-slate-800 bg-white">
                  ทุกปีงบฯ
                </option>
                {sortedFYs.map((fy) => (
                  <option key={fy} value={String(fy)} className="text-slate-800 bg-white">
                    ปีงบฯ {fy}
                  </option>
                ))}
              </select>
              <ChevronDown
                aria-hidden="true"
                className="w-3.5 h-3.5 text-white/90 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2"
              />
            </label>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดถนอมสายตา'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/18 hover:bg-white/28 border border-white/25 text-xs font-bold text-white transition"
            >
              {isDark ? (
                <Sun className="w-3.5 h-3.5 text-[#F6DE51]" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-[#F5F0BB]" />
              )}
              <span className="hidden sm:inline">{isDark ? 'โหมดสว่าง' : 'โหมดถนอมสายตา'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">
          <Outlet />
        </main>

        <footer className="px-6 py-3 text-center text-xs text-[var(--muted)] border-t border-[var(--border)] no-print">
          {systemName} (Commite App) · {orgName} · พ.ศ. {yearBuddhist}
        </footer>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--surface)]/95 backdrop-blur-md border-t border-[var(--border)] px-2 py-1.5 flex items-center justify-around no-print">
        {flatLeaves.slice(0, 5).map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.id}
              to={item.to}
              className={({ isActive }) =>
                `flex flex-col items-center gap-0.5 px-2 py-1 rounded-xl text-[10px] font-bold transition ${
                  isActive
                    ? 'text-[var(--brand-1)]'
                    : 'text-[var(--muted)]'
                }`
              }
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-[60px]">{item.shortLabel}</span>
            </NavLink>
          );
        })}
      </nav>

      {/* Global Cross-Page Person & Project Profile Modals */}
      <PersonProfileModal />
      <ProjectProfileModal
        onEditProject={(projectId) => {
          setActiveProjectProfileId(null);
          navigate(`/projects?edit=${encodeURIComponent(projectId)}`);
        }}
      />
    </div>
  );
}
