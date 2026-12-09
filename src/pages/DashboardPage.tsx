import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Eye,
  FolderClock,
  FolderKanban,
  Layers,
  Trophy,
  UserCheck,
  Users,
  UsersRound,
} from 'lucide-react';
import { BmaFlipLoader } from '@/components/common/BmaFlipLoader';
import { FyNoteBanner } from '@/components/common/FyNoteBanner';
import { StatCard } from '@/components/common/StatCard';
import { DashboardCharts, type ChartDatum } from '@/components/dashboard/DashboardCharts';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { QUERY_KEYS } from '@/lib/queryClient';
import { commiteService } from '@/services/commiteService';
import { portalDirectoryService } from '@/services/portalDirectoryService';
import {
  getAdminScopeSummary,
  isCommiteAdminOrAbove,
  isCommiteSuperAdmin,
  resolveEffectiveCommiteAdminScope,
  useAuthStore,
} from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import type { CommiteCommittee, CommitePersonnelPoolRow, CommiteProject } from '@/types/commite.types';
import { isOutStatus } from '@/utils/committeeRules';
import { formatFySeqLabel, fyLabel, fyShort } from '@/utils/fiscalYear';
import {
  COM_PALETTE,
  GRAD_D,
  GRAD_L,
  TW,
  WORK_OTHER,
  WORK_TYPES,
  formatFullName,
  formatPositionDisplay,
  getComPalettePair,
  getWorkColorMeta,
  normWorkType,
  normalizeCommitteeDisplayName,
  nv,
  nvJoin,
} from '@/utils/formatters';
import { formatThaiDateShort } from '@/utils/thaiDate';

type ScopeMode = 'all' | 'office' | 'department' | 'unassigned';

interface FaiSummaryItem {
  name: string;
  score: number;
  jobs: number;
  heads: number;
}

interface RecentProjectItem {
  id: string;
  name: string;
  projDate: string;
  workType: string;
  workTypeOther: string;
  nature: string;
  tags: string[];
}

interface RecentMemberItem {
  id: string;
  personId: string;
  personName: string;
  position: string;
  unit: string;
  projectId: string;
  projectName: string;
  seqLabel: string;
  projDate: string;
  ctypeDisplay: string;
  colorIdx: number;
}

function formatWorkLabel(workType: string, workTypeOther?: string): string {
  const w = normWorkType(workType);
  if (!w) return '-';
  const other = String(workTypeOther ?? '').trim();
  return w === WORK_OTHER && other ? `${WORK_OTHER} (${other})` : w;
}

