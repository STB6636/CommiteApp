import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDownAZ,
  Download,
  ExternalLink,
  Info,
  ListOrdered,
  Network,
  OctagonAlert,
  Printer,
  RefreshCw,
  Sparkles,
  Table as TableIcon,
  Users,
} from 'lucide-react';
import { BmaFlipLoader } from '@/components/common/BmaFlipLoader';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import { FyNoteBanner } from '@/components/common/FyNoteBanner';
import {
  GroupTree,
  type GroupTreeColumn,
  type GroupTreeDepth,
} from '@/components/common/GroupTree';
import { SectionBar } from '@/components/common/SectionBar';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { PORTAL_HOME_URL } from '@/lib/portalClient';
import { QUERY_KEYS } from '@/lib/queryClient';
import { personnelScoreService, type ScoredPersonnelRow } from '@/services/personnelScoreService';
import { portalDirectoryService } from '@/services/portalDirectoryService';
import {
  isCommiteAdminOrAbove,
  isCommiteSuperAdmin,
  resolveEffectiveCommiteAdminScope,
  useAuthStore,
} from '@/stores/useAuthStore';
import { toast } from '@/stores/useToastStore';
import { useUiStore } from '@/stores/useUiStore';
import { isOutStatus } from '@/utils/committeeRules';
import { fyLabel, fyShort } from '@/utils/fiscalYear';
import {
  formatFullName,
  normalizeCommitteeDisplayName,
  nv,
  nvJoin,
} from '@/utils/formatters';
import { toIsoDate } from '@/utils/thaiDate';

const PSN_VIEW_KEY = 'stb_psnview';
const PSN_DEPTH_KEY = 'stb_psndepth';
const PSN_SORT_KEY = 'stb_psnsort';
const PSN_STATUS_KEY = 'stb_psnstatus';

type PersonnelViewMode = 'group' | 'table';
type PersonnelSortMode = 'score' | 'name';
type PersonnelStatusFilter = 'all' | 'free' | 'lock';

function readStoredView(): PersonnelViewMode {
  try {
    if (typeof window === 'undefined') return 'group';
    return window.localStorage.getItem(PSN_VIEW_KEY) === 'table' ? 'table' : 'group';
  } catch {
    return 'group';
  }
}

function readStoredDepth(): GroupTreeDepth {
  try {
    if (typeof window === 'undefined') return 2;
    return window.localStorage.getItem(PSN_DEPTH_KEY) === '3' ? 3 : 2;
  } catch {
    return 2;
  }
}

function readStoredSortMode(): PersonnelSortMode {
  try {
    if (typeof window === 'undefined') return 'score';
    return window.localStorage.getItem(PSN_SORT_KEY) === 'name' ? 'name' : 'score';
  } catch {
    return 'score';
  }
}

function readStoredStatusFilter(): PersonnelStatusFilter {
  try {
    if (typeof window === 'undefined') return 'all';
    const val = window.localStorage.getItem(PSN_STATUS_KEY);
    if (val === 'free' || val === 'lock') return val;
    return 'all';
  } catch {
    return 'all';
  }
}

function sortRankingRows(a: ScoredPersonnelRow, b: ScoredPersonnelRow): number {
  if (a.score !== b.score) return a.score - b.score;
  const nameA = nv(a.first_name) || formatFullName(a);
  const nameB = nv(b.first_name) || formatFullName(b);
  return nameA.localeCompare(nameB, 'th');
}

function sortByThaiFirstName(a: ScoredPersonnelRow, b: ScoredPersonnelRow): number {
  const nameA = nv(a.first_name) || formatFullName(a);
  const nameB = nv(b.first_name) || formatFullName(b);
  return nameA.localeCompare(nameB, 'th');
}

function renderStatusBadge(statusName: string | null, isDark: boolean) {
  const label = nv(statusName) || 'ปฏิบัติงาน';
  const isOut = isOutStatus(statusName);
  return (
    <span
      className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap"
      style={
        isOut
          ? {
              backgroundColor: isDark ? 'rgba(239, 68, 68, 0.22)' : 'rgba(220, 38, 38, 0.14)',
              color: isDark ? '#FCA5A5' : '#DC2626',
            }
          : {
              backgroundColor: isDark ? 'rgba(14, 165, 233, 0.2)' : 'rgba(2, 132, 199, 0.12)',
              color: isDark ? '#7DD3FC' : '#0369A1',
            }
      }
    >
      {label}
    </span>
  );
}

