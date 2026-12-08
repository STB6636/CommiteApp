import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Building2,
  ChevronRight,
  FileDown,
  Filter,
  FolderTree,
  Layers,
  Printer,
  ShieldAlert,
  Sigma,
  TableProperties,
} from 'lucide-react';
import { BmaFlipLoader } from '@/components/common/BmaFlipLoader';
import { FyNoteBanner } from '@/components/common/FyNoteBanner';
import { SectionBar } from '@/components/common/SectionBar';
import { PdfPreviewModal } from '@/components/reports/PdfPreviewModal';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { QUERY_KEYS } from '@/lib/queryClient';
import { commiteService } from '@/services/commiteService';
import { isValidGasExecUrl } from '@/services/driveBridgeService';
import {
  personnelScoreService,
  type ScoredPersonnelRow,
} from '@/services/personnelScoreService';
import { portalDirectoryService } from '@/services/portalDirectoryService';
import {
  DEFAULT_OVERVIEW_COLS,
  buildOverviewReportHtml,
  exportViaGasTemplate,
  parseReportCols,
  type OverviewReportGroup,
} from '@/services/reportPdfService';
import {
  isCommiteAdminOrAbove,
  isCommiteSuperAdmin,
  resolveEffectiveCommiteAdminScope,
  useAuthStore,
} from '@/stores/useAuthStore';
import { toast } from '@/stores/useToastStore';
import { useUiStore } from '@/stores/useUiStore';
import { isOutStatus } from '@/utils/committeeRules';
import { fyLabel } from '@/utils/fiscalYear';
import { GRAD_D, GRAD_L, TW, formatFullName, nv, nvJoin } from '@/utils/formatters';

const OV_DEPTH_KEY = 'stb_ovdepth';

type OverviewDepth = 2 | 3;
type OverviewStatusMode = 'active' | 'served' | 'all';

interface OverviewFilterState {
  office: string;
  department: string;
  division: string;
  posType: string;
  statusMode: OverviewStatusMode;
}

const INITIAL_FILTER: OverviewFilterState = {
  office: '',
  department: '',
  division: '',
  posType: '',
  statusMode: 'active',
};

function readStoredDepth(): OverviewDepth {
  try {
    if (typeof window === 'undefined') return 3;
    return window.localStorage.getItem(OV_DEPTH_KEY) === '2' ? 2 : 3;
  } catch {
    return 3;
  }
}

function getPersonPosType(p: ScoredPersonnelRow): string {
  return nv(p.position_type_name) || nv(p.employment_type_name);
}

interface FaiCardData {
  name: string;
  score: number;
  jobs: number;
  heads: number;
}

interface MineSummaryData {
  department: string;
  division: string;
  deptScore: number;
  deptJobs: number;
  deptHeads: number;
  divScore: number;
  divJobs: number;
  divHeads: number;
}

