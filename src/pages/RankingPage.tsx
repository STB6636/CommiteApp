import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ListOrdered, OctagonAlert, Printer, Sparkles } from 'lucide-react';
import { BmaFlipLoader } from '@/components/common/BmaFlipLoader';
import { FyNoteBanner } from '@/components/common/FyNoteBanner';
import {
  GroupTree,
  type GroupTreeColumn,
  type GroupTreeDepth,
} from '@/components/common/GroupTree';
import { SectionBar } from '@/components/common/SectionBar';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { QUERY_KEYS } from '@/lib/queryClient';
import { personnelScoreService, type ScoredPersonnelRow } from '@/services/personnelScoreService';
import { portalDirectoryService } from '@/services/portalDirectoryService';
import {
  isCommiteAdminOrAbove,
  isCommiteSuperAdmin,
  resolveEffectiveCommiteAdminScope,
  useAuthStore,
} from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { isOutStatus } from '@/utils/committeeRules';
import { fyLabel } from '@/utils/fiscalYear';
import {
  formatFullName,
  normalizeCommitteeDisplayName,
  nv,
  nvJoin,
} from '@/utils/formatters';

const RNK_DEPTH_KEY = 'stb_rnkdepth';
const RNK_ONLY_KEY = 'stb_rnkonly';

type RankingStatusFilter = 'all' | 'free' | 'lock';

function readStoredDepth(): GroupTreeDepth {
  try {
    if (typeof window === 'undefined') return 2;
    return window.localStorage.getItem(RNK_DEPTH_KEY) === '3' ? 3 : 2;
  } catch {
    return 2;
  }
}

