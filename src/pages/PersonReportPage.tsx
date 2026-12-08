import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDownUp,
  ClipboardList,
  FileDown,
  FileText,
  PieChart,
  Printer,
  Search,
  Trophy,
  UserSearch,
} from 'lucide-react';
import { BmaFlipLoader } from '@/components/common/BmaFlipLoader';
import { FyNoteBanner } from '@/components/common/FyNoteBanner';
import { PagedTable, type PagedTableColumn } from '@/components/common/PagedTable';
import { SectionBar } from '@/components/common/SectionBar';
import { StatCard } from '@/components/common/StatCard';
import { PdfPreviewModal } from '@/components/reports/PdfPreviewModal';
import { PersonSearchModal } from '@/components/reports/PersonSearchModal';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { QUERY_KEYS } from '@/lib/queryClient';
import { commiteService } from '@/services/commiteService';
import { driveBridgeService, isValidGasExecUrl } from '@/services/driveBridgeService';
import {
  personnelScoreService,
  type PersonAppointmentItem,
  type ScoredPersonnelRow,
} from '@/services/personnelScoreService';
import { portalDirectoryService } from '@/services/portalDirectoryService';
import {
  DEFAULT_PERSON_COLS,
  buildPersonReportHtml,
  exportViaGasTemplate,
  parseReportCols,
} from '@/services/reportPdfService';
import {
  isCommiteAdminOrAbove,
  isCommiteSuperAdmin,
  resolveEffectiveCommiteAdminScope,
  useAuthStore,
} from '@/stores/useAuthStore';
import { toast } from '@/stores/useToastStore';
import { useUiStore } from '@/stores/useUiStore';
import { fyLabel, fyShort } from '@/utils/fiscalYear';
import {
  GRAD_D,
  GRAD_L,
  WORK_OTHER,
  formatFullName,
  getComPalettePair,
  getWorkColorMeta,
  normWorkType,
  nv,
  nvJoin,
} from '@/utils/formatters';
import { formatThaiDateShort } from '@/utils/thaiDate';

function formatWorkBadgeLabel(workType: string, workTypeOther?: string): string {
  const w = normWorkType(workType);
  if (!w) return '-';
  const o = String(workTypeOther ?? '').trim();
  return w === WORK_OTHER && o ? `${WORK_OTHER} (${o})` : w;
}