export function OverviewReportPage() {
  const theme = useOptionalTheme();
  const isDark = Boolean(theme?.isDark);
  const palette = isDark ? GRAD_D : GRAD_L;

  const user = useAuthStore((s) => s.user);
  const myPersonnel = useAuthStore((s) => s.personnel);
  const appPermission = useAuthStore((s) => s.appPermission);

  const selectedFY = useUiStore((s) => s.selectedFY);
  const systemName = useUiStore((s) => s.systemName);
  const orgName = useUiStore((s) => s.orgName);
  const logoUrl = useUiStore((s) => s.logoUrl);
  const setAvailableFYs = useUiStore((s) => s.setAvailableFYs);
  const setActivePersonProfileId = useUiStore((s) => s.setActivePersonProfileId);

  const isSuper = isCommiteSuperAdmin(user, appPermission);
  const isAdminOrAbove = isCommiteAdminOrAbove(user, appPermission);
  const effScope = resolveEffectiveCommiteAdminScope(user, appPermission);

  const [draftFilter, setDraftFilter] = useState<OverviewFilterState>(INITIAL_FILTER);
  const [appliedFilter, setAppliedFilter] = useState<OverviewFilterState>(INITIAL_FILTER);
  const [depth, setDepth] = useState<OverviewDepth>(() => readStoredDepth());
  const [pdfOpen, setPdfOpen] = useState(false);
  const [pdfHtml, setPdfHtml] = useState('');
  const [gasExporting, setGasExporting] = useState(false);

  const handleDepthChange = (next: OverviewDepth) => {
    setDepth(next);
    try {
      window.localStorage.setItem(OV_DEPTH_KEY, String(next));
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
    queryKey: [...QUERY_KEYS.committeeScores, 'overview-report', selectedFY],
    queryFn: () => personnelScoreService.getScoredPersonnel(selectedFY),
    enabled: isAdminOrAbove,
  });

  const { data: orgUnits = [] } = useQuery({
    queryKey: QUERY_KEYS.portalOrgUnits,
    queryFn: () => portalDirectoryService.listOrgUnits(),
    enabled: isAdminOrAbove,
  });

  const { data: settings = {} } = useQuery({
    queryKey: QUERY_KEYS.settings,
    queryFn: () => commiteService.listSettings(),
    enabled: isAdminOrAbove,
  });

  useEffect(() => {
    if (scoreResult?.availableFYs && scoreResult.availableFYs.length > 0) {
      setAvailableFYs(scoreResult.availableFYs);
    }
  }, [scoreResult?.availableFYs, setAvailableFYs]);

  // Org unit sort order maps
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

  // Scope personnel by role / admin_scope
  const scopedRows = useMemo<ScoredPersonnelRow[]>(() => {
    const allRows = scoreResult?.rows ?? [];
    if (isSuper) return allRows;
    if (effScope?.scope_level_no === 2 && effScope.org_unit_id) {
      return allRows.filter((p) => p.office_id === effScope.org_unit_id);
    }
    if (effScope?.scope_level_no === 3 && effScope.org_unit_id) {
      return allRows.filter((p) => p.department_id === effScope.org_unit_id);
    }
    if (myPersonnel?.department_id) {
      return allRows.filter((p) => p.department_id === myPersonnel.department_id);
    }
    return [];
  }, [scoreResult?.rows, isSuper, effScope, myPersonnel?.department_id]);

  // Cascading dropdown options derived from scopedRows and sorted by org sort_order
  const { officeOptions, departmentOptions, divisionOptions, posTypeOptions } = useMemo(() => {
    const offices = new Set<string>();
    const depts = new Set<string>();
    const divs = new Set<string>();
    const posTypes = new Set<string>();

    for (const p of scopedRows) {
      const o = nv(p.office_name);
      const d = nv(p.department_name);
      const v = nv(p.division_name);
      const pt = getPersonPosType(p);

      if (o) offices.add(o);
      if (d && (!draftFilter.office || o === draftFilter.office)) depts.add(d);
      if (
        v &&
        (!draftFilter.office || o === draftFilter.office) &&
        (!draftFilter.department || d === draftFilter.department)
      ) {
        divs.add(v);
      }
      if (pt) posTypes.add(pt);
    }

    const sortByOrd = (set: Set<string>, orderMap: Record<string, number>) =>
      Array.from(set).sort((a, b) => {
        const oa = orderMap[a] ?? 9999;
        const ob = orderMap[b] ?? 9999;
        if (oa !== ob) return oa - ob;
        return a.localeCompare(b, 'th');
      });

    return {
      officeOptions: sortByOrd(offices, officeOrder),
      departmentOptions: sortByOrd(depts, departmentOrder),
      divisionOptions: sortByOrd(divs, divisionOrder),
      posTypeOptions: Array.from(posTypes).sort((a, b) => a.localeCompare(b, 'th')),
    };
  }, [
    scopedRows,
    draftFilter.office,
    draftFilter.department,
    officeOrder,
    departmentOrder,
    divisionOrder,
  ]);

  // Apply the 5 filters
  const filteredRows = useMemo<ScoredPersonnelRow[]>(() => {
    return scopedRows.filter((p) => {
      if (appliedFilter.office && nv(p.office_name) !== appliedFilter.office) return false;
      if (appliedFilter.department && nv(p.department_name) !== appliedFilter.department) {
        return false;
      }
      if (appliedFilter.division && nv(p.division_name) !== appliedFilter.division) return false;
      if (appliedFilter.posType && getPersonPosType(p) !== appliedFilter.posType) return false;

      if (appliedFilter.statusMode === 'active') {
        if (p.isOut || isOutStatus(p.status_name)) return false;
      } else if (appliedFilter.statusMode === 'served') {
        if (p.isOut || isOutStatus(p.status_name)) return false;
        if (Number(p.jobs || 0) <= 0) return false;
      }

      return true;
    });
  }, [scopedRows, appliedFilter]);

  // Build ordered depth-2/3 groups sorted by org sort_order and members sorted by score ASC, Thai first_name ASC
  const groups = useMemo<OverviewReportGroup[]>(() => {
    const map = new Map<
      string,
      {
        key: string;
        office: string;
        department: string;
        division: string;
        o1: number;
        o2: number;
        o3: number;
        rows: ScoredPersonnelRow[];
      }
    >();

    for (const p of filteredRows) {
      const a = nv(p.office_name) || '— ไม่ระบุสำนักงาน/กอง —';
      const b = nv(p.department_name) || '— ไม่ระบุส่วน/ฝ่าย —';
      const c = depth >= 3 ? nv(p.division_name) : '';
      const key = c ? `${a} > ${b} > ${c}` : `${a} > ${b}`;

      let entry = map.get(key);
      if (!entry) {
        entry = {
          key,
          office: a,
          department: b,
          division: c,
          o1: officeOrder[a] ?? 9999,
          o2: departmentOrder[b] ?? 9999,
          o3: c ? (divisionOrder[c] ?? 9999) : 0,
          rows: [],
        };
        map.set(key, entry);
      }
      entry.rows.push(p);
    }

    const list = Array.from(map.values());
    for (const g of list) {
      g.rows.sort((x, y) => {
        if (x.score !== y.score) return x.score - y.score;
        const fx = nv(x.first_name) || formatFullName(x);
        const fy = nv(y.first_name) || formatFullName(y);
        return fx.localeCompare(fy, 'th');
      });
    }

    list.sort((x, y) => {
      if (x.o1 !== y.o1) return x.o1 - y.o1;
      if (x.o2 !== y.o2) return x.o2 - y.o2;
      if (x.o3 !== y.o3) return x.o3 - y.o3;
      return x.key.localeCompare(y.key, 'th');
    });

    return list.map(({ key, office, department, division, rows }) => ({
      key,
      office,
      department,
      division: division || undefined,
      rows,
    }));
  }, [filteredRows, depth, officeOrder, departmentOrder, divisionOrder]);

  // Dual summary mode: 'cards' (SuperAdmin / Admin Lv2) vs 'mine' (Admin Lv3)
  const summaryMode: 'cards' | 'mine' =
    isSuper || effScope?.scope_level_no === 2 ? 'cards' : 'mine';

  const faiCards = useMemo<FaiCardData[]>(() => {
    const agg = new Map<string, FaiCardData>();
    for (const p of filteredRows) {
      const k = nv(p.department_name) || '— ไม่ระบุส่วน/ฝ่าย —';
      let item = agg.get(k);
      if (!item) {
        item = { name: k, score: 0, jobs: 0, heads: 0 };
        agg.set(k, item);
      }
      item.score += Number(p.score || 0);
      item.jobs += Number(p.jobs || 0);
      item.heads += 1;
    }
    return Array.from(agg.values()).sort((a, b) => {
      const sa = departmentOrder[a.name] ?? 9999;
      const sb = departmentOrder[b.name] ?? 9999;
      if (sa !== sb) return sa - sb;
      return a.name.localeCompare(b.name, 'th');
    });
  }, [filteredRows, departmentOrder]);

  const mineSummary = useMemo<MineSummaryData | null>(() => {
    if (summaryMode !== 'mine') return null;
    const allRows = scoreResult?.rows ?? [];
    const myId = myPersonnel?.id ?? user?.personnel_id ?? null;
    const me = myId ? scoreResult?.byId[myId] : null;

    const scopedDeptId =
      effScope?.scope_level_no === 3 && effScope.org_unit_id ? effScope.org_unit_id : null;
    const targetDeptId = scopedDeptId ?? me?.department_id ?? myPersonnel?.department_id ?? null;

    const scopedDeptName = scopedDeptId
      ? nv(effScope?.org_unit_name) ||
        nv(orgUnits.find((u) => u.id === scopedDeptId)?.name_th) ||
        nv(scopedRows[0]?.department_name)
      : '';
    const myDept = scopedDeptName || nv(me?.department_name ?? myPersonnel?.department_name);

    const sameDeptAsMe =
      !targetDeptId || (me?.department_id ?? myPersonnel?.department_id ?? null) === targetDeptId;
    const myDiv = sameDeptAsMe ? nv(me?.division_name ?? myPersonnel?.division_name) : '';

    if (!targetDeptId && !myDept) return null;

    const out: MineSummaryData = {
      department: myDept || '— ไม่ระบุส่วน/ฝ่าย —',
      division: myDiv,
      deptScore: 0,
      deptJobs: 0,
      deptHeads: 0,
      divScore: 0,
      divJobs: 0,
      divHeads: 0,
    };

    for (const p of allRows) {
      if (p.isOut || isOutStatus(p.status_name)) continue;
      const inTargetDept = targetDeptId
        ? p.department_id === targetDeptId
        : nv(p.department_name) === myDept;
      if (!inTargetDept) continue;
      out.deptScore += Number(p.score || 0);
      out.deptJobs += Number(p.jobs || 0);
      out.deptHeads += 1;
      if (myDiv && nv(p.division_name) === myDiv) {
        out.divScore += Number(p.score || 0);
        out.divJobs += Number(p.jobs || 0);
        out.divHeads += 1;
      }
    }

    return out;
  }, [summaryMode, scoreResult, effScope, orgUnits, scopedRows, myPersonnel, user?.personnel_id]);

  // Grand summary strip
  const { totalHeads, totalJobs, totalScore, avgScore } = useMemo(() => {
    let heads = 0;
    let jobs = 0;
    let score = 0;
    for (const p of filteredRows) {
      heads += 1;
      jobs += Number(p.jobs || 0);
      score += Number(p.score || 0);
    }
    return {
      totalHeads: heads,
      totalJobs: jobs,
      totalScore: score,
      avgScore: heads > 0 ? Math.round((score / heads) * 10) / 10 : 0,
    };
  }, [filteredRows]);

  const conditionText = useMemo(() => {
    const parts = [
      appliedFilter.office,
      appliedFilter.department,
      appliedFilter.division,
      appliedFilter.posType,
    ].filter(Boolean);
    const statusText =
      appliedFilter.statusMode === 'active'
        ? 'เฉพาะผู้ปฏิบัติงาน'
        : appliedFilter.statusMode === 'served'
          ? 'เฉพาะผู้ที่เคยแต่งตั้ง'
          : 'รวมผู้ที่ออกแล้ว';
    parts.push(statusText);
    return parts.join(' / ');
  }, [appliedFilter]);

  const hasGasTemplate = Boolean(
    isValidGasExecUrl(settings.gasBridgeUrl) && String(settings.docTplOverview || '').trim()
  );

  const handleOpenPdf = () => {
    const cols = parseReportCols(settings.rptColsOverview, DEFAULT_OVERVIEW_COLS);
    const html = buildOverviewReportHtml({
      groups,
      fy: selectedFY,
      conditionText,
      columns: cols,
      systemName: settings.systemName || systemName,
      orgName: settings.orgName || orgName,
      orgSub: settings.orgSub || '',
      logoUrl: settings.logoUrl || logoUrl,
      theme: 'orange',
    });
    setPdfHtml(html);
    setPdfOpen(true);
  };

  const handleGasExport = async () => {
    if (!hasGasTemplate) return;
    setGasExporting(true);
    try {
      const res = await exportViaGasTemplate({
        gasBridgeUrl: settings.gasBridgeUrl,
        templateIdOrUrl: settings.docTplOverview,
        kind: 'overview',
        payload: {
          fy: selectedFY,
          conditionText,
          depth,
          totalHeads,
          totalJobs,
          totalScore,
        },
      });
      if (res.url) {
        window.open(res.url, '_blank', 'noopener,noreferrer');
        toast.success('สร้างรายงาน PDF ผ่าน Google Docs Template สำเร็จ');
      } else if (res.data) {
        const link = document.createElement('a');
        link.href = `data:${res.mime};base64,${res.data}`;
        link.download = res.name;
        link.click();
        toast.success('ดาวน์โหลดรายงาน PDF สำเร็จ');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'สร้างรายงานผ่าน Google Docs ไม่สำเร็จ');
    } finally {
      setGasExporting(false);
    }
  };

  // Block User role
  if (!isAdminOrAbove) {
    return (
      <div className="bma-card p-10 text-center max-w-xl mx-auto mt-6">
        <div
          className="w-14 h-14 rounded-2xl mx-auto mb-3 flex items-center justify-center"
          style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
        >
          <ShieldAlert className="w-7 h-7" />
        </div>
        <h2 className="text-base font-bold text-[var(--text)] mb-1">
          สิทธิ์ของท่านไม่สามารถเข้าถึงรายงานภาพรวมได้
        </h2>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          รายงานภาพรวมสงวนสิทธิ์สำหรับผู้ดูแลระบบ (Admin / SuperAdmin) เท่านั้น
          ท่านสามารถดูประวัติและพิมพ์รายงานส่วนตัวได้ที่เมนู &ldquo;โปรไฟล์ของฉัน&rdquo; หรือ &ldquo;รายงานของฉัน&rdquo;
        </p>
      </div>
    );
  }

  if (scoresLoading) {
    return (
      <BmaFlipLoader
        mode="page"
        message="กำลังประมวลผลรายงานภาพรวม..."
        subtitle={fyLabel(selectedFY)}
      />
    );
  }

  return (
    <div className="space-y-4">
      <SectionBar
        title="รายงานภาพรวม"
        subtitle="สรุปคะแนนและจำนวนการได้รับแต่งตั้งคณะกรรมการแยกตามโครงสร้างหน่วยงาน"
        icon={TableProperties}
        right={
          <>
            <button
              type="button"
              onClick={() => window.print()}
              className="bma-btn-outline !py-1.5 !px-3 !text-xs no-print"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>พิมพ์หน้านี้</span>
            </button>
            <button
              type="button"
              onClick={handleOpenPdf}
              className="bma-btn-primary !py-1.5 !px-3 !text-xs no-print"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>พิมพ์รายงาน PDF</span>
            </button>
          </>
        }
      />

      <FyNoteBanner />

      {/* 5 Cascading Filters + Filter Button */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setAppliedFilter(draftFilter);
        }}
        className="bma-card p-4 grid sm:grid-cols-2 lg:grid-cols-6 gap-3 no-print"
      >
        <div>
          <label htmlFor="ovOffice" className="bma-label">
            สำนักงาน/กอง
          </label>
          <select
            id="ovOffice"
            value={draftFilter.office}
            onChange={(e) =>
              setDraftFilter((prev) => ({
                ...prev,
                office: e.target.value,
                department: '',
                division: '',
              }))
            }
            className="bma-input !text-xs"
          >
            <option value="">ทั้งหมด</option>
            {officeOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="ovDept" className="bma-label">
            ส่วน/ฝ่าย
          </label>
          <select
            id="ovDept"
            value={draftFilter.department}
            onChange={(e) =>
              setDraftFilter((prev) => ({
                ...prev,
                department: e.target.value,
                division: '',
              }))
            }
            className="bma-input !text-xs"
          >
            <option value="">ทั้งหมด</option>
            {departmentOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="ovDiv" className="bma-label">
            กลุ่มงาน
          </label>
          <select
            id="ovDiv"
            value={draftFilter.division}
            onChange={(e) =>
              setDraftFilter((prev) => ({ ...prev, division: e.target.value }))
            }
            className="bma-input !text-xs"
          >
            <option value="">ทั้งหมด</option>
            {divisionOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="ovPosType" className="bma-label">
            ประเภทบุคลากร
          </label>
          <select
            id="ovPosType"
            value={draftFilter.posType}
            onChange={(e) =>
              setDraftFilter((prev) => ({ ...prev, posType: e.target.value }))
            }
            className="bma-input !text-xs"
          >
            <option value="">ทั้งหมด</option>
            {posTypeOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="ovStatus" className="bma-label">
            เงื่อนไขเพิ่มเติม
          </label>
          <select
            id="ovStatus"
            value={draftFilter.statusMode}
            onChange={(e) => {
              const v = e.target.value;
              setDraftFilter((prev) => ({
                ...prev,
                statusMode: v === 'served' || v === 'all' ? v : 'active',
              }));
            }}
            className="bma-input !text-xs"
          >
            <option value="active">เฉพาะผู้ปฏิบัติงาน</option>
            <option value="served">เฉพาะผู้ที่เคยแต่งตั้ง</option>
            <option value="all">รวมผู้ที่ออกแล้ว</option>
          </select>
        </div>

        <div className="flex items-end">
          <button type="submit" className="bma-btn-primary w-full">
            <Filter className="w-4 h-4" />
            <span>กรองข้อมูล</span>
          </button>
        </div>
      </form>

      {isError && (
        <div className="bma-card p-4 border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300">
          ไม่สามารถโหลดข้อมูลรายงานภาพรวมได้:{' '}
          {error instanceof Error ? error.message : 'Unknown error'}
        </div>
      )}

      {/* Dual Summary Mode */}
      {summaryMode === 'mine' ? (
        mineSummary ? (
          <div
            className="rounded-2xl p-5 text-white shadow-md"
            style={{ background: `linear-gradient(135deg, ${palette[0][0]}, ${palette[0][1]})` }}
          >
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <Building2 className="w-4 h-4 shrink-0" />
              <span className="text-xs font-bold">
                สรุปคะแนนการเป็นคณะกรรมการในขอบเขตของท่าน
              </span>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/25 text-white ml-auto">
                {fyLabel(selectedFY)}
              </span>
            </div>

            <div className={`grid gap-3 ${mineSummary.division ? 'sm:grid-cols-2' : ''}`}>
              <div className="rounded-xl bg-white/15 border border-white/15 px-4 py-3">
                <p className="text-[11px] text-white/80">ส่วน / ฝ่าย</p>
                <p className="text-sm font-bold break-words">{mineSummary.department}</p>
                <p className="text-3xl font-extrabold mt-1 tracking-tight">
                  {mineSummary.deptScore.toLocaleString('th-TH')}
                  <span className="text-xs font-semibold text-white/80 ml-1.5">คะแนน</span>
                </p>
                <p className="text-[11px] text-white/80 mt-0.5">
                  {mineSummary.deptJobs.toLocaleString('th-TH')} ครั้ง ·{' '}
                  {mineSummary.deptHeads.toLocaleString('th-TH')} คน
                </p>
              </div>

              {mineSummary.division && (
                <div className="rounded-xl bg-white/15 border border-white/15 px-4 py-3">
                  <p className="text-[11px] text-white/80">กลุ่มงาน</p>
                  <p className="text-sm font-bold break-words">{mineSummary.division}</p>
                  <p className="text-3xl font-extrabold mt-1 tracking-tight">
                    {mineSummary.divScore.toLocaleString('th-TH')}
                    <span className="text-xs font-semibold text-white/80 ml-1.5">คะแนน</span>
                  </p>
                  <p className="text-[11px] text-white/80 mt-0.5">
                    {mineSummary.divJobs.toLocaleString('th-TH')} ครั้ง ·{' '}
                    {mineSummary.divHeads.toLocaleString('th-TH')} คน
                  </p>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div
            className="bma-card p-4 text-xs flex items-center gap-2"
            style={{ borderLeft: '4px solid #F59E0B', color: '#B45309' }}
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              บัญชีของท่านยังไม่ได้ผูกกับข้อมูลบุคลากร จึงไม่สามารถสรุปคะแนนของส่วน/ฝ่ายและกลุ่มงานได้
            </span>
          </div>
        )
      ) : (
        faiCards.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Layers className="w-4 h-4" style={{ color: 'var(--brand-1)' }} />
              <h3 className="font-bold text-sm text-[var(--text)]">
                คะแนนรวมแยกตามส่วน / ฝ่าย
              </h3>
              <span
                className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
              >
                {faiCards.length.toLocaleString('th-TH')} หน่วยงาน
              </span>
              <span className="text-[11px] text-[var(--muted)]">
                · เรียงตามโครงสร้างหน่วยงาน
              </span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 items-stretch">
              {faiCards.map((f, idx) => {
                const [c0, c1] = palette[(idx + 4) % palette.length];
                return (
                  <div
                    key={f.name}
                    className="stat-card flex flex-col"
                    style={{
                      background: `linear-gradient(135deg, ${c0}, ${c1})`,
                      minHeight: '132px',
                    }}
                  >
                    <div className="deco-1" aria-hidden="true" />
                    <div className="deco-2" aria-hidden="true" />
                    <div className="stat-content flex flex-col h-full">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold text-white/90 break-words leading-snug min-h-[2.4em]">
                          {f.name}
                        </p>
                        <div className="w-8 h-8 rounded-lg bg-white/20 border border-white/25 flex items-center justify-center shrink-0">
                          <Layers className="w-4 h-4 text-white" />
                        </div>
                      </div>
                      <p className="text-3xl font-extrabold mt-auto tracking-tight text-white">
                        {f.score.toLocaleString('th-TH')}
                      </p>
                      <p className="text-[11px] text-white/80 mt-0.5">
                        คะแนน · {f.jobs.toLocaleString('th-TH')} ครั้ง ·{' '}
                        {f.heads.toLocaleString('th-TH')} คน
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )
      )}

      {/* Summary Strip */}
      <div className="bma-card px-4 py-3 flex flex-wrap items-center gap-2 text-xs">
        <Sigma className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-1)' }} />
        <strong className="font-bold text-[var(--text)]">สรุปตามเงื่อนไข :</strong>
        <span
          className="inline-flex items-center px-2.5 py-0.5 rounded-full font-bold"
          style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
        >
          {totalHeads.toLocaleString('th-TH')} คน
        </span>
        <span
          className="inline-flex items-center px-2.5 py-0.5 rounded-full font-bold"
          style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
        >
          {totalJobs.toLocaleString('th-TH')} ครั้ง
        </span>
        <span
          className="inline-flex items-center px-2.5 py-0.5 rounded-full font-extrabold text-white"
          style={{ backgroundColor: 'var(--brand-2)' }}
        >
          {totalScore.toLocaleString('th-TH')} คะแนน
        </span>
        <span
          className="inline-flex items-center px-2.5 py-0.5 rounded-full font-bold"
          style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
        >
          เฉลี่ย {avgScore.toLocaleString('th-TH')} คะแนน/คน
        </span>
      </div>

      {/* Depth Toggle Bar */}
      <div className="flex flex-wrap items-center gap-2 no-print">
        <span className="text-xs font-semibold text-[var(--muted)]">มุมมองการจัดกลุ่ม :</span>
        <select
          aria-label="มุมมองการจัดกลุ่มรายงานภาพรวม"
          value={String(depth)}
          onChange={(e) => handleDepthChange(e.target.value === '2' ? 2 : 3)}
          className="bma-input !w-auto !py-1.5 !text-xs"
        >
          <option value="2">2 ระดับ (สำนักงาน/กอง › ส่วน/ฝ่าย)</option>
          <option value="3">3 ระดับ (สำนักงาน/กอง › ส่วน/ฝ่าย › กลุ่มงาน)</option>
        </select>
        <span
          className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ml-auto"
          style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
        >
          {groups.length.toLocaleString('th-TH')} กลุ่ม · {totalHeads.toLocaleString('th-TH')} คน
        </span>
      </div>

      {/* Grouped Tables */}
      <div id="printArea" className="space-y-4">
        {groups.length === 0 ? (
          <div className="bma-card p-10 text-center text-sm text-[var(--muted)]">
            ไม่พบข้อมูลตามเงื่อนไขที่กำหนด
          </div>
        ) : (
          groups.map((grp, gi) => {
            const [g0, g1] = palette[gi % palette.length];
            const grpScore = grp.rows.reduce((s, r) => s + Number(r.score || 0), 0);

            return (
              <div key={grp.key} className="bma-card overflow-hidden">
                <div
                  className="px-4 py-3 flex flex-wrap items-center gap-1.5 text-white"
                  style={{ background: `linear-gradient(120deg, ${g0}, ${g1})` }}
                >
                  <FolderTree className="w-4 h-4 shrink-0 mr-1" />
                  <span className="font-bold text-sm break-words">{grp.office}</span>
                  <ChevronRight className="w-3.5 h-3.5 opacity-75 shrink-0" />
                  <span className="text-sm break-words">{grp.department}</span>
                  {grp.division && (
                    <>
                      <ChevronRight className="w-3.5 h-3.5 opacity-75 shrink-0" />
                      <span className="text-xs break-words">{grp.division}</span>
                    </>
                  )}
                  <span className="ml-auto inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-white/25 text-white">
                    {grp.rows.length.toLocaleString('th-TH')} คน · รวม{' '}
                    {grpScore.toLocaleString('th-TH')} คะแนน
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="tbl" style={{ minWidth: '760px' }}>
                    <thead>
                      <tr>
                        <th style={{ width: TW.no }} className="!text-center">
                          ที่
                        </th>
                        <th style={{ width: TW.name }}>ชื่อ-นามสกุล</th>
                        <th style={{ width: TW.position }}>ตำแหน่ง / ระดับ</th>
                        <th style={{ width: TW.posType }}>ประเภทบุคลากร</th>
                        <th style={{ width: TW.jobs }} className="!text-center">
                          จำนวนแต่งตั้ง
                        </th>
                        <th style={{ width: TW.score }} className="!text-center">
                          คะแนน
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {grp.rows.map((p, idx) => (
                        <tr
                          key={p.id}
                          onClick={() => setActivePersonProfileId(p.id)}
                          className="cursor-pointer transition-colors"
                        >
                          <td className="text-center text-xs text-[var(--muted)]">{idx + 1}</td>
                          <td>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className="font-semibold hover:underline break-words"
                                style={{ color: 'var(--brand-1)' }}
                              >
                                {formatFullName(p)}
                              </span>
                              {(p.isOut || isOutStatus(p.status_name)) && (
                                <span
                                  className="inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold"
                                  style={{
                                    backgroundColor: isDark
                                      ? 'rgba(239, 68, 68, 0.22)'
                                      : 'rgba(220, 38, 38, 0.14)',
                                    color: isDark ? '#FCA5A5' : '#DC2626',
                                  }}
                                >
                                  {nv(p.status_name) || 'พ้นสภาพ'}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="text-xs text-[var(--muted)] break-words">
                            {nvJoin([p.position_name, p.position_level_name], ' ') || '-'}
                          </td>
                          <td>
                            <span
                              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                              style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
                            >
                              {getPersonPosType(p) || '-'}
                            </span>
                          </td>
                          <td className="text-center text-xs font-semibold">
                            {(p.jobs || 0).toLocaleString('th-TH')} ครั้ง
                          </td>
                          <td className="text-center">
                            <span
                              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold text-white"
                              style={{ backgroundColor: 'var(--brand-2)' }}
                            >
                              {(p.score || 0).toLocaleString('th-TH')}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })
        )}
      </div>

      <PdfPreviewModal
        open={pdfOpen}
        onClose={() => setPdfOpen(false)}
        title="ตัวอย่างรายงานภาพรวม (PDF A4)"
        subtitle={`${fyLabel(selectedFY)} · ${totalHeads.toLocaleString('th-TH')} คน`}
        html={pdfHtml}
        onGasExport={hasGasTemplate ? handleGasExport : undefined}
        gasExportLoading={gasExporting}
      />
    </div>
  );
}