function readStoredStatusFilter(): RankingStatusFilter {
  try {
    if (typeof window === 'undefined') return 'all';
    const val = window.localStorage.getItem(RNK_ONLY_KEY);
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

export function RankingPage() {
  const theme = useOptionalTheme();
  const isDark = Boolean(theme?.isDark);

  const user = useAuthStore((s) => s.user);
  const myPersonnel = useAuthStore((s) => s.personnel);
  const appPermission = useAuthStore((s) => s.appPermission);

  const selectedFY = useUiStore((s) => s.selectedFY);
  const setAvailableFYs = useUiStore((s) => s.setAvailableFYs);
  const setActivePersonProfileId = useUiStore((s) => s.setActivePersonProfileId);

  const [depth, setDepth] = useState<GroupTreeDepth>(() => readStoredDepth());
  const [statusFilter, setStatusFilter] = useState<RankingStatusFilter>(() =>
    readStoredStatusFilter()
  );

  const handleDepthChange = (next: GroupTreeDepth) => {
    setDepth(next);
    try {
      window.localStorage.setItem(RNK_DEPTH_KEY, String(next));
    } catch {
      // ignore storage errors
    }
  };

  const handleStatusFilterChange = (next: RankingStatusFilter) => {
    setStatusFilter(next);
    try {
      window.localStorage.setItem(RNK_ONLY_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  const {
    data: scoreResult,
    isLoading: scoresLoading,
    isError,
    error,
  } = useQuery({
    queryKey: [...QUERY_KEYS.committeeScores, 'ranking', selectedFY],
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

  // Apply scope + exclude OUT_STATUS + sort score ASC, Thai first_name ASC
  const scopedActiveRows = useMemo<ScoredPersonnelRow[]>(() => {
    const allRows = scoreResult?.rows ?? [];
    const isSuper = isCommiteSuperAdmin(user, appPermission);
    const isAdmin = isCommiteAdminOrAbove(user, appPermission);
    const effScope = resolveEffectiveCommiteAdminScope(user, appPermission);

    const active = allRows.filter((p) => {
      if (p.isOut || isOutStatus(p.status_name)) return false;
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

    return active.sort(sortRankingRows);
  }, [scoreResult?.rows, user, appPermission, myPersonnel?.department_id, myPersonnel?.id]);

  const lockCount = useMemo(
    () => scopedActiveRows.filter((p) => p.isLocked).length,
    [scopedActiveRows]
  );

  const filteredRows = useMemo(() => {
    if (statusFilter === 'free') return scopedActiveRows.filter((p) => !p.isLocked);
    if (statusFilter === 'lock') return scopedActiveRows.filter((p) => p.isLocked);
    return scopedActiveRows;
  }, [scopedActiveRows, statusFilter]);

  const columns = useMemo<GroupTreeColumn<ScoredPersonnelRow>[]>(() => {
    const cols: GroupTreeColumn<ScoredPersonnelRow>[] = [
      {
        key: 'rank',
        label: 'ลำดับ',
        tw: 'rank',
        align: 'center',
        render: (_row, idx) => {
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
        },
      },
      {
        key: 'full_name',
        label: 'ชื่อ-นามสกุล',
        tw: 'name',
        render: (p) => {
          const fullName = formatFullName(p);
          const lastCtypeDisplay = p.lastServe
            ? normalizeCommitteeDisplayName(p.lastServe.lastCtype)
            : '';
          const lastSeqLabel = p.lastServe?.lastFySeqLabel || '';
          const neverServed = Number(p.jobs || 0) === 0;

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
        },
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
      }
    );

    return cols;
  }, [depth, isDark]);

  if (scoresLoading) {
    return (
      <BmaFlipLoader
        mode="page"
        message="กำลังจัดอันดับคะแนนบุคลากร..."
        subtitle={fyLabel(selectedFY)}
      />
    );
  }

  return (
    <div className="space-y-4">
      <SectionBar
        title="รายชื่อบุคลากร (เรียงคะแนนน้อย → มาก)"
        subtitle="จัดลำดับเพื่อความโปร่งใสในการคัดเลือกคณะกรรมการ (ไม่รวมผู้ย้ายออก / ลาออก / เกษียณ)"
        icon={ListOrdered}
        right={
          <>
            <span
              className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold"
              style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
            >
              {filteredRows.length.toLocaleString('th-TH')} /{' '}
              {scopedActiveRows.length.toLocaleString('th-TH')} คน
            </span>
            <button
              type="button"
              onClick={() => window.print()}
              className="bma-btn-outline !py-1.5 !px-3 !text-xs no-print"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>พิมพ์หน้านี้</span>
            </button>
          </>
        }
      />

      <FyNoteBanner />

      {/* Red Info Banner for Rule 3 Lock */}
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
        <span>
          = เคยเป็นคณะกรรมการ (ประเภทใดก็ได้) ในโครงการล่าสุด ต้องเว้น 1 โครงการก่อนแต่งตั้งซ้ำ
        </span>
        <span
          className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold ml-auto"
          style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
        >
          {lockCount.toLocaleString('th-TH')} คน
        </span>
      </div>

      {isError && (
        <div className="bma-card p-4 border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300">
          ไม่สามารถโหลดข้อมูลอันดับบุคลากรได้:{' '}
          {error instanceof Error ? error.message : 'Unknown error'}
        </div>
      )}

      <div id="printArea">
        <GroupTree
          items={filteredRows}
          columns={columns}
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
              p.division_name,
              p.department_name,
              p.office_name,
            ]
              .filter(Boolean)
              .join(' ')
          }
          sortItems={sortRankingRows}
          depth={depth}
          onDepthChange={handleDepthChange}
          onItemClick={(p) => setActivePersonProfileId(p.id)}
          minWidth="760px"
          searchPlaceholder="ค้นหาชื่อ ตำแหน่ง หรือกลุ่มงาน..."
          emptyMessage="ไม่พบรายชื่อบุคลากรที่ตรงกับเงื่อนไข"
          officeOrder={officeOrder}
          departmentOrder={departmentOrder}
          divisionOrder={divisionOrder}
          toolbarRight={
            <select
              aria-label="กรองสถานะเงื่อนไขเว้นโครงการ"
              value={statusFilter}
              onChange={(e) => {
                const v = e.target.value;
                handleStatusFilterChange(v === 'free' || v === 'lock' ? v : 'all');
              }}
              className="bma-input !w-auto !py-1.5 !text-xs"
            >
              <option value="all">แสดงทุกคน</option>
              <option value="free">เฉพาะผู้ที่แต่งตั้งได้ทันที</option>
              <option value="lock">เฉพาะผู้ที่ติดเงื่อนไข</option>
            </select>
          }
        />
      </div>
    </div>
  );
}
