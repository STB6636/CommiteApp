import { Link } from 'react-router-dom';
import {
  useAuthStore,
  getCommiteRoleLabel,
  getAdminScopeSummary,
} from '@/stores/useAuthStore';
import { SUPABASE_SCHEMA } from '@/lib/supabaseClient';
import { PORTAL_APP_CODE } from '@/lib/portalClient';

export function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const personnel = useAuthStore((s) => s.personnel);
  const appPermission = useAuthStore((s) => s.appPermission);

  const displayName =
    personnel?.full_name ||
    [personnel?.prefix_name, personnel?.first_name, personnel?.last_name]
      .filter(Boolean)
      .join(' ')
      .trim() ||
    user?.username ||
    'ผู้ใช้งาน';
  const roleLabel = getCommiteRoleLabel(user, appPermission);
  const orgLabel = personnel?.department_name || personnel?.office_name || 'Portal SSO-VR';
  const scopeInfo = getAdminScopeSummary(user, appPermission, orgLabel);

  return (
    <div className="space-y-6">
      {/* Connected Banner */}
      <div className="bma-card p-5 sm:p-6 bg-gradient-to-r from-[#0A342C] via-[#115E59] to-[#0F766E] text-white border-0">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 border border-[#F6DE51]/40 text-xs font-bold text-[#F6DE51]">
              <i className="fa-solid fa-circle-check" />
              <span>เชื่อมต่อ Portal SSO-VR สำเร็จ · Ready for Schema ({SUPABASE_SCHEMA})</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold">
              สวัสดี, {displayName}
            </h2>
            <p className="text-xs sm:text-sm text-teal-100/90">
              สิทธิ์การใช้งาน: <strong>{roleLabel}</strong> · {scopeInfo.levelLabel} ({scopeInfo.orgName})
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/personnel"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F6DE51] hover:bg-amber-300 text-[#0A342C] font-extrabold text-xs shadow-md transition"
            >
              <i className="fa-solid fa-address-book" />
              <span>ทดสอบรายชื่อบุคลากร Portal SSO</span>
            </Link>
          </div>
        </div>
      </div>

      {/* KPI Scaffold Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="stat-card" style={{ backgroundImage: 'linear-gradient(135deg, #0D5E58 0%, #14B8A6 100%)' }}>
          <div className="deco-1" />
          <div className="deco-2" />
          <div className="stat-content flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-teal-100">App Code</p>
              <p className="text-lg font-extrabold mt-1 font-mono">{PORTAL_APP_CODE}</p>
              <p className="text-[11px] text-teal-100/80 mt-0.5">Portal SSO Sub-Webapp</p>
            </div>
            <div className="stat-icon-box">
              <i className="fa-solid fa-id-badge" />
            </div>
          </div>
        </div>

        <div className="stat-card" style={{ backgroundImage: 'linear-gradient(135deg, #0369A1 0%, #0EA5E9 100%)' }}>
          <div className="deco-1" />
          <div className="deco-2" />
          <div className="stat-content flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-sky-100">Database Schema</p>
              <p className="text-lg font-extrabold mt-1 font-mono">{SUPABASE_SCHEMA}</p>
              <p className="text-[11px] text-sky-100/80 mt-0.5">พร้อมรับตารางคณะกรรมการ</p>
            </div>
            <div className="stat-icon-box">
              <i className="fa-solid fa-database" />
            </div>
          </div>
        </div>

        <div className="stat-card" style={{ backgroundImage: 'linear-gradient(135deg, #047857 0%, #10B981 100%)' }}>
          <div className="deco-1" />
          <div className="deco-2" />
          <div className="stat-content flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-emerald-100">สังกัดระดับกอง/สำนักงาน</p>
              <p className="text-sm font-extrabold mt-1 truncate max-w-[160px]">
                {personnel?.office_name || '-'}
              </p>
              <p className="text-[11px] text-emerald-100/80 mt-0.5">Lv2 Scope</p>
            </div>
            <div className="stat-icon-box">
              <i className="fa-solid fa-building" />
            </div>
          </div>
        </div>

        <div className="stat-card" style={{ backgroundImage: 'linear-gradient(135deg, #B45309 0%, #F59E0B 100%)' }}>
          <div className="deco-1" />
          <div className="deco-2" />
          <div className="stat-content flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-amber-100">สังกัดระดับส่วน/ฝ่าย</p>
              <p className="text-sm font-extrabold mt-1 truncate max-w-[160px]">
                {personnel?.department_name || '-'}
              </p>
              <p className="text-[11px] text-amber-100/80 mt-0.5">Lv3 Scope</p>
            </div>
            <div className="stat-icon-box">
              <i className="fa-solid fa-sitemap" />
            </div>
          </div>
        </div>
      </div>

      {/* Architecture Readiness Card */}
      <div className="bma-card p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-500/15 text-[#0F766E] dark:text-teal-300 flex items-center justify-center">
            <i className="fa-solid fa-cubes text-lg" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-slate-800 dark:text-white">
              โครงสร้างพื้นฐาน Commite App พร้อมพัฒนาต่อยอด
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              ยืนยันตัวตนผ่าน Portal SSO-VR, เชื่อมต่อโครงสร้างหน่วยงาน/บุคลากรกลาง และแยก Schema ฐานข้อมูลเรียบร้อย
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="bma-info-box p-4 space-y-1">
            <p className="font-extrabold text-[#0F766E] dark:text-teal-300">
              <i className="fa-solid fa-shield-halved mr-1.5" />
              Portal-Only SSO Guard
            </p>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              เก็บเซสชันใน <code>sessionStorage</code> แยกต่อแท็บ ป้องกันการเข้าผ่านลิงก์โดยตรงและรองรับ One-Time Token Exchange
            </p>
          </div>
          <div className="bma-info-box p-4 space-y-1">
            <p className="font-extrabold text-[#0F766E] dark:text-teal-300">
              <i className="fa-solid fa-users-gear mr-1.5" />
              Portal Personnel Directory
            </p>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              ดึงข้อมูล <code>public.org_units</code> และ <code>public.v_personnel_directory</code> สำหรับคัดเลือกกรรมการและคำนวณภาระงาน
            </p>
          </div>
          <div className="bma-info-box p-4 space-y-1">
            <p className="font-extrabold text-[#0F766E] dark:text-teal-300">
              <i className="fa-solid fa-layer-group mr-1.5" />
              Dual-Host SPA Ready
            </p>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              รองรับทั้ง Cloudflare Pages (BrowserRouter) และ GitHub Pages (HashRouter) พร้อมโหมดถนอมสายตา
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
