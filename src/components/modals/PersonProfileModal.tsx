import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDownUp,
  CalendarRange,
  ClipboardList,
  FileText,
  PieChart,
  Printer,
  User,
} from 'lucide-react';
import { ResponsiveModal } from '@/components/common/ResponsiveModal';
import { PagedTable, type PagedTableColumn } from '@/components/common/PagedTable';
import { BmaFlipLoader } from '@/components/common/BmaFlipLoader';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { useUiStore } from '@/stores/useUiStore';
import { toast } from '@/stores/useToastStore';
import { driveBridgeService } from '@/services/driveBridgeService';
import {
  personnelScoreService,
  type PersonAppointmentItem,
  type ScoredPersonnelRow,
} from '@/services/personnelScoreService';
import { fyLabel, fyShort } from '@/utils/fiscalYear';
import {
  GRAD_D,
  GRAD_L,
  formatFullName,
  formatPositionDisplay,
  getComPalettePair,
  getWorkColorMeta,
  nv,
  nvJoin,
} from '@/utils/formatters';
import { formatThaiDateShort } from '@/utils/thaiDate';

export interface PersonProfileModalProps {
  personId?: string | null;
  open?: boolean;
  fy?: string;
  initialData?: ScoredPersonnelRow | null;
  onClose?: () => void;
  onOpenProject?: (projectId: string) => void;
}