export function PersonReportPage() {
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
  const setActiveProjectProfileId = useUiStore((s) => s.setActiveProjectProfileId);

  const isSuper = isCommiteSuperAdmin(user, appPermission);
  const isAdminOrAbove = isCommiteAdminOrAbove(user, appPermission);
  const effScope = resolveEffectiveCommiteAdminScope(user, appPermission);
  const myPersonId = myPersonnel?.id ?? user?.personnel_id ?? null;

  const [selectedPersonId, setSelectedPersonId] = useState<string>(
    !isAdminOrAbove && myPersonId ? myPersonId : ''
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [pdfOpen, setPdfOpen] = useState(false);
  const [pdfHtml, setPdfHtml] = useState('');
  const [gasExporting, setGasExporting] = useState(false);

  const autoOpenedRef = useRef(false);

  const {
    data: scoreResult,
    isLoading: scoresLoading,
    isError,
    error,
  } = useQuery({
    queryKey: [...QUERY_KEYS.committeeScores, 'person-report', selectedFY],
    queryFn: () => personnelScoreService.getScoredPersonnel(selectedFY),
  });

  const { data: orgUnits = [] } = useQuery({
    queryKey: QUERY_KEYS.portalOrgUnits,
    queryFn: () => portalDirectoryService.listOrgUnits(),
  });

  const { data: settings = {} } = useQuery({
    queryKey: QUERY_KEYS.settings,
    queryFn: () => commiteService.listSettings(),
  });

  const { data: allProjects = [] } = useQuery({
    queryKey: [...QUERY_KEYS.projects, 'all'],
    queryFn: () => commiteService.listProjects('all'),
  });

  useEffect(() => {
    if (scoreResult?.availableFYs && scoreResult.availableFYs.length > 0) {
      setAvailableFYs(scoreResult.availableFYs);
    }
  }, [scoreResult?.availableFYs, setAvailableFYs]);

  // Auto-select self for User role, or auto-open search modal once for Admin when none selected
  useEffect(() => {
    if (scoresLoading) return;
    if (!isAdminOrAbove) {
      if (myPersonId && selectedPersonId !== myPersonId) {
        setSelectedPersonId(myPersonId);
      }
      return;
    }
    if (!selectedPersonId && !autoOpenedRef.current) {
      autoOpenedRef.current = true;
      setSearchOpen(true);
    }
  }, [scoresLoading, isAdminOrAbove, myPersonId, selectedPersonId]);

  const tagsByProjectId = useMemo<Record<string, string[]>>(() => {
    const map: Record<string, string[]> = {};
    for (const pj of allProjects) {
      map[pj.id] = Array.isArray(pj.tags) ? pj.tags : [];
    }
    return map;
  }, [allProjects]);

  // Scope searchable personnel
  const scopedPersonnel = useMemo<ScoredPersonnelRow[]>(() => {
    const allRows = scoreResult?.rows ?? [];
    if (isSuper) return allRows;
    if (isAdminOrAbove) {
      if (effScope?.scope_level_no === 2 && effScope.org_unit_id) {
        return allRows.filter((p) => p.office_id === effScope.org_unit_id || p.id === myPersonId);
      }
      if (effScope?.scope_level_no === 3 && effScope.org_unit_id) {
        return allRows.filter(
          (p) => p.department_id === effScope.org_unit_id || p.id === myPersonId
        );
      }
      if (myPersonnel?.department_id) {
        return allRows.filter(
          (p) => p.department_id === myPersonnel.department_id || p.id === myPersonId
        );
      }
      return myPersonId ? allRows.filter((p) => p.id === myPersonId) : [];
    }
    return myPersonId ? allRows.filter((p) => p.id === myPersonId) : [];
  }, [scoreResult?.rows, isSuper, isAdminOrAbove, effScope, myPersonnel?.department_id, myPersonId]);

  const selectedPerson = useMemo<ScoredPersonnelRow | null>(() => {
    if (!selectedPersonId) return null;
    return (
      scopedPersonnel.find((p) => p.id === selectedPersonId) ??
      (selectedPersonId === myPersonId ? (scoreResult?.byId[selectedPersonId] ?? null) : null)
    );
  }, [selectedPersonId, scopedPersonnel, myPersonId, scoreResult?.byId]);

  const sortedHistory = useMemo(() => {
    const items = [...(selectedPerson?.history ?? [])];
    if (sortDir === 'asc') {
      items.reverse();
    }
    return items;
  }, [selectedPerson?.history, sortDir]);

  const byTypeList = useMemo(() => {
    if (!selectedPerson?.byType) return [];
    return Object.values(selectedPerson.byType).sort(
      (a, b) => b.score - a.score || b.count - a.count
    );
  }, [selectedPerson?.byType]);

  const columns = useMemo<PagedTableColumn<PersonAppointmentItem>[]>(
    () => [
      {
        key: 'no',
        label: 'ที่',
        tw: 'no',
        align: 'center',
        render: (_row, idx) => <span className="text-xs text-[var(--muted)]">{idx + 1}</span>,
      },
      {
        key: 'seqLabel',
        label: 'ลำดับ',
        tw: 'seq',
        align: 'center',
        render: (row) => (
          <span
            className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold"
            style={{ backgroundColor: 'var(--surface2)', color: 'var(--muted)' }}
          >
            {row.seqLabel || '-'}
          </span>
        ),
      },
      {
        key: 'projDate',
        label: 'วันที่อนุมัติ',
        tw: 'date',
        align: 'center',
        render: (row) => (
          <span className="text-xs text-[var(--muted)] whitespace-nowrap">
            {formatThaiDateShort(row.projDate)}
          </span>
        ),
      },
      {
        key: 'projectName',
        label: 'โครงการ / กิจกรรม',
        render: (row) => (
          <span
            className="font-semibold hover:underline break-words"
            style={{ color: 'var(--brand-1)' }}
          >
            {row.projectName}
          </span>
        ),
      },
      {
        key: 'workType',
        label: 'ประเภทงาน',
        tw: 'work',
        render: (row) => {
          const meta = getWorkColorMeta(row.workType);
          const color = isDark ? meta.d : meta.l;
          return (
            <span
              className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap"
              style={{ backgroundColor: `${color}1A`, color }}
            >
              {formatWorkBadgeLabel(row.workType, row.workTypeOther)}
            </span>
          );
        },
      },
      {
        key: 'ctypeDisplay',
        label: 'คณะกรรมการ',
        tw: 'ctype',
        render: (row) => {
          const [c0] = getComPalettePair(row.colorIdx, isDark);
          return (
            <span
              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold text-white break-words"
              style={{ backgroundColor: c0 }}
            >
              {row.ctypeDisplay}
            </span>
          );
        },
      },
      {
        key: 'times',
        label: 'ครั้ง',
        width: '62px',
        align: 'center',
        render: (row) => <span className="text-xs font-semibold">{row.times}</span>,
      },
      {
        key: 'score',
        label: 'คะแนน',
        tw: 'score',
        align: 'center',
        render: (row) => (
          <span
            className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold text-white"
            style={{ backgroundColor: 'var(--brand-2)' }}
          >
            {row.score}
          </span>
        ),
      },
      {
        key: 'orderNo',
        label: 'เลขที่คำสั่ง',
        tw: 'date',
        render: (row) => (
          <div className="flex items-center gap-1.5">
            <div className="min-w-0">
              <div className="text-xs text-[var(--text)]">{nv(row.orderNo) || '-'}</div>
              {row.orderDate && (
                <div className="text-[10.5px] text-[var(--muted)]">
                  {formatThaiDateShort(row.orderDate, '')}
                </div>
              )}
            </div>
            {(row.fileId || row.fileUrl) && (
              <button
                type="button"
                title="เปิดไฟล์คำสั่ง (PDF)"
                onClick={(e) => {
                  e.stopPropagation();
                  const opened = driveBridgeService.openDrivePdf(row.fileId, row.fileUrl);
                  if (!opened) toast.warning('ไม่มีไฟล์คำสั่งแนบ');
                }}
                className="inline-flex items-center justify-center p-1 rounded-lg hover:bg-[var(--chip)] transition-colors shrink-0 no-print"
                style={{ color: 'var(--brand-1)' }}
              >
                <FileText className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ),
      },
    ],
    [isDark]
  );

  const hasGasTemplate = Boolean(
    isValidGasExecUrl(settings.gasBridgeUrl) && String(settings.docTplPerson || '').trim()
  );

  const handleOpenPdf = () => {
    if (!selectedPerson) {
      toast.warning('กรุณาเลือกบุคลากรก่อนพิมพ์รายงาน PDF');
      if (isAdminOrAbove) setSearchOpen(true);
      return;
    }
    const cols = parseReportCols(settings.rptColsPerson, DEFAULT_PERSON_COLS);
    const html = buildPersonReportHtml({
      person: selectedPerson,
      items: selectedPerson.history,
      tagsByProjectId,
      fy: selectedFY,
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
    if (!hasGasTemplate || !selectedPerson) return;
    setGasExporting(true);
    try {
      const res = await exportViaGasTemplate({
        gasBridgeUrl: settings.gasBridgeUrl,
        templateIdOrUrl: settings.docTplPerson,
        kind: 'person',
        payload: {
          personId: selectedPerson.id,
          fy: selectedFY,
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

  if (scoresLoading) {
    return (
      <BmaFlipLoader
        mode="page"
        message="กำลังโหลดข้อมูลรายงานรายบุคคล..."
        subtitle={fyLabel(selectedFY)}
      />
    );
  }

  const fullName = selectedPerson ? formatFullName(selectedPerson) : '';
  const initialChar = (nv(selectedPerson?.first_name) || fullName || '?').charAt(0);
  const [heroFrom, heroTo] = palette[0];

  return (
    <div className="space-y-4">
      <SectionBar
        title="รายงานรายบุคคล"
        subtitle="ตรวจสอบประวัติการได้รับแต่งตั้งเป็นคณะกรรมการและพิมพ์รายงานรายบุคคล"
        icon={UserSearch}
        right={
          <>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!selectedPerson}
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

      {/* Person Selector Bar */}
      <div className="bma-card p-4 no-print">
        <div className="flex flex-wrap items-center gap-3">
          <div
            className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
          >
            <UserSearch className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            {selectedPerson ? (
              <>
                <p className="text-sm font-bold text-[var(--text)] break-words">{fullName}</p>
                <p className="text-xs text-[var(--muted)] break-words">
                  {nvJoin([selectedPerson.position_name, selectedPerson.position_level_name], ' ') ||
                    '-'}{' '}
                  ·{' '}
                  {nvJoin(
                    [
                      selectedPerson.office_name,
                      selectedPerson.department_name,
                      selectedPerson.division_name,
                    ],
                    ' › '
                  ) || '-'}
                </p>
              </>
            ) : (
              <>
                <p className="text-sm font-bold text-[var(--text)]">ยังไม่ได้เลือกบุคลากร</p>
                <p className="text-xs text-[var(--muted)]">
                  กดปุ่ม &ldquo;ค้นหา / เลือกบุคลากร&rdquo; เพื่อค้นหาและเลือกรายชื่อ
                </p>
              </>
            )}
          </div>
          {isAdminOrAbove && (
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="bma-btn-primary shrink-0"
            >
              <Search className="w-4 h-4" />
              <span>ค้นหา / เลือกบุคลากร</span>
            </button>
          )}
        </div>
      </div>

      {isError && (
        <div className="bma-card p-4 border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300">
          ไม่สามารถโหลดข้อมูลได้: {error instanceof Error ? error.message : 'Unknown error'}
        </div>
      )}

      {!selectedPerson ? (
        <div className="bma-card p-12 text-center text-[var(--muted)]">
          <UserSearch className="w-10 h-10 mx-auto mb-3 opacity-40" />
          <p className="text-sm font-semibold text-[var(--text)] mb-1">ยังไม่ได้เลือกบุคลากร</p>
          <p className="text-xs">
            กดปุ่ม <strong>&ldquo;ค้นหา / เลือกบุคลากร&rdquo;</strong> ด้านบนเพื่อเริ่มต้นดูรายงาน
          </p>
        </div>
      ) : (
        <div id="printArea" className="space-y-4">
          {/* Person Header + 2 Stat Cards */}
          <div className="bma-card p-5 grid md:grid-cols-4 gap-4 items-center">
            <div className="md:col-span-2 flex items-center gap-4 min-w-0">
              <div
                className="w-14 h-14 rounded-2xl flex items-center justify-center text-xl font-extrabold text-white shrink-0 shadow-sm"
                style={{ background: `linear-gradient(135deg, ${heroFrom}, ${heroTo})` }}
              >
                {initialChar}
              </div>
              <div className="min-w-0">
                {isAdminOrAbove ? (
                  <button
                    type="button"
                    onClick={() => setActivePersonProfileId(selectedPerson.id)}
                    className="text-left font-extrabold text-lg hover:underline break-words"
                    style={{ color: 'var(--brand-1)' }}
                  >
                    {fullName}
                  </button>
                ) : (
                  <p className="font-extrabold text-lg text-[var(--text)] break-words">
                    {fullName}
                  </p>
                )}
                <p className="text-xs text-[var(--muted)] mt-0.5 break-words">
                  {nvJoin([selectedPerson.position_name, selectedPerson.position_level_name], ' ') ||
                    '-'}{' '}
                  ·{' '}
                  {nv(selectedPerson.position_type_name) ||
                    nv(selectedPerson.employment_type_name) ||
                    '-'}
                </p>
                <p className="text-[11px] text-[var(--muted)] mt-0.5 break-words">
                  {nvJoin(
                    [
                      selectedPerson.office_name,
                      selectedPerson.department_name,
                      selectedPerson.division_name,
                    ],
                    ' › '
                  ) || '-'}
                </p>
              </div>
            </div>

            <StatCard
              title="จำนวนแต่งตั้ง"
              value={selectedPerson.jobs}
              icon={ClipboardList}
              gradientIndex={2}
              subtitle={`ครั้ง · ${fyShort(selectedFY)}`}
            />
            <StatCard
              title="คะแนนรวม"
              value={selectedPerson.score}
              icon={Trophy}
              gradientIndex={3}
              subtitle="คะแนน"
            />
          </div>

          {/* byType Color Breakdown */}
          {byTypeList.length > 0 && (
            <div className="bma-card p-4">
              <div className="flex items-center gap-2 mb-3">
                <PieChart className="w-4 h-4" style={{ color: 'var(--brand-1)' }} />
                <h3 className="text-sm font-bold text-[var(--text)]">
                  สรุปตามประเภทคณะกรรมการ
                </h3>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {byTypeList.map((entry) => {
                  const [c0] = getComPalettePair(entry.colorIdx, isDark);
                  return (
                    <div
                      key={entry.displayName}
                      className="rounded-xl px-3.5 py-2.5 flex items-center gap-2.5"
                      style={{
                        backgroundColor: 'var(--surface2)',
                        border: '1px solid var(--border)',
                      }}
                    >
                      <span
                        className="w-2 h-9 rounded-full shrink-0"
                        style={{ backgroundColor: c0 }}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-[var(--text)] break-words">
                          {entry.displayName}
                        </p>
                        <p className="text-[11px] text-[var(--muted)]">
                          {entry.count.toLocaleString('th-TH')} ครั้ง
                        </p>
                      </div>
                      <span
                        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold text-white shrink-0"
                        style={{ backgroundColor: c0 }}
                      >
                        {entry.score.toLocaleString('th-TH')}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Sortable Appointment History PagedTable */}
          <div className="bma-card overflow-hidden">
            <div
              className="px-4 py-3 text-white flex flex-wrap items-center gap-2"
              style={{ background: `linear-gradient(120deg, ${heroFrom}, ${heroTo})` }}
            >
              <ClipboardList className="w-4 h-4 shrink-0" />
              <span className="text-sm font-bold">ประวัติการได้รับแต่งตั้งเป็นคณะกรรมการ</span>
              <button
                type="button"
                onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
                className="ml-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white/20 hover:bg-white/30 border border-white/30 text-white transition no-print"
              >
                <ArrowDownUp className="w-3.5 h-3.5" />
                <span>{sortDir === 'desc' ? 'ใหม่ → เก่า' : 'เก่า → ใหม่'}</span>
              </button>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/25 text-white">
                {fyLabel(selectedFY)}
              </span>
            </div>

            <PagedTable
              key={`${selectedPerson.id}-${selectedFY}-${sortDir}`}
              columns={columns}
              rows={sortedHistory}
              rowKey={(row) => row.memberId}
              defaultPageSize={10}
              pageSizes={[5, 10, 20, 'all']}
              minWidth="940px"
              emptyMessage={`ยังไม่เคยได้รับการแต่งตั้งใน${fyLabel(selectedFY)}`}
              onRowClick={(row) => setActiveProjectProfileId(row.projectId)}
            />
          </div>
        </div>
      )}

      <PersonSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        selectedPersonId={selectedPersonId}
        onSelect={(personId) => setSelectedPersonId(personId)}
        personnel={scopedPersonnel}
        orgUnits={orgUnits}
        isLoading={scoresLoading}
      />

      <PdfPreviewModal
        open={pdfOpen}
        onClose={() => setPdfOpen(false)}
        title="ตัวอย่างรายงานรายบุคคล (PDF A4)"
        subtitle={selectedPerson ? `${fullName} · ${fyLabel(selectedFY)}` : undefined}
        html={pdfHtml}
        onGasExport={hasGasTemplate ? handleGasExport : undefined}
        gasExportLoading={gasExporting}
      />
    </div>
  );
}
