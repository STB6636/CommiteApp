import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ExternalLink,
  Info,
  RefreshCw,
  Shield,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { BmaFlipLoader } from '@/components/common/BmaFlipLoader';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import { SectionBar } from '@/components/common/SectionBar';
import { StatCard } from '@/components/common/StatCard';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { createPortalClient, PORTAL_APP_CODE, PORTAL_HOME_URL } from '@/lib/portalClient';
import { supabase } from '@/lib/supabaseClient';
import { portalDirectoryService } from '@/services/portalDirectoryService';
import { toast } from '@/stores/useToastStore';
import type { PortalAdminScope, PortalPersonnelDirectoryRow } from '@/types/sso.types';
import { formatFullName, nv, nvJoin } from '@/utils/formatters';

interface RawAuthorizedUser {
  id?: string;
  permission_id?: string;
  user_id?: string;
  username?: string;
  email?: string | null;
  full_name?: string | null;
  role?: string | null;
  core_role?: string | null;
  role_code?: string | null;
  role_name_th?: string | null;
  hierarchy_level?: number | null;
  status?: string | null;
  is_active?: boolean | null;
  is_allowed?: boolean | null;
  personnel_id?: string | null;
  position_name?: string | null;
  position_level_name?: string | null;
  office_name?: string | null;
  department_name?: string | null;
  division_name?: string | null;
  scope_level_no?: number | null;
  scope_org_unit_id?: string | null;
  scope_org_unit_name?: string | null;
  admin_scope?: PortalAdminScope | null;
  personnel?: {
    id?: string;
    full_name?: string | null;
    prefix_name?: string | null;
    first_name?: string | null;
    last_name?: string | null;
    position_name?: string | null;
    position_level_name?: string | null;
    office_name?: string | null;
    department_name?: string | null;
    division_name?: string | null;
  } | null;
}

interface AuthorizedUserRow {
  id: string;
  username: string;
  email: string;
  fullName: string;
  position: string;
  unit: string;
  roleTier: 'SuperAdmin' | 'Admin' | 'User';
  roleLabel: string;
  roleCode: string;
  scopeLabel: string;
  scopeOrg: string;
  statusLabel: string;
  isActive: boolean;
}

function resolveRoleTier(u: RawAuthorizedUser): 'SuperAdmin' | 'Admin' | 'User' {
  const code = String(u.role_code || u.role || u.core_role || '').toUpperCase();
  const lvl = Number(u.hierarchy_level ?? 0);
  if (code === 'SUPERADMIN' || code === 'APP_ADMIN' || lvl >= 90) return 'SuperAdmin';
  if (code === 'ADMIN' || code === 'COMMITTEE_ADMIN' || lvl >= 50) return 'Admin';
  return 'User';
}

