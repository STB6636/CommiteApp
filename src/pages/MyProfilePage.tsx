import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDownUp,
  CalendarRange,
  ClipboardList,
  FileDown,
  FileText,
  IdCard,
  PieChart,
  Printer,
  Trophy,
  User,
  UserX,
} from 'lucide-react';
import { BmaFlipLoader } from '@/components/common/BmaFlipLoader';
import { FyNoteBanner } from '@/components/common/FyNoteBanner';
import { PagedTable, type PagedTableColumn } from '@/components/common/PagedTable';
import { SectionBar } from '@/components/common/SectionBar';
import { StatCard } from '@/components/common/StatCard';
import { PdfPreviewModal } from '@/components/reports/PdfPreviewModal';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { QUERY_KEYS } from '@/lib/queryClient';
import { commiteService } from '@/services/commiteService';
import { driveBridgeService, isValidGasExecUrl } from '@/services/driveBridgeService';
import {
  personnelScoreService,
  type PersonAppointmentItem,
} from '@/services/personnelScoreService';
import {
  DEFAULT_PERSON_COLS,
  buildPersonReportHtml,
  exportViaGasTemplate,
  parseReportCols,
} from '@/services/reportPdfService';
import { useAuthStore } from '@/stores/useAuthStore';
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

export function MyProfilePage() {
  const theme = useOptionalTheme();
  const isDark = Boolean(theme?.isDark);
  const palette = isDark ? GRAD_D : GRAD_L;

  const user = useAuthStore((s) => s.user);
  const myPersonnel = useAuthStore((s) => s.personnel);
  const myPersonId = myPersonnel?.id ?? user?.personnel_id ?? null;

  const selectedFY = useUiStore((s) => s.selectedFY);
  const systemName = useUiStore((s) => s.systemName);
  const orgName = useUiStore((s) => s.orgName);
  const logoUrl = useUiStore((s) => s.logoUrl);
  const setAvailableFYs = useUiStore((s) => s.setAvailableFYs);
  const setActiveProjectProfileId = useUiStore((s) => s.setActiveProjectProfileId);

  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [pdfOpen, setPdfOpen] = useState(false);
  const [pdfHtml, setPdfHtml] = useState('');
  const [gasExporting, setGasExporting] = useState(false);

  const {
    data: scoreResult,
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: [...QUERY_KEYS.committeeScores, 'my-profile', myPersonId, selectedFY],
    queryFn: () =>
      personnelScoreService.getScoredPersonnel(selectedFY, null, { includeAllPersonnel: true }),
    enabled: Boolean(myPersonId),
  });

  const { data: settings = {} } = useQuery({
    queryKey: QUERY_KEYS.settings,
    queryFn: () => commiteService.listSettings(),
    enabled: Boolean(myPersonId),
  });

  const { data: allProjects = [] } = useQuery({
    queryKey: [...QUERY_KEYS.projects, 'all'],
    queryFn: () => commiteService.listProjects('all'),
    enabled: Boolean(myPersonId),
  });

  useEffect(() => {
    if (scoreResult?.availableFYs && scoreResult.availableFYs.length > 0) {
      setAvailableFYs(scoreResult.availableFYs);
    }
  }, [scoreResult?.availableFYs, setAvailableFYs]);

  const person = useMemo(
    () => (myPersonId ? (scoreResult?.byId[myPersonId] ?? null) : null),
    [myPersonId, scoreResult?.byId]
  );

  const tagsByProjectId = useMemo<Record<string, string[]>>(() => {
    const map: Record<string, string[]> = {};
    for (const pj of allProjects) {
      map[pj.id] = Array.isArray(pj.tags) ? pj.tags : [];
    }
    return map;
  }, [allProjects]);

  const sortedHistory = useMemo(() => {
    const items = [...(person?.history ?? [])];
    if (sortDir === 'asc') {
      items.reverse();
    }
    return items;
  }, [person?.history, sortDir]);

  const byTypeList = useMemo(() => {
    if (!person?.byType) return [];
    return Object.values(person.byType).sort((a, b) => b.score - a.score || b.count - a.count);
  }, [person?.byType]);

  const infoPairs = useMemo<Array<[string, string]>>(() => {
    if (!person) return [];
    return [
      ['ชื่อ-นามสกุล', formatFullName(person)],
      ['ประเภทบุคลากร', nv(person.position_type_name) || nv(person.employment_type_name)],
      ['ตำแหน่ง / ระดับ', nvJoin([person.position_name, person.position_level_name], ' ')],
      ['สำนักงาน / กอง', nv(person.office_name)],
      ['ส่วน / ฝ่าย', nv(person.department_name)],
      ['กลุ่มงาน', nv(person.division_name)],
    ];
  }, [person]);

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
    if (!person) {
      toast.warning('ไม่พบข้อมูลบุคลากรของท่าน');
      return;
    }
    const cols = parseReportCols(settings.rptColsPerson, DEFAULT_PERSON_COLS);
    const html = buildPersonReportHtml({
      person,
      items: person.history,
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
    if (!hasGasTemplate || !person) return;
    setGasExporting(true);
    try {
      const res = await exportViaGasTemplate({
        gasBridgeUrl: settings.gasBridgeUrl,
        templateIdOrUrl: settings.docTplPerson,
        kind: 'person',
        payload: {
          personId: person.id,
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

  if (!myPersonId) {
    return (
      <div className="bma-card p-10 text-center max-w-xl mx-auto mt-6">
        <div
          className="w-14 h-14 rounded-2xl mx-auto mb-3 flex items-center justify-center"
          style={{ backgroundColor: 'var(--chip)', color: '#D97706' }}
        >
          <UserX className="w-7 h-7" />
        </div>
        <h2 className="text-base font-bold text-[var(--text)] mb-1">
          บัญชีของท่านยังไม่ได้ผูกกับข้อมูลบุคลากร
        </h2>
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          ระบบจึงไม่สามารถแสดงประวัติการเป็นคณะกรรมการได้
          <br />
          กรุณาติดต่อผู้ดูแลระบบเพื่อผูกข้อมูลบุคลากรกับบัญชีนี้
        </p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <BmaFlipLoader
        mode="page"
        message="กำลังโหลดโปรไฟล์ของฉัน..."
        subtitle={fyLabel(selectedFY)}
      />
    );
  }

  const fullName = person ? formatFullName(person) : myPersonnel?.full_name || '-';
  const initialChar = (nv(person?.first_name) || fullName || '?').charAt(0);
  const [heroFrom, heroTo] = palette[0];

  return (
    <div className="space-y-4">
      <SectionBar
        title="โปรไฟล์ของฉัน"
        subtitle="ประวัติการได้รับแต่งตั้งเป็นคณะกรรมการ คะแนนสะสม และสรุปภาระงานส่วนตัว"
        icon={IdCard}
        right={
          <>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!person}
              className="bma-btn-outline !py-1.5 !px-3 !text-xs no-print"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>พิมพ์หน้านี้</span>
            </button>
            <button
              type="button"
              onClick={handleOpenPdf}
              disabled={!person}
              className="bma-btn-primary !py-1.5 !px-3 !text-xs no-print"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>พิมพ์รายงาน PDF</span>
            </button>
          </>
        }
      />

      <FyNoteBanner />

      {isError && (
        <div className="bma-card p-4 border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300">
          ไม่สามารถโหลดข้อมูลได้: {error instanceof Error ? error.message : 'Unknown error'}
        </div>
      )}

      {!person ? (
        <div className="bma-card p-10 text-center text-sm text-[var(--muted)]">
          ไม่พบข้อมูลบุคลากรในระบบ กรุณาติดต่อผู้ดูแลระบบ
        </div>
      ) : (
        <div id="printArea" className="space-y-4">
          {/* Gradient Hero Card */}
          <div
            className="rounded-2xl p-5 text-white shadow-md"
            style={{ background: `linear-gradient(135deg, ${heroFrom}, ${heroTo})` }}
          >
            <div className="flex flex-wrap items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-white/25 border border-white/30 flex items-center justify-center text-2xl font-extrabold shrink-0">
                {initialChar}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xl font-extrabold break-words leading-snug">{fullName}</p>
                <p className="text-xs text-white/90 mt-0.5">
                  {nvJoin([person.position_name, person.position_level_name], ' ') || '-'}
                </p>
                <p className="text-[11px] text-white/80 mt-0.5 break-words">
                  {nvJoin(
                    [person.office_name, person.department_name, person.division_name],
                    ' › '
                  ) || '-'}
                </p>
              </div>
              <div className="ml-auto">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-white/20 text-white">
                  <CalendarRange className="w-3.5 h-3.5" />
                  <span>{fyLabel(selectedFY)}</span>
                </span>
              </div>
            </div>
          </div>

          {/* 2 Stat Cards + Personal Info */}
          <div className="grid md:grid-cols-2 gap-4">
            <StatCard
              title="จำนวนการได้รับแต่งตั้ง"
              value={person.jobs}
              icon={ClipboardList}
              gradientIndex={2}
              subtitle={`ครั้ง (${person.projectCount.toLocaleString('th-TH')} โครงการ) · ${fyShort(selectedFY)}`}
            />
            <StatCard
              title="คะแนนสะสมรวม"
              value={person.score}
              icon={Trophy}
              gradientIndex={3}
              subtitle={`คะแนน · ${fyShort(selectedFY)}`}
            />
          </div>

          {/* Compact Personal Info Grid */}
          <div className="bma-card p-4">
            <div className="flex items-center gap-2 mb-3">
              <User className="w-4 h-4" style={{ color: 'var(--brand-1)' }} />
              <h3 className="text-sm font-bold text-[var(--text)]">ข้อมูลสังกัดและตำแหน่ง</h3>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {infoPairs.map(([label, val]) => (
                <div
                  key={label}
                  className="rounded-xl px-3.5 py-2.5"
                  style={{
                    backgroundColor: 'var(--surface2)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <p className="text-[11px] text-[var(--muted)]">{label}</p>
                  <p className="text-sm font-semibold mt-0.5 break-words text-[var(--text)]">
                    {val || '—'}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* byType Breakdown */}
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
              key={`${person.id}-${selectedFY}-${sortDir}`}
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

      <PdfPreviewModal
        open={pdfOpen}
        onClose={() => setPdfOpen(false)}
        title="ตัวอย่างรายงานประวัติของฉัน (PDF A4)"
        subtitle={person ? `${fullName} · ${fyLabel(selectedFY)}` : undefined}
        html={pdfHtml}
        onGasExport={hasGasTemplate ? handleGasExport : undefined}
        gasExportLoading={gasExporting}
      />
    </div>
  );
}