export function PersonProfileModal({
  personId: propPersonId,
  open: propOpen,
  fy: propFY,
  initialData = null,
  onClose,
  onOpenProject,
}: PersonProfileModalProps) {
  const theme = useOptionalTheme();
  const isDark = Boolean(theme?.isDark);
  const storePersonId = useUiStore((s) => s.activePersonProfileId);
  const storeFY = useUiStore((s) => s.selectedFY);
  const setActivePersonProfileId = useUiStore((s) => s.setActivePersonProfileId);
  const setActiveProjectProfileId = useUiStore((s) => s.setActiveProjectProfileId);

  const activePersonId = propPersonId !== undefined ? propPersonId : storePersonId;
  const isOpen = propOpen !== undefined ? propOpen : Boolean(activePersonId);
  const activeFY = propFY ?? storeFY;

  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');

  const handleClose = () => {
    if (onClose) onClose();
    else setActivePersonProfileId(null);
  };

  const handleOpenProject = (projectId: string) => {
    if (onOpenProject) {
      onOpenProject(projectId);
    } else {
      setActivePersonProfileId(null);
      setActiveProjectProfileId(projectId);
    }
  };

  const { data: fetchedPerson, isLoading } = useQuery({
    queryKey: ['commite-person-profile', activePersonId, activeFY],
    queryFn: () => personnelScoreService.getPersonProfileData(activePersonId!, activeFY),
    enabled: Boolean(isOpen && activePersonId && !initialData),
    staleTime: 30_000,
  });

  const person = initialData ?? fetchedPerson ?? null;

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

  const [heroFrom, heroTo] = (isDark ? GRAD_D : GRAD_L)[0];

  const columns: PagedTableColumn<PersonAppointmentItem>[] = useMemo(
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
          const label =
            row.workType === 'อื่นๆ' && row.workTypeOther ? row.workTypeOther : row.workType;
          return (
            <span
              className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap"
              style={{
                backgroundColor: `${color}1A`,
                color,
              }}
            >
              {label}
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
            className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold text-white"
            style={{ backgroundColor: 'var(--brand-2)' }}
          >
            {row.score}
          </span>
        ),
      },
      {
        key: 'file',
        label: 'คำสั่ง',
        tw: 'file',
        align: 'center',
        render: (row) =>
          row.fileId || row.fileUrl ? (
            <button
              type="button"
              title={row.orderNo ? `คำสั่ง ${row.orderNo}` : 'เปิดไฟล์คำสั่ง (PDF)'}
              onClick={(e) => {
                e.stopPropagation();
                const opened = driveBridgeService.openDrivePdf(row.fileId, row.fileUrl);
                if (!opened) toast.warning('ไม่มีไฟล์คำสั่งแนบ');
              }}
              className="inline-flex items-center justify-center p-1.5 rounded-lg hover:bg-[var(--chip)] transition-colors"
              style={{ color: 'var(--brand-1)' }}
            >
              <FileText className="w-4 h-4" />
            </button>
          ) : (
            <span className="text-[var(--muted)]">—</span>
          ),
      },
    ],
    [isDark]
  );

  const infoPairs = useMemo<Array<[string, string]>>(() => {
    if (!person) return [];
    return [
      ['คำนำหน้า', nv(person.prefix_name)],
      ['ชื่อ', nv(person.first_name)],
      ['นามสกุล', nv(person.last_name)],
      ['ประเภทบุคลากร', nv(person.position_type_name) || nv(person.employment_type_name)],
      ['ตำแหน่ง', nv(person.position_name)],
      ['ระดับ', nv(person.position_level_name)],
      ['สำนัก', nv(person.bureau_name)],
      ['สำนักงาน / กอง', nv(person.office_name)],
      ['ส่วน / ฝ่าย', nv(person.department_name)],
      ['กลุ่มงาน', nv(person.division_name)],
      ['สถานะ', nv(person.status_name)],
      [`คะแนนสะสม (${fyShort(activeFY)})`, String(person.score ?? 0)],
    ];
  }, [person, activeFY]);

  const fullName = person ? formatFullName(person) : '';
  const initialChar = (nv(person?.first_name) || fullName || '?').charAt(0);

  return (
    <ResponsiveModal
      open={isOpen}
      onClose={handleClose}
      title="โปรไฟล์บุคลากร"
      subtitle={fullName || undefined}
      icon="fa-user-circle"
      size="2xl"
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2 no-print">
          <button
            type="button"
            onClick={() => window.print()}
            className="bma-btn-outline"
          >
            <Printer className="w-4 h-4" />
            <span>พิมพ์หน้านี้</span>
          </button>
          <button type="button" onClick={handleClose} className="bma-btn-primary">
            ปิด
          </button>
        </div>
      }
    >
      {isLoading && !person ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3">
          <BmaFlipLoader size={64} />
          <p className="text-xs text-[var(--muted)]">กำลังโหลดข้อมูลโปรไฟล์บุคลากร...</p>
        </div>
      ) : !person ? (
        <div className="py-12 text-center text-sm text-[var(--muted)]">
          ไม่พบข้อมูลบุคลากร
        </div>
      ) : (
        <div className="space-y-5">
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
                  {formatPositionDisplay(person.position_name, person.position_level_name)}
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
                  <span>{fyLabel(activeFY)}</span>
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 mt-4">
              <div className="rounded-xl bg-white/15 px-3 py-2.5 text-center border border-white/15">
                <p className="text-2xl font-extrabold">{person.projectCount}</p>
                <p className="text-[11px] text-white/85">โครงการ</p>
              </div>
              <div className="rounded-xl bg-white/15 px-3 py-2.5 text-center border border-white/15">
                <p className="text-2xl font-extrabold">{person.jobs}</p>
                <p className="text-[11px] text-white/85">คณะ</p>
              </div>
              <div className="rounded-xl bg-white/15 px-3 py-2.5 text-center border border-white/15">
                <p className="text-2xl font-extrabold">{person.score}</p>
                <p className="text-[11px] text-white/85">คะแนน</p>
              </div>
            </div>
          </div>

          {/* 12-Cell InfoGrid */}
          <div>
            <div className="flex items-center gap-2 mb-2.5">
              <span
                className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
              >
                <User className="w-3.5 h-3.5" />
              </span>
              <h4 className="text-sm font-bold text-[var(--text)]">ข้อมูลส่วนบุคคล</h4>
              <div className="flex-1 h-px" style={{ backgroundColor: 'var(--border)' }} />
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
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

          {/* Summary by Committee Type */}
          {byTypeList.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-2.5">
                <span
                  className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                  style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
                >
                  <PieChart className="w-3.5 h-3.5" />
                </span>
                <h4 className="text-sm font-bold text-[var(--text)]">
                  สรุปตามประเภทคณะกรรมการ
                </h4>
                <div className="flex-1 h-px" style={{ backgroundColor: 'var(--border)' }} />
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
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
                        <p className="text-xs font-bold break-words text-[var(--text)]">
                          {entry.displayName}
                        </p>
                        <p className="text-[11px] text-[var(--muted)]">{entry.count} ครั้ง</p>
                      </div>
                      <span
                        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold text-white shrink-0"
                        style={{ backgroundColor: c0 }}
                      >
                        {entry.score}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Appointment History PagedTable */}
          <div>
            <div className="flex items-center gap-2 mb-2.5">
              <span
                className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
              >
                <ClipboardList className="w-3.5 h-3.5" />
              </span>
              <h4 className="text-sm font-bold text-[var(--text)]">
                ประวัติการได้รับแต่งตั้งเป็นคณะกรรมการ
              </h4>
              <div className="flex-1 h-px" style={{ backgroundColor: 'var(--border)' }} />
              <button
                type="button"
                onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
                className="bma-btn-outline !py-1 !px-2.5 !text-[11px] no-print"
              >
                <ArrowDownUp className="w-3.5 h-3.5" />
                <span>{sortDir === 'desc' ? 'ใหม่ → เก่า' : 'เก่า → ใหม่'}</span>
              </button>
            </div>

            <div className="bma-card overflow-hidden">
              <PagedTable
                key={`${person.id}-${activeFY}-${sortDir}`}
                columns={columns}
                rows={sortedHistory}
                rowKey={(row) => row.memberId}
                defaultPageSize={5}
                pageSizes={[5, 10, 20, 'all']}
                minWidth="860px"
                emptyMessage={`ไม่พบการแต่งตั้งใน${fyLabel(activeFY)}`}
                onRowClick={(row) => handleOpenProject(row.projectId)}
              />
            </div>
          </div>
        </div>
      )}
    </ResponsiveModal>
  );
}