export function DashboardPage() {
  const theme = useOptionalTheme();
  const isDark = Boolean(theme?.isDark);
  const palette = isDark ? GRAD_D : GRAD_L;

  const user = useAuthStore((s) => s.user);
  const myPersonnel = useAuthStore((s) => s.personnel);
  const appPermission = useAuthStore((s) => s.appPermission);

  const selectedFY = useUiStore((s) => s.selectedFY);
  const setAvailableFYs = useUiStore((s) => s.setAvailableFYs);
  const setActivePersonProfileId = useUiStore((s) => s.setActivePersonProfileId);
  const setActiveProjectProfileId = useUiStore((s) => s.setActiveProjectProfileId);

  const {
    data: personnelPool = [],
    isLoading: poolLoading,
    isError: poolError,
  } = useQuery({
    queryKey: [...QUERY_KEYS.portalPersonnel, 'pool'],
    queryFn: () => portalDirectoryService.getPersonnelPool(),
  });

  const { data: orgUnits = [] } = useQuery({
    queryKey: QUERY_KEYS.portalOrgUnits,
    queryFn: () => portalDirectoryService.listOrgUnits(),
  });

  const {
    data: allProjects = [],
    isLoading: projLoading,
    isError: projError,
  } = useQuery({
    queryKey: [...QUERY_KEYS.projects, 'all'],
    queryFn: () => commiteService.listProjects('all'),
  });

  const {
    data: allMembers = [],
    isLoading: memLoading,
    isError: memError,
  } = useQuery({
    queryKey: [...QUERY_KEYS.appointments, 'all'],
    queryFn: () => commiteService.listAllMembers('all'),
  });

  const { data: committeeTypes = [] } = useQuery({
    queryKey: [...QUERY_KEYS.committees, 'types'],
    queryFn: () => commiteService.listCommitteeTypes().catch(() => []),
  });

  // Keep global FY selector synchronized with available project years
  useEffect(() => {
    const years = allProjects
      .map((p) => Number(p.fy))
      .filter((y) => Number.isFinite(y) && y > 2400);
    if (years.length > 0) {
      setAvailableFYs(years);
    }
  }, [allProjects, setAvailableFYs]);

  // Resolve caller scope (SuperAdmin -> all; Lv2 Admin -> office_id; Lv3 Admin / User -> department_id)
  const { scopeMode, scopeOrgId } = useMemo<{ scopeMode: ScopeMode; scopeOrgId: string | null }>(
    () => {
      if (isCommiteSuperAdmin(user, appPermission)) {
        return { scopeMode: 'all', scopeOrgId: null };
      }
      if (isCommiteAdminOrAbove(user, appPermission)) {
        const eff = resolveEffectiveCommiteAdminScope(user, appPermission);
        if (eff?.scope_level_no === 2 && eff.org_unit_id) {
          return { scopeMode: 'office', scopeOrgId: eff.org_unit_id };
        }
        if (eff?.scope_level_no === 3 && eff.org_unit_id) {
          return { scopeMode: 'department', scopeOrgId: eff.org_unit_id };
        }
        if (myPersonnel?.department_id) {
          return { scopeMode: 'department', scopeOrgId: myPersonnel.department_id };
        }
        return { scopeMode: 'unassigned', scopeOrgId: null };
      }
      return { scopeMode: 'department', scopeOrgId: myPersonnel?.department_id ?? null };
    },
    [user, appPermission, myPersonnel?.department_id]
  );

  const orgFallbackLabel = myPersonnel?.department_name || myPersonnel?.office_name || 'สังกัดของท่าน';
  const scopeInfo = getAdminScopeSummary(user, appPermission, orgFallbackLabel);

  const dashboardData = useMemo(() => {
    const isAllFY = !selectedFY || selectedFY === 'all';
    const targetFY = isAllFY ? 0 : Number(selectedFY);

    const projectById = new Map<string, CommiteProject>();
    const committeeById = new Map<string, { com: CommiteCommittee; index: number }>();
    for (const p of allProjects) {
      projectById.set(p.id, p);
      (p.committees ?? []).forEach((c, idx) => {
        committeeById.set(c.id, { com: c, index: idx });
      });
    }

    const ctypeColorMap = new Map<string, number>();
    committeeTypes.forEach((ct, idx) => {
      ctypeColorMap.set(ct.name.trim(), Number(ct.seq ?? idx));
    });

    const personById = new Map<string, CommitePersonnelPoolRow>();
    for (const p of personnelPool) {
      personById.set(p.id, p);
    }

    // Apply caller scope & exclude out-of-service personnel
    const scopedPersonnel = personnelPool.filter((p) => {
      if (isOutStatus(p.status_name)) return false;
      if (scopeMode === 'all') return true;
      if (scopeMode === 'office') return Boolean(scopeOrgId && p.office_id === scopeOrgId);
      if (scopeMode === 'department') {
        if (scopeOrgId) return p.department_id === scopeOrgId;
        return Boolean(myPersonnel?.id && p.id === myPersonnel.id);
      }
      return false;
    });

    const visiblePersonIds = new Set<string>(scopedPersonnel.map((p) => p.id));

    // Filter projects & members to selected FY
    const inFYProjects = allProjects.filter((p) => isAllFY || Number(p.fy) === targetFY);
    const inFYProjectIds = new Set<string>(inFYProjects.map((p) => p.id));

    const inFYMembers = allMembers.filter((m) => {
      if (isAllFY) return true;
      const effFy = Number(m.fy || projectById.get(m.project_id)?.fy || 0);
      return effFy === targetFY;
    });

    // projVisible: for scope !== 'all', count a project only if >= 1 member in that FY is in caller's scope (Report.js:144-153)
    const projVisible = new Set<string>();
    if (scopeMode === 'all') {
      for (const p of inFYProjects) projVisible.add(p.id);
    } else {
      for (const m of inFYMembers) {
        if (visiblePersonIds.has(m.person_id) && inFYProjectIds.has(m.project_id)) {
          projVisible.add(m.project_id);
        }
      }
    }

    const visibleProjects = inFYProjects.filter((p) => projVisible.has(p.id));

    // Work type, Nature, Tags, Committees count
    const byWork: Record<string, number> = {};
    const byNature: Record<string, number> = {};
    const byTag: Record<string, number> = {};
    let totalCommittees = 0;

    for (const p of visibleProjects) {
      const w = normWorkType(p.work_type) || 'ไม่ระบุ';
      const n = String(p.nature || '').trim() || 'ไม่ระบุ';
      byWork[w] = (byWork[w] || 0) + 1;
      byNature[n] = (byNature[n] || 0) + 1;

      for (const t of p.tags ?? []) {
        const tag = String(t || '').trim();
        if (tag) byTag[tag] = (byTag[tag] || 0) + 1;
      }

      totalCommittees += (p.committees ?? []).length;
    }

    // Per-department (Fai) scores, jobs, heads
    const byFaiScore: Record<string, number> = {};
    const byFaiJobs: Record<string, number> = {};
    const byFaiHeads: Record<string, Set<string>> = {};

    for (const m of inFYMembers) {
      if (!visiblePersonIds.has(m.person_id)) continue;
      const person = personById.get(m.person_id);
      if (!person) continue;
      const faiName = nv(person.department_name) || '— ไม่ระบุส่วน/ฝ่าย —';
      byFaiScore[faiName] = (byFaiScore[faiName] || 0) + Number(m.score || 0);
      byFaiJobs[faiName] = (byFaiJobs[faiName] || 0) + 1;
      if (!byFaiHeads[faiName]) byFaiHeads[faiName] = new Set<string>();
      byFaiHeads[faiName].add(m.person_id);
    }

    const deptOrderMap: Record<string, number> = {};
    for (const u of orgUnits) {
      if (u.level_no === 3 && u.name_th && deptOrderMap[u.name_th] === undefined) {
        deptOrderMap[u.name_th] = Number(u.sort_order ?? 9999);
      }
    }

    const faiOrder = Object.keys(byFaiScore).sort((a, b) => {
      const sa = deptOrderMap[a] ?? 9999;
      const sb = deptOrderMap[b] ?? 9999;
      if (sa !== sb) return sa - sb;
      return a.localeCompare(b, 'th');
    });

    const faiEntries: FaiSummaryItem[] = faiOrder.map((name) => ({
      name,
      score: byFaiScore[name] || 0,
      jobs: byFaiJobs[name] || 0,
      heads: byFaiHeads[name]?.size || 0,
    }));

    const totalScore = faiEntries.reduce((sum, item) => sum + item.score, 0);

    // Chart datasets
    const workTypeData: ChartDatum[] = Object.keys(byWork)
      .sort((a, b) => {
        const ia = WORK_TYPES.indexOf(a as (typeof WORK_TYPES)[number]);
        const ib = WORK_TYPES.indexOf(b as (typeof WORK_TYPES)[number]);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      })
      .map((label) => ({ label, value: byWork[label] }));

    const natureOrder = ['ภายในสังกัด', 'ภายนอกสังกัด'];
    const natureData: ChartDatum[] = Object.keys(byNature)
      .sort((a, b) => {
        const ia = natureOrder.indexOf(a);
        const ib = natureOrder.indexOf(b);
        if (ia !== ib) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
        return a.localeCompare(b, 'th');
      })
      .map((label) => ({ label, value: byNature[label] }));

    const faiScoresData: ChartDatum[] = faiEntries.map((f) => ({
      label: f.name,
      value: f.score,
    }));

    const sortedTags = Object.keys(byTag).sort((a, b) => byTag[b] - byTag[a]);
    const topTagsData: ChartDatum[] = sortedTags.slice(0, 5).map((label) => ({
      label,
      value: byTag[label],
    }));

    // 3 recent projects (proj_date DESC, seq DESC)
    const recentProjects: RecentProjectItem[] = [...visibleProjects]
      .sort((a, b) => {
        const da = String(a.proj_date || '');
        const db = String(b.proj_date || '');
        if (da !== db) return db.localeCompare(da);
        return Number(b.seq || 0) - Number(a.seq || 0);
      })
      .slice(0, 3)
      .map((p) => ({
        id: p.id,
        name: p.name,
        projDate: p.proj_date || '',
        workType: normWorkType(p.work_type),
        workTypeOther: p.work_type_other || '',
        nature: p.nature || '-',
        tags: p.tags ?? [],
      }));

    // 6 recent appointments (created_at DESC)
    const recentMembers: RecentMemberItem[] = inFYMembers
      .filter((m) => visiblePersonIds.has(m.person_id) && projVisible.has(m.project_id))
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
      .slice(0, 6)
      .map((m) => {
        const person = personById.get(m.person_id);
        const comEntry = committeeById.get(m.committee_id);
        const com = comEntry?.com;
        const proj = projectById.get(m.project_id);
        const rawCtype = com?.ctype || '-';
        const colorIdx =
          ctypeColorMap.get(rawCtype.trim()) ?? (comEntry ? comEntry.index % COM_PALETTE.length : 0);

        return {
          id: m.id,
          personId: m.person_id,
          personName: formatFullName(person) || m.person_name || '-',
          position: formatPositionDisplay(person?.position_name, person?.position_level_name),
          unit:
            nvJoin([person?.office_name, person?.department_name, person?.division_name], ' › ') ||
            '-',
          projectId: m.project_id,
          projectName: proj?.name || '-',
          seqLabel: proj ? proj.seq_label || formatFySeqLabel(proj.fy_seq, proj.fy) : '-',
          projDate: proj?.proj_date || '',
          ctypeDisplay: normalizeCommitteeDisplayName(rawCtype, com?.ctype_other),
          colorIdx,
        };
      });

    return {
      totalProjects: visibleProjects.length,
      totalCommittees,
      totalPersonnel: scopedPersonnel.length,
      totalScore,
      faiEntries,
      workTypeData,
      natureData,
      faiScoresData,
      topTagsData,
      totalTagCount: sortedTags.length,
      recentProjects,
      recentMembers,
    };
  }, [
    selectedFY,
    allProjects,
    allMembers,
    personnelPool,
    orgUnits,
    committeeTypes,
    scopeMode,
    scopeOrgId,
    myPersonnel?.id,
  ]);

  const isLoading = poolLoading || projLoading || memLoading;
  const hasError = poolError || projError || memError;

  if (isLoading) {
    return (
      <BmaFlipLoader
        mode="page"
        message="กำลังประมวลผลข้อมูลภาพรวม..."
        subtitle={fyLabel(selectedFY)}
      />
    );
  }

  const [projHeaderFrom, projHeaderTo] = palette[0];
  const [memHeaderFrom, memHeaderTo] = palette[4];

  return (
    <div className="space-y-6">
      <div>
        <FyNoteBanner />

        {scopeMode !== 'all' && (
          <div
            className="bma-card px-3.5 py-2.5 text-xs flex flex-wrap items-center gap-2"
            style={{
              borderLeft: '4px solid #0284C7',
              color: 'var(--muted)',
            }}
          >
            <Eye className="w-4 h-4 shrink-0 text-sky-600 dark:text-sky-400" />
            <span>
              แสดงข้อมูลตามขอบเขตสิทธิ์ :{' '}
              <strong className="text-[var(--text)]">
                {scopeInfo.levelLabel} ({scopeInfo.orgName})
              </strong>
            </span>
          </div>
        )}
      </div>

      {hasError && (
        <div className="bma-card p-4 border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300">
          ไม่สามารถโหลดข้อมูลบางส่วนได้ กรุณาลองรีเฟรชหน้าใหม่อีกครั้ง
        </div>
      )}

      {/* 4 KPI StatCards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard
          title="โครงการ / กิจกรรมทั้งหมด"
          value={dashboardData.totalProjects}
          icon={FolderKanban}
          gradientIndex={0}
          subtitle={fyShort(selectedFY)}
        />
        <StatCard
          title="คณะกรรมการทั้งหมด"
          value={dashboardData.totalCommittees}
          icon={UsersRound}
          gradientIndex={1}
          subtitle="ชุด"
        />
        <StatCard
          title="บุคลากรทั้งหมด"
          value={dashboardData.totalPersonnel}
          icon={Users}
          gradientIndex={2}
          subtitle="คน"
        />
        <StatCard
          title="คะแนนรวมทั้งหมด"
          value={dashboardData.totalScore}
          icon={Trophy}
          gradientIndex={3}
          subtitle="คะแนน"
        />
      </div>

      {/* Per-Department (Fai) Score Cards (up to 8) */}
      {dashboardData.faiEntries.length > 0 && (
        <section>
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <Layers className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-1)' }} />
            <h3 className="font-bold text-sm text-[var(--text)]">
              คะแนนรวมการเป็นคณะกรรมการ แยกตามส่วน / ฝ่าย
            </h3>
            <span
              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold"
              style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
            >
              {dashboardData.faiEntries.length} หน่วยงาน
            </span>
            <span className="text-[11px] text-[var(--muted)]">· เรียงตามโครงสร้างหน่วยงาน</span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
            {dashboardData.faiEntries.slice(0, 8).map((fai, idx) => {
              const [fromColor, toColor] = palette[(idx + 4) % palette.length];
              return (
                <div
                  key={fai.name}
                  className="stat-card flex flex-col min-h-[134px]"
                  style={{ background: `linear-gradient(135deg, ${fromColor}, ${toColor})` }}
                >
                  <div className="deco-1" aria-hidden="true" />
                  <div className="deco-2" aria-hidden="true" />
                  <div className="stat-content flex flex-col h-full">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[11.5px] font-semibold text-white/90 break-words leading-snug min-h-[2.6em]">
                        {fai.name}
                      </p>
                      <div className="w-8 h-8 rounded-lg bg-white/20 border border-white/25 flex items-center justify-center shrink-0">
                        <Layers className="w-4 h-4 text-white" />
                      </div>
                    </div>
                    <p className="text-3xl font-extrabold mt-auto tracking-tight text-white">
                      {fai.score.toLocaleString('th-TH')}
                    </p>
                    <p className="text-[10.5px] text-white/80 mt-0.5">
                      คะแนน · {fai.jobs.toLocaleString('th-TH')} ครั้ง ·{' '}
                      {fai.heads.toLocaleString('th-TH')} คน
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 4 Chart.js Charts */}
      <DashboardCharts
        fyText={fyLabel(selectedFY)}
        workTypeData={dashboardData.workTypeData}
        natureData={dashboardData.natureData}
        faiScoresData={dashboardData.faiScoresData}
        topTagsData={dashboardData.topTagsData}
        totalTagCount={dashboardData.totalTagCount}
      />

      {/* Bottom Grid: 3 Recent Projects (Left) & 6 Recent Appointments (Right) */}
      <div className="grid xl:grid-cols-5 gap-4">
        {/* Left: 3 Recent Projects */}
        <div className="bma-card overflow-hidden xl:col-span-2 flex flex-col">
          <div
            className="px-4 py-3 flex items-center gap-2 text-white"
            style={{ background: `linear-gradient(120deg, ${projHeaderFrom}, ${projHeaderTo})` }}
          >
            <FolderClock className="w-4 h-4 shrink-0" />
            <span className="text-sm font-bold">โครงการ / กิจกรรม ล่าสุด</span>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/25 text-white ml-auto">
              {dashboardData.recentProjects.length} รายการ
            </span>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="tbl min-w-[440px]">
              <thead>
                <tr>
                  <th>ชื่อโครงการ</th>
                  <th style={{ width: TW.posType }}>ประเภทงาน</th>
                  <th style={{ width: TW.date }}>วันที่อนุมัติ</th>
                </tr>
              </thead>
              <tbody>
                {dashboardData.recentProjects.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="text-center text-[var(--muted)] py-8 text-sm">
                      ยังไม่มีโครงการใน{fyLabel(selectedFY)}
                    </td>
                  </tr>
                ) : (
                  dashboardData.recentProjects.map((p) => {
                    const meta = getWorkColorMeta(p.workType);
                    const workColor = isDark ? meta.d : meta.l;
                    return (
                      <tr
                        key={p.id}
                        onClick={() => setActiveProjectProfileId(p.id)}
                        className="cursor-pointer transition-colors"
                      >
                        <td>
                          <div
                            className="font-semibold hover:underline break-words"
                            style={{ color: 'var(--brand-1)' }}
                          >
                            {p.name}
                          </div>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {p.tags.length > 0 ? (
                              p.tags.map((tag) => (
                                <span
                                  key={tag}
                                  className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold"
                                  style={{
                                    backgroundColor: 'var(--chip)',
                                    color: 'var(--chip-tx)',
                                  }}
                                >
                                  {tag}
                                </span>
                              ))
                            ) : (
                              <span className="text-[10.5px] text-[var(--muted)]">—</span>
                            )}
                          </div>
                        </td>
                        <td>
                          <span
                            className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap"
                            style={{
                              backgroundColor: `${workColor}1F`,
                              color: workColor,
                              border: `1px solid ${workColor}55`,
                            }}
                          >
                            {formatWorkLabel(p.workType, p.workTypeOther)}
                          </span>
                          <div className="text-[10.5px] text-[var(--muted)] mt-1">{p.nature}</div>
                        </td>
                        <td className="text-xs text-[var(--muted)] whitespace-nowrap">
                          {formatThaiDateShort(p.projDate)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div
            className="px-4 py-2.5 text-right"
            style={{ borderTop: '1px solid var(--border)' }}
          >
            <Link
              to="/projects"
              className="bma-btn-outline !py-1 !px-2.5 !text-xs inline-flex items-center gap-1"
            >
              <span>ดูทั้งหมด</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* Right: 6 Recent Appointments */}
        <div className="bma-card overflow-hidden xl:col-span-3 flex flex-col">
          <div
            className="px-4 py-3 flex items-center gap-2 text-white"
            style={{ background: `linear-gradient(120deg, ${memHeaderFrom}, ${memHeaderTo})` }}
          >
            <UserCheck className="w-4 h-4 shrink-0" />
            <span className="text-sm font-bold">รายชื่อที่ถูกแต่งตั้งล่าสุด</span>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/25 text-white ml-auto">
              {dashboardData.recentMembers.length} รายการ
            </span>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="tbl min-w-[720px]">
              <thead>
                <tr>
                  <th style={{ width: TW.no }} className="!text-center">
                    ที่
                  </th>
                  <th style={{ width: TW.name }}>ชื่อ-นามสกุล</th>
                  <th>สังกัด</th>
                  <th style={{ width: TW.ctype }}>คณะกรรมการ</th>
                  <th>โครงการ</th>
                </tr>
              </thead>
              <tbody>
                {dashboardData.recentMembers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center text-[var(--muted)] py-8 text-sm">
                      ยังไม่มีการแต่งตั้งใน{fyLabel(selectedFY)}
                    </td>
                  </tr>
                ) : (
                  dashboardData.recentMembers.map((m, idx) => {
                    const [c0] = getComPalettePair(m.colorIdx, isDark);
                    const projDateText = m.projDate ? formatThaiDateShort(m.projDate, '') : '';
                    return (
                      <tr
                        key={m.id}
                        onClick={() => setActivePersonProfileId(m.personId)}
                        className="cursor-pointer transition-colors"
                      >
                        <td className="text-center text-xs text-[var(--muted)]">{idx + 1}</td>
                        <td>
                          <div
                            className="font-semibold hover:underline break-words"
                            style={{ color: 'var(--brand-1)' }}
                          >
                            {m.personName}
                          </div>
                          <div className="text-[10.5px] text-[var(--muted)] break-words">
                            {m.position}
                          </div>
                        </td>
                        <td className="text-[11px] text-[var(--muted)] break-words">{m.unit}</td>
                        <td className="break-words">
                          <span
                            className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold text-white"
                            style={{ backgroundColor: c0 }}
                          >
                            {m.ctypeDisplay}
                          </span>
                        </td>
                        <td className="text-xs text-[var(--muted)] break-words">
                          <div className="text-[var(--text)] font-medium">{m.projectName}</div>
                          <div className="text-[10px] text-[var(--muted)] mt-0.5">
                            {m.seqLabel}
                            {projDateText ? ` · ${projDateText}` : ''}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div
            className="px-4 py-2.5 text-right"
            style={{ borderTop: '1px solid var(--border)' }}
          >
            <Link
              to="/personnel"
              className="bma-btn-outline !py-1 !px-2.5 !text-xs inline-flex items-center gap-1"
            >
              <span>ดูรายชื่อบุคลากร</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