function renderPersonNameCell(p: ScoredPersonnelRow, isDark: boolean) {
  const fullName = formatFullName(p);
  const lastCtypeDisplay = p.lastServe
    ? normalizeCommitteeDisplayName(p.lastServe.lastCtype)
    : '';
  const lastSeqLabel = p.lastServe?.lastFySeqLabel || '';
  const isOut = p.isOut || isOutStatus(p.status_name);
  const neverServed = !isOut && Number(p.jobs || 0) === 0;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className="font-semibold hover:underline break-words"
          style={{ color: 'var(--brand-1)' }}
        >
          {fullName}
        </span>

        {p.isLocked && (
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold"
            style={{
              backgroundColor: isDark ? 'rgba(239, 68, 68, 0.22)' : 'rgba(220, 38, 38, 0.12)',
              color: isDark ? '#FCA5A5' : '#DC2626',
            }}
            title={
              p.lastServe
                ? `เคยเป็น${lastCtypeDisplay} ในโครงการลำดับที่ ${lastSeqLabel}`
                : 'ติดเงื่อนไขเว้นโครงการ'
            }
          >
            <OctagonAlert className="w-3 h-3 shrink-0" />
            <span>ติดเงื่อนไขเว้นโครงการ</span>
          </span>
        )}

        {neverServed && (
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold"
            style={{
              backgroundColor: isDark ? 'rgba(132, 204, 22, 0.2)' : 'rgba(132, 204, 22, 0.2)',
              color: isDark ? '#BEF264' : '#4D7C0F',
            }}
          >
            <Sparkles className="w-3 h-3 shrink-0" />
            <span>ยังไม่เคยแต่งตั้ง</span>
          </span>
        )}
      </div>

      {p.isLocked && p.lastServe && (
        <div className="text-[10.5px] text-[var(--muted)] mt-0.5 break-words">
          ล่าสุด : {lastCtypeDisplay} · โครงการ {lastSeqLabel}
        </div>
      )}
    </div>
  );
}