function normalizeAuthorizedUsers(
  rawList: RawAuthorizedUser[],
  personnelMap: Map<string, PortalPersonnelDirectoryRow>,
  personnelByName: Map<string, PortalPersonnelDirectoryRow>
): AuthorizedUserRow[] {
  return rawList.map((u, idx) => {
    const pid = String(u.personnel_id || u.personnel?.id || '').trim();
    const rawNameKey = nv(u.full_name).toLowerCase();
    const matched =
      (pid ? personnelMap.get(pid) : undefined) ??
      (rawNameKey ? personnelByName.get(rawNameKey) : undefined);
    const p = u.personnel;

    const fullName =
      nv(u.full_name) ||
      nv(p?.full_name) ||
      formatFullName(p) ||
      (matched ? formatFullName(matched) : '') ||
      nv(u.username) ||
      '-';

    const position =
      nvJoin([u.position_name ?? p?.position_name ?? matched?.position_name, u.position_level_name ?? p?.position_level_name ?? matched?.position_level_name]) ||
      '-';

    const unit =
      nvJoin(
        [
          u.office_name ?? p?.office_name ?? matched?.office_name,
          u.department_name ?? p?.department_name ?? matched?.department_name,
          u.division_name ?? p?.division_name ?? matched?.division_name,
        ],
        ' › '
      ) || '-';

    const roleTier = resolveRoleTier(u);
    const roleLabel =
      nv(u.role_name_th) ||
      (roleTier === 'SuperAdmin' ? 'ผู้ดูแลระบบสูงสุด' : roleTier === 'Admin' ? 'ผู้ดูแลระบบ' : 'ผู้ใช้งานทั่วไป');

    let scopeLabel = 'สังกัดของตนเอง';
    let scopeOrg = unit !== '-' ? unit : '';
    if (roleTier === 'SuperAdmin') {
      scopeLabel = 'ทุกสังกัด';
      scopeOrg = 'ทั้งหน่วยงาน';
    } else if (roleTier === 'Admin') {
      const scopeLevel = u.scope_level_no ?? u.admin_scope?.scope_level_no ?? null;
      const scopeOrgName = u.scope_org_unit_name ?? u.admin_scope?.org_unit_name ?? null;
      if (scopeLevel === 2) {
        scopeLabel = 'สำนักงาน/กอง (Lv2)';
        scopeOrg = nv(scopeOrgName) || nv(u.office_name ?? matched?.office_name) || '-';
      } else if (scopeLevel === 3) {
        scopeLabel = 'ส่วน/ฝ่าย (Lv3)';
        scopeOrg = nv(scopeOrgName) || nv(u.department_name ?? matched?.department_name) || '-';
      } else {
        scopeLabel = 'ยังไม่กำหนดขอบเขต';
        scopeOrg = '-';
      }
    }

    const rawStatus = String(u.status || '').toUpperCase();
    const isActive =
      u.is_active === false || u.is_allowed === false
        ? false
        : rawStatus
          ? rawStatus === 'ACTIVE' || rawStatus === 'ใช้งาน'
          : true;
    const statusLabel = isActive
      ? 'ใช้งาน'
      : rawStatus === 'SUSPENDED' || rawStatus === 'LOCKED'
        ? 'ระงับชั่วคราว'
        : 'ปิดใช้งาน';

    return {
      id: String(u.permission_id || u.id || u.user_id || u.username || `u-${idx}`),
      username: nv(u.username) || nv(u.email) || '-',
      email: nv(u.email),
      fullName,
      position,
      unit,
      roleTier,
      roleLabel,
      roleCode: String(u.role_code || u.role || u.core_role || roleTier),
      scopeLabel,
      scopeOrg,
      statusLabel,
      isActive,
    };
  });
}

async function fetchAuthorizedUsers(): Promise<{
  users: AuthorizedUserRow[];
  sourceError: string | null;
}> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token ?? '';

  let personnelList: PortalPersonnelDirectoryRow[] = [];
  try {
    personnelList = await portalDirectoryService.listPersonnel();
  } catch {
    personnelList = [];
  }
  const personnelMap = new Map(personnelList.map((p) => [p.id, p]));
  const nameCounts = new Map<string, number>();
  for (const p of personnelList) {
    const k = nv(formatFullName(p)).toLowerCase();
    if (k) nameCounts.set(k, (nameCounts.get(k) ?? 0) + 1);
  }
  const personnelByName = new Map<string, PortalPersonnelDirectoryRow>();
  for (const p of personnelList) {
    const k = nv(formatFullName(p)).toLowerCase();
    if (k && nameCounts.get(k) === 1) {
      personnelByName.set(k, p);
    }
  }

  if (!token) {
    return {
      users: [],
      sourceError: 'ไม่พบเซสชัน Portal SSO สำหรับดึงรายชื่อผู้ใช้งานที่ได้รับสิทธิ์',
    };
  }

  try {
    const client = createPortalClient(token);
    const res = (await client.getAuthorizedUsers()) as
      | RawAuthorizedUser[]
      | { data?: RawAuthorizedUser[]; users?: RawAuthorizedUser[]; items?: RawAuthorizedUser[] };
    const list = Array.isArray(res)
      ? res
      : Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res?.users)
          ? res.users
          : Array.isArray(res?.items)
            ? res.items
            : [];
    return {
      users: normalizeAuthorizedUsers(list, personnelMap, personnelByName),
      sourceError: null,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'ไม่สามารถดึงรายชื่อผู้ใช้งานจาก Portal SSO ได้';
    return {
      users: [],
      sourceError: msg,
    };
  }
}