export function PersonnelDirectoryPage() {
  const theme = useOptionalTheme();
  const isDark = Boolean(theme?.isDark);

  const user = useAuthStore((s) => s.user);
  const myPersonnel = useAuthStore((s) => s.personnel);
  const appPermission = useAuthStore((s) => s.appPermission);

  const isAdmin = isCommiteAdminOrAbove(user, appPermission);

  const selectedFY = useUiStore((s) => s.selectedFY);
  const setAvailableFYs = useUiStore((s) => s.setAvailableFYs);
  const setActivePersonProfileId = useUiStore((s) => s.setActivePersonProfileId);

  const [viewMode, setViewMode] = useState<PersonnelViewMode>(() => readStoredView());
  const [depth, setDepth] = useState<GroupTreeDepth>(() => readStoredDepth());
  const [sortMode, setSortMode] = useState<PersonnelSortMode>(() => readStoredSortMode());
  const [statusFilter, setStatusFilter] = useState<PersonnelStatusFilter>(() =>
    readStoredStatusFilter()
  );
  const [exporting, setExporting] = useState(false);

  const handleViewChange = (next: PersonnelViewMode) => {
    setViewMode(next);
    try {
      window.localStorage.setItem(PSN_VIEW_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  const handleDepthChange = (next: GroupTreeDepth) => {
    setDepth(next);
    try {
      window.localStorage.setItem(PSN_DEPTH_KEY, String(next));
    } catch {
      // ignore storage errors
    }
  };

  const handleSortModeChange = (next: PersonnelSortMode) => {
    setSortMode(next);
    try {
      window.localStorage.setItem(PSN_SORT_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  const handleStatusFilterChange = (next: PersonnelStatusFilter) => {
    setStatusFilter(next);
    try {
      window.localStorage.setItem(PSN_STATUS_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  const {
    data: scoreResult,
    isLoading: scoresLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: [...QUERY_KEYS.committeeScores, 'personnel-directory', selectedFY],
    queryFn: () => personnelScoreService.getScoredPersonnel(selectedFY),
  });

  const { data: orgUnits = [] } = useQuery({
    queryKey: QUERY_KEYS.portalOrgUnits,
    queryFn: () => portalDirectoryService.listOrgUnits(),
  });

  useEffect(() => {
    if (scoreResult?.availableFYs && scoreResult.availableFYs.length > 0) {
      setAvailableFYs(scoreResult.availableFYs);
    }
  }, [scoreResult?.availableFYs, setAvailableFYs]);

  const { officeOrder, departmentOrder, divisionOrder } = useMemo(() => {
    const office: Record<string, number> = {};
    const dept: Record<string, number> = {};
    const div: Record<string, number> = {};
    for (const u of orgUnits) {
      if (!u.name_th) continue;
      const ord = Number(u.sort_order ?? 9999);
      if (u.level_no === 2 && office[u.name_th] === undefined) office[u.name_th] = ord;
      else if (u.level_no === 3 && dept[u.name_th] === undefined) dept[u.name_th] = ord;
      else if (u.level_no === 4 && div[u.name_th] === undefined) div[u.name_th] = ord;
    }
    return { officeOrder: office, departmentOrder: dept, divisionOrder: div };
  }, [orgUnits]);

  const scopedPersonnel = useMemo<ScoredPersonnelRow[]>(() => {
    const allRows = scoreResult?.rows ?? [];
    const isSuper = isCommiteSuperAdmin(user, appPermission);
    const effScope = resolveEffectiveCommiteAdminScope(user, appPermission);

    return allRows.filter((p) => {
      if (isSuper) return true;
      if (isAdmin) {
        if (effScope?.scope_level_no === 2 && effScope.org_unit_id) {
          return p.office_id === effScope.org_unit_id;
        }
        if (effScope?.scope_level_no === 3 && effScope.org_unit_id) {
          return p.department_id === effScope.org_unit_id;
        }
        if (myPersonnel?.department_id) {
          return p.department_id === myPersonnel.department_id;
        }
        return false;
      }
      if (myPersonnel?.department_id) {
        return p.department_id === myPersonnel.department_id;
      }
      return Boolean(myPersonnel?.id && p.id === myPersonnel.id);
    });
  }, [scoreResult?.rows, user, appPermission, isAdmin, myPersonnel?.department_id, myPersonnel?.id]);

  const lockCount = useMemo(
    () =>
      scopedPersonnel.filter((p) => !p.isOut && !isOutStatus(p.status_name) && p.isLocked).length,
    [scopedPersonnel]
  );

  const activeComparator = sortMode === 'score' ? sortRankingRows : sortByThaiFirstName;

  const filteredRows = useMemo<ScoredPersonnelRow[]>(() => {
    const filtered = scopedPersonnel.filter((p) => {
      const isOut = p.isOut || isOutStatus(p.status_name);
      if (statusFilter === 'free') return !isOut && !p.isLocked;
      if (statusFilter === 'lock') return !isOut && p.isLocked;
      return true;
    });
    return [...filtered].sort(activeComparator);
  }, [scopedPersonnel, statusFilter, activeComparator]);

  const handleExportExcel = async () => {
    if (filteredRows.length === 0) {
      toast.warning('ไม่มีข้อมูลบุคลากรสำหรับส่งออก');
      return;
    }

    setExporting(true);
    try {
      const excelModule = await import('exceljs');
      const ExcelJS =
        'Workbook' in excelModule && typeof excelModule.Workbook === 'function'
          ? excelModule
          : (excelModule.default as typeof excelModule);
      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'Commite App';
      workbook.created = new Date();

      const sheet = workbook.addWorksheet('บุคลากร');
      const fyTag = fyShort(selectedFY);

      sheet.columns = [
        { header: 'คำนำหน้า', key: 'prefix', width: 12 },
        { header: 'ชื่อ', key: 'firstName', width: 18 },
        { header: 'นามสกุล', key: 'lastName', width: 20 },
        { header: 'ประเภทบุคลากร', key: 'posType', width: 20 },
        { header: 'ตำแหน่ง', key: 'position', width: 26 },
        { header: 'ระดับ', key: 'level', width: 18 },
        { header: 'สำนัก', key: 'bureau', width: 24 },
        { header: 'สำนักงาน/กอง', key: 'office', width: 24 },
        { header: 'ส่วน/ฝ่าย', key: 'department', width: 24 },
        { header: 'กลุ่มงาน', key: 'division', width: 22 },
        { header: 'สถานะ', key: 'status', width: 14 },
        { header: `จำนวนแต่งตั้ง (${fyTag})`, key: 'jobs', width: 18 },
        { header: `คะแนน (${fyTag})`, key: 'score', width: 16 },
      ];

      const headerRow = sheet.getRow(1);
      headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      headerRow.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFB56545' },
      };
      headerRow.alignment = { vertical: 'middle', horizontal: 'center' };
      headerRow.height = 24;

      for (const p of filteredRows) {
        sheet.addRow({
          prefix: nv(p.prefix_name),
          firstName: nv(p.first_name),
          lastName: nv(p.last_name),
          posType: nv(p.position_type_name) || nv(p.employment_type_name),
          position: nv(p.position_name),
          level: nv(p.position_level_name),
          bureau: nv(p.bureau_name),
          office: nv(p.office_name),
          department: nv(p.department_name),
          division: nv(p.division_name),
          status: nv(p.status_name) || 'ปฏิบัติงาน',
          jobs: Number(p.jobs || 0),
          score: Number(p.score || 0),
        });
      }

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const dateStamp = toIsoDate(new Date()) || new Date().toISOString().slice(0, 10);
      const link = document.createElement('a');
      link.href = url;
      link.download = `ข้อมูลบุคลากร_${dateStamp}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      toast.success(`ส่งออกข้อมูลบุคลากร ${filteredRows.length.toLocaleString('th-TH')} รายการแล้ว`);
    } catch (err) {
      toast.error(
        `ไม่สามารถส่งออกไฟล์ Excel ได้: ${err instanceof Error ? err.message : 'Unknown error'}`
      );
    } finally {
      setExporting(false);
    }
  };

  const groupColumns = useMemo<GroupTreeColumn<ScoredPersonnelRow>[]>(() => {
    const cols: GroupTreeColumn<ScoredPersonnelRow>[] = [
      {
        key: 'rank',
        label: sortMode === 'score' ? 'ลำดับ' : 'ที่',
        tw: sortMode === 'score' ? 'rank' : 'no',
        align: 'center',
        render: (_row, idx) => {
          if (sortMode === 'score') {
            const isTop3 = idx < 3;
            return (
              <span
                className="inline-flex items-center justify-center min-w-[26px] px-2 py-0.5 rounded-full text-xs font-extrabold"
                style={
                  isTop3
                    ? { backgroundColor: '#F59E0B', color: '#3E2600' }
                    : { backgroundColor: 'var(--surface2)', color: 'var(--muted)' }
                }
              >
                {idx + 1}
              </span>
            );
          }
          return <span className="text-xs text-[var(--muted)]">{idx + 1}</span>;
        },
      },
      {
        key: 'full_name',
        label: 'ชื่อ-นามสกุล',
        tw: 'name',
        render: (p) => renderPersonNameCell(p, isDark),
      },
      {
        key: 'position',
        label: 'ตำแหน่ง / ระดับ',
        tw: 'position',
        render: (p) => (
          <span className="text-xs text-[var(--muted)] break-words">
            {nvJoin([p.position_name, p.position_level_name], ' ') || '-'}
          </span>
        ),
      },
    ];

    if (depth < 3) {
      cols.push({
        key: 'division_name',
        label: 'กลุ่มงาน',
        tw: 'klum',
        render: (p) => (
          <span className="text-xs text-[var(--muted)] break-words">
            {nv(p.division_name) || '-'}
          </span>
        ),
      });
    }

    cols.push(
      {
        key: 'jobs',
        label: 'จำนวนแต่งตั้ง',
        tw: 'jobs',
        align: 'center',
        render: (p) => (
          <span className="text-xs font-semibold text-[var(--text)]">
            {(p.jobs || 0).toLocaleString('th-TH')} ครั้ง
          </span>
        ),
      },
      {
        key: 'score',
        label: 'คะแนนรวม',
        tw: 'score',
        align: 'center',
        render: (p) => (
          <span
            className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[13px] font-extrabold text-white"
            style={{ backgroundColor: 'var(--brand-2)' }}
          >
            {(p.score || 0).toLocaleString('th-TH')}
          </span>
        ),
      },
      {
        key: 'status_name',
        label: 'สถานะ',
        tw: 'status',
        align: 'center',
        render: (p) => renderStatusBadge(p.status_name, isDark),
      }
    );

    return cols;
  }, [depth, isDark, sortMode]);

  const tableColumns = useMemo<DataTableColumn<ScoredPersonnelRow>[]>(
    () => [
      {
        key: '_no',
        label: sortMode === 'score' ? 'ลำดับ' : '#',
        tw: 'no',
        align: 'center',
        sortable: false,
        render: (_row, idx) => <span className="text-xs text-[var(--muted)]">{idx + 1}</span>,
      },
      {
        key: 'full_name',
        label: 'ชื่อ-นามสกุล',
        tw: 'name',
        sortValue: (p) => formatFullName(p),
        searchValue: (p) => formatFullName(p),
        render: (p) => renderPersonNameCell(p, isDark),
      },
      {
        key: 'position_name',
        label: 'ตำแหน่ง / ระดับ',
        tw: 'position',
        sortValue: (p) => nvJoin([p.position_name, p.position_level_name], ' '),
        searchValue: (p) => nvJoin([p.position_name, p.position_level_name], ' '),
        render: (p) => (
          <span className="text-xs text-[var(--muted)] break-words">
            {nvJoin([p.position_name, p.position_level_name], ' ') || '-'}
          </span>
        ),
      },
      {
        key: 'position_type_name',
        label: 'ประเภทบุคลากร',
        tw: 'posType',
        sortValue: (p) => nv(p.position_type_name) || nv(p.employment_type_name),
        searchValue: (p) => nv(p.position_type_name) || nv(p.employment_type_name),
        render: (p) => {
          const val = nv(p.position_type_name) || nv(p.employment_type_name);
          return val ? (
            <span
              className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold"
              style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
            >
              {val}
            </span>
          ) : (
            <span className="text-xs text-[var(--muted)]">-</span>
          );
        },
      },
      {
        key: 'division_name',
        label: 'กลุ่มงาน',
        tw: 'klum',
        sortValue: (p) => nv(p.division_name),
        searchValue: (p) => nv(p.division_name),
        render: (p) => (
          <span className="text-xs text-[var(--muted)] break-words">
            {nv(p.division_name) || '-'}
          </span>
        ),
      },
      {
        key: 'department_name',
        label: 'ส่วน / ฝ่าย',
        tw: 'fai',
        sortValue: (p) => nv(p.department_name),
        searchValue: (p) => nv(p.department_name),
        render: (p) => (
          <span className="text-xs text-[var(--text)] break-words">
            {nv(p.department_name) || '-'}
          </span>
        ),
      },
      {
        key: 'office_name',
        label: 'สำนักงาน / กอง',
        tw: 'sng',
        sortValue: (p) => nv(p.office_name),
        searchValue: (p) => nv(p.office_name),
        render: (p) => (
          <span className="text-xs text-[var(--muted)] break-words">
            {nv(p.office_name) || '-'}
          </span>
        ),
      },
      {
        key: 'jobs',
        label: 'จำนวนแต่งตั้ง',
        tw: 'jobs',
        align: 'center',
        sortValue: (p) => Number(p.jobs || 0),
        render: (p) => (
          <span className="text-xs font-semibold text-[var(--text)]">
            {(p.jobs || 0).toLocaleString('th-TH')} ครั้ง
          </span>
        ),
      },
      {
        key: 'score',
        label: 'คะแนน',
        tw: 'score',
        align: 'center',
        sortValue: (p) => Number(p.score || 0),
        render: (p) => (
          <span
            className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[13px] font-extrabold text-white"
            style={{ backgroundColor: 'var(--brand-2)' }}
          >
            {(p.score || 0).toLocaleString('th-TH')}
          </span>
        ),
      },
      {
        key: 'status_name',
        label: 'สถานะ',
        tw: 'status',
        align: 'center',
        sortValue: (p) => nv(p.status_name) || 'ปฏิบัติงาน',
        searchValue: (p) => nv(p.status_name) || 'ปฏิบัติงาน',
        render: (p) => renderStatusBadge(p.status_name, isDark),
      },
    ],
    [isDark, sortMode]
  );

  const portalPersonnelUrl = PORTAL_HOME_URL
    ? `${PORTAL_HOME_URL.replace(/\/+$/, '')}/personnel`
    : '';

  if (scoresLoading) {
    return (
      <BmaFlipLoader
        mode="page"
        message="กำลังโหลดรายชื่อและคะแนนบุคลากร..."
        subtitle={fyLabel(selectedFY)}
      />
    );
  }

  return (
    <div className="space-y-4">
      <SectionBar
        title="รายชื่อบุคลากร"
        subtitle="เรียงคะแนนน้อย → มาก เพื่อความโปร่งใสในการคัดเลือกคณะกรรมการ พร้อมทะเบียนบุคลากรจาก Portal SSO-VR"
        icon={Users}
        right={
          <>
            {/* Sort Mode Toggle */}
            <div
              className="inline-flex rounded-xl overflow-hidden no-print"
              style={{ border: '1px solid var(--border)' }}
              role="group"
              aria-label="รูปแบบการเรียงลำดับ"
            >
              <button
                type="button"
                onClick={() => handleSortModeChange('score')}
                className="px-2.5 py-1.5 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                style={
                  sortMode === 'score'
                    ? { backgroundColor: 'var(--brand-1)', color: '#FFFFFF' }
                    : { backgroundColor: 'var(--surface)', color: 'var(--muted)' }
                }
              >
                <ListOrdered className="w-3.5 h-3.5" />
                <span>เรียงตามคะแนน</span>
              </button>
              <button
                type="button"
                onClick={() => handleSortModeChange('name')}
                className="px-2.5 py-1.5 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                style={
                  sortMode === 'name'
                    ? { backgroundColor: 'var(--brand-1)', color: '#FFFFFF' }
                    : { backgroundColor: 'var(--surface)', color: 'var(--muted)' }
                }
              >
                <ArrowDownAZ className="w-3.5 h-3.5" />
                <span>เรียงตามชื่อ (ก–ฮ)</span>
              </button>
            </div>

            {/* View Mode Toggle */}
            <div
              className="inline-flex rounded-xl overflow-hidden no-print"
              style={{ border: '1px solid var(--border)' }}
              role="group"
              aria-label="รูปแบบการแสดงผล"
            >
              <button
                type="button"
                onClick={() => handleViewChange('group')}
                className="px-2.5 py-1.5 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                style={
                  viewMode === 'group'
                    ? { backgroundColor: 'var(--brand-1)', color: '#FFFFFF' }
                    : { backgroundColor: 'var(--surface)', color: 'var(--muted)' }
                }
              >
                <Network className="w-3.5 h-3.5" />
                <span>จัดกลุ่ม</span>
              </button>
              <button
                type="button"
                onClick={() => handleViewChange('table')}
                className="px-2.5 py-1.5 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                style={
                  viewMode === 'table'
                    ? { backgroundColor: 'var(--brand-1)', color: '#FFFFFF' }
                    : { backgroundColor: 'var(--surface)', color: 'var(--muted)' }
                }
              >
                <TableIcon className="w-3.5 h-3.5" />
                <span>ตาราง</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => void refetch()}
              disabled={isFetching}
              aria-label="รีเฟรชข้อมูลบุคลากร"
              className="bma-btn-outline !py-1.5 !px-2.5 !text-xs no-print"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">รีเฟรช</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="bma-btn-outline !py-1.5 !px-3 !text-xs no-print"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>พิมพ์หน้านี้</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => void handleExportExcel()}
                disabled={exporting || filteredRows.length === 0}
                className="bma-btn-primary !py-1.5 !px-3 !text-xs no-print"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{exporting ? 'กำลังส่งออก...' : 'ส่งออก Excel'}</span>
              </button>
            )}
          </>
        }
      />

      <FyNoteBanner
        extra={
          <span
            className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold"
            style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
          >
            {filteredRows.length.toLocaleString('th-TH')} /{' '}
            {scopedPersonnel.length.toLocaleString('th-TH')} คน
          </span>
        }
      />

      {/* Red Info Banner for Rule 3 Lock + Status Filter */}
      <div
        className="bma-card px-3.5 py-2.5 text-xs flex flex-wrap items-center gap-2"
        style={{
          borderLeft: '4px solid #DC2626',
          color: 'var(--muted)',
        }}
      >
        <span
          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold"
          style={{
            backgroundColor: isDark ? 'rgba(239, 68, 68, 0.22)' : 'rgba(220, 38, 38, 0.12)',
            color: isDark ? '#FCA5A5' : '#DC2626',
          }}
        >
          <OctagonAlert className="w-3.5 h-3.5 shrink-0" />
          <span>ติดเงื่อนไขเว้นโครงการ</span>
        </span>
        <span className="flex-1 min-w-[200px]">
          = เคยเป็นคณะกรรมการ (ประเภทใดก็ได้) ในโครงการล่าสุด ต้องเว้น 1 โครงการก่อนแต่งตั้งซ้ำ
        </span>
        <span
          className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold"
          style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
        >
          ติดล็อก {lockCount.toLocaleString('th-TH')} คน
        </span>
        <select
          aria-label="กรองสถานะเงื่อนไขเว้นโครงการ"
          value={statusFilter}
          onChange={(e) => {
            const v = e.target.value;
            handleStatusFilterChange(v === 'free' || v === 'lock' ? v : 'all');
          }}
          className="bma-input !w-auto !py-1 !text-xs no-print"
        >
          <option value="all">ทั้งหมด</option>
          <option value="free">พร้อมรับงาน (ไม่ติดล็อก)</option>
          <option value="lock">ติดล็อกเว้น 1 โครงการ</option>
        </select>
      </div>

      {/* Read-Only Portal SSO Banner (Admin / SuperAdmin) */}
      {isAdmin && (
        <div
          className="bma-card px-4 py-3 text-xs flex flex-wrap items-center gap-3 no-print"
          style={{
            borderLeft: '4px solid #0284C7',
            color: 'var(--muted)',
          }}
        >
          <div className="flex items-start gap-2.5 flex-1 min-w-[240px]">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" />
            <div className="space-y-0.5">
              <p className="font-bold text-[var(--text)]">
                ข้อมูลบุคลากรเชื่อมโยงแบบอ่านอย่างเดียว (Read-Only) จาก Portal SSO-VR
              </p>
              <p className="leading-relaxed">
                หากต้องการเพิ่ม แก้ไข ย้ายสังกัด หรือปรับสถานะบุคลากร กรุณาดำเนินการที่ระบบจัดการบุคลากรกลางใน
                Portal SSO-VR (คลิกที่รายชื่อเพื่อดูประวัติการเป็นคณะกรรมการ)
              </p>
            </div>
          </div>

          {portalPersonnelUrl ? (
            <a
              href={portalPersonnelUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="bma-btn-outline !py-1.5 !px-3 !text-xs shrink-0"
            >
              <span>จัดการบุคลากรที่ Portal SSO</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          ) : (
            <span
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0"
              style={{ backgroundColor: 'var(--surface2)', color: 'var(--muted)' }}
            >
              จัดการผ่าน Portal SSO-VR
            </span>
          )}
        </div>
      )}

      {isError && (
        <div className="bma-card p-4 border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300">
          ไม่สามารถดึงข้อมูลบุคลากรจาก Portal SSO ได้:{' '}
          {error instanceof Error ? error.message : 'Unknown error'}
        </div>
      )}

      <div id="printArea">
        {viewMode === 'group' ? (
          <GroupTree
            items={filteredRows}
            columns={groupColumns}
            itemKey={(p) => p.id}
            getOffice={(p) => p.office_name}
            getDepartment={(p) => p.department_name}
            getDivision={(p) => p.division_name}
            getScore={(p) => p.score}
            getSearchText={(p) =>
              [
                formatFullName(p),
                p.position_name,
                p.position_level_name,
                p.position_type_name,
                p.division_name,
                p.department_name,
                p.office_name,
                p.status_name,
              ]
                .filter(Boolean)
                .join(' ')
            }
            sortItems={activeComparator}
            depth={depth}
            onDepthChange={handleDepthChange}
            onItemClick={(p) => setActivePersonProfileId(p.id)}
            minWidth="860px"
            searchPlaceholder="ค้นหาชื่อ-สกุล ตำแหน่ง กลุ่มงาน หรือสังกัด..."
            emptyMessage="ไม่พบรายชื่อบุคลากรที่ตรงกับเงื่อนไข"
            officeOrder={officeOrder}
            departmentOrder={departmentOrder}
            divisionOrder={divisionOrder}
          />
        ) : (
          <DataTable
            key={`table-${sortMode}`}
            columns={tableColumns}
            rows={filteredRows}
            rowKey={(p) => p.id}
            defaultPageSize={10}
            pageSizes={[5, 10, 15, 20, 25, 'all']}
            searchable
            searchPlaceholder="ค้นหาชื่อ-สกุล ตำแหน่ง ประเภทบุคลากร หรือสังกัด..."
            onRowClick={(p) => setActivePersonProfileId(p.id)}
            emptyMessage="ไม่พบรายชื่อบุคลากรที่ตรงกับเงื่อนไข"
            minWidth="1120px"
          />
        )}
      </div>
    </div>
  );
}