export function AuthorizedUsersPage() {
  const theme = useOptionalTheme();
  const isDark = Boolean(theme?.isDark);
  const [roleFilter, setRoleFilter] = useState<'all' | 'SuperAdmin' | 'Admin' | 'User'>('all');

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['portal', 'authorized_users', PORTAL_APP_CODE],
    queryFn: fetchAuthorizedUsers,
  });

  const allUsers = data?.users ?? [];
  const sourceError = data?.sourceError ?? null;

  const stats = useMemo(() => {
    let superAdmins = 0;
    let admins = 0;
    let regularUsers = 0;
    for (const u of allUsers) {
      if (u.roleTier === 'SuperAdmin') superAdmins += 1;
      else if (u.roleTier === 'Admin') admins += 1;
      else regularUsers += 1;
    }
    return { total: allUsers.length, superAdmins, admins, regularUsers };
  }, [allUsers]);

  const filteredUsers = useMemo(() => {
    if (roleFilter === 'all') return allUsers;
    return allUsers.filter((u) => u.roleTier === roleFilter);
  }, [allUsers, roleFilter]);

  const openPortalUsers = () => {
    if (!PORTAL_HOME_URL) {
      toast.info('ยังไม่ได้ตั้งค่าลิงก์ Portal SSO (VITE_PORTAL_SSO_URL)');
      return;
    }
    const base = PORTAL_HOME_URL.replace(/\/+$/, '');
    window.open(`${base}/#/admin/app-access`, '_blank', 'noopener,noreferrer');
  };

  const columns = useMemo<DataTableColumn<AuthorizedUserRow>[]>(
    () => [
      {
        key: '_no',
        label: 'ที่',
        tw: 'no',
        align: 'center',
        sortable: false,
        render: (_row, idx) => <span className="text-xs text-[var(--muted)]">{idx + 1}</span>,
      },
      {
        key: 'username',
        label: 'ชื่อผู้ใช้งาน',
        tw: 'user',
        render: (row) => (
          <div className="min-w-0">
            <div className="font-bold text-[var(--brand-1)] break-words">{row.username}</div>
            {row.email && row.email !== row.username && (
              <div className="text-[11px] text-[var(--muted)] truncate">{row.email}</div>
            )}
          </div>
        ),
      },
      {
        key: 'fullName',
        label: 'ชื่อ-นามสกุล / ตำแหน่ง',
        tw: 'name',
        searchValue: (r) => `${r.fullName} ${r.position}`,
        render: (row) => (
          <div className="min-w-0">
            <div className="font-semibold text-[var(--text)] break-words">{row.fullName}</div>
            <div className="text-[11px] text-[var(--muted)] break-words">{row.position}</div>
          </div>
        ),
      },
      {
        key: 'unit',
        label: 'สังกัด',
        tw: 'unit',
        render: (row) => <span className="text-xs text-[var(--muted)] break-words">{row.unit}</span>,
      },
      {
        key: 'roleTier',
        label: 'สิทธิ์การใช้งาน',
        tw: 'role',
        sortValue: (r) => (r.roleTier === 'SuperAdmin' ? 0 : r.roleTier === 'Admin' ? 1 : 2),
        render: (row) => {
          const style =
            row.roleTier === 'SuperAdmin'
              ? { backgroundColor: isDark ? 'rgba(139, 92, 246, 0.28)' : '#EDE9FE', color: isDark ? '#DDD6FE' : '#6D28D9' }
              : row.roleTier === 'Admin'
                ? { backgroundColor: isDark ? 'rgba(234, 88, 12, 0.28)' : '#FFEDD5', color: isDark ? '#FDBA74' : '#C2410C' }
                : { backgroundColor: isDark ? 'rgba(59, 130, 246, 0.24)' : '#DBEAFE', color: isDark ? '#93C5FD' : '#1D4ED8' };
          return (
            <span
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap"
              style={style}
            >
              <Shield className="w-3 h-3" />
              {row.roleLabel}
            </span>
          );
        },
      },
      {
        key: 'scopeLabel',
        label: 'ขอบเขตข้อมูล',
        tw: 'scope',
        searchValue: (r) => `${r.scopeLabel} ${r.scopeOrg}`,
        render: (row) => (
          <div className="min-w-0">
            <span
              className="inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] font-bold"
              style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
            >
              {row.scopeLabel}
            </span>
            {row.scopeOrg && row.scopeOrg !== '-' && (
              <div className="text-[11px] text-[var(--muted)] mt-0.5 break-words">{row.scopeOrg}</div>
            )}
          </div>
        ),
      },
      {
        key: 'statusLabel',
        label: 'สถานะ',
        tw: 'status',
        align: 'center',
        render: (row) => (
          <span
            className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap"
            style={
              row.isActive
                ? { backgroundColor: isDark ? 'rgba(34, 197, 94, 0.22)' : '#DCFCE7', color: isDark ? '#86EFAC' : '#15803D' }
                : { backgroundColor: isDark ? 'rgba(239, 68, 68, 0.22)' : '#FEE2E2', color: isDark ? '#FCA5A5' : '#DC2626' }
            }
          >
            {row.statusLabel}
          </span>
        ),
      },
    ],
    [isDark]
  );

  if (isLoading) {
    return <BmaFlipLoader mode="page" message="กำลังโหลดรายชื่อผู้ใช้งานที่ได้รับสิทธิ์..." />;
  }

  return (
    <div className="space-y-4">
      <SectionBar
        title="บัญชีผู้ใช้งานที่ได้รับสิทธิ์"
        subtitle={`รายชื่อผู้ใช้งานที่ได้รับสิทธิ์เข้าถึงระบบคณะกรรมการ (${PORTAL_APP_CODE}) จาก Portal SSO`}
        icon={ShieldCheck}
        right={
          <>
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              className="bma-btn-outline !py-2 !text-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
              รีเฟรช
            </button>
            <button
              type="button"
              onClick={openPortalUsers}
              className="bma-btn-primary !py-2 !text-xs"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              จัดการสิทธิ์ที่ Portal SSO
            </button>
          </>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <StatCard title="ผู้ใช้งานทั้งหมด" value={stats.total} icon={Users} gradientIndex={0} subtitle="บัญชี" />
        <StatCard title="SuperAdmin" value={stats.superAdmins} icon={ShieldCheck} gradientIndex={6} subtitle="ทุกสังกัด" />
        <StatCard title="Admin" value={stats.admins} icon={Shield} gradientIndex={1} subtitle="ตามขอบเขตสังกัด" />
        <StatCard title="ผู้ใช้งานทั่วไป" value={stats.regularUsers} icon={UserCheck} gradientIndex={4} subtitle="บัญชี" />
      </div>

      <div
        className="bma-card p-3.5 flex flex-wrap items-start gap-2.5 text-xs text-[var(--muted)] leading-relaxed"
        style={{ borderLeft: '4px solid var(--brand-2)' }}
      >
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-[var(--brand-1)]" />
        <div className="flex-1 min-w-0">
          <strong className="text-[var(--brand-1)]">การบริหารบัญชีแบบศูนย์กลาง (Portal SSO) :</strong>{' '}
          หน้านี้แสดงรายชื่อผู้ใช้งานที่ได้รับสิทธิ์เข้าถึงระบบคณะกรรมการแบบอ่านอย่างเดียว หากต้องการเพิ่ม/ลบบัญชี เปลี่ยนรหัสผ่าน หรือกำหนดขอบเขต Admin (Lv2 / Lv3) กรุณาดำเนินการที่ปุ่ม{' '}
          <strong>"จัดการสิทธิ์ที่ Portal SSO"</strong>
        </div>
      </div>

      {sourceError && (
        <div
          className="bma-card p-4 text-xs flex items-center justify-between gap-3"
          style={{
            backgroundColor: isDark ? 'rgba(239, 68, 68, 0.14)' : '#FEF2F2',
            borderColor: isDark ? 'rgba(239, 68, 68, 0.35)' : '#FECACA',
            color: isDark ? '#FCA5A5' : '#B91C1C',
          }}
        >
          <span>ไม่สามารถดึงรายชื่อจาก Portal SSO API ได้: {sourceError}</span>
          <button type="button" onClick={() => refetch()} className="bma-btn-outline !py-1 !px-2.5 !text-xs shrink-0">
            ลองใหม่
          </button>
        </div>
      )}

      <DataTable
        columns={columns}
        rows={filteredUsers}
        rowKey={(row) => row.id}
        defaultPageSize={15}
        searchPlaceholder="ค้นหา ชื่อผู้ใช้งาน / ชื่อ-นามสกุล / สังกัด..."
        emptyMessage="ไม่พบผู้ใช้งานที่ได้รับสิทธิ์ในระบบนี้"
        minWidth="860px"
        toolbarRight={
          <select
            aria-label="กรองตามสิทธิ์การใช้งาน"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'all' | 'SuperAdmin' | 'Admin' | 'User')}
            className="bma-input !w-auto !py-1.5 !text-xs"
          >
            <option value="all">ทุกสิทธิ์ ({stats.total})</option>
            <option value="SuperAdmin">SuperAdmin ({stats.superAdmins})</option>
            <option value="Admin">Admin ({stats.admins})</option>
            <option value="User">ผู้ใช้งานทั่วไป ({stats.regularUsers})</option>
          </select>
        }
      />
    </div>
  );
}

export default AuthorizedUsersPage;
