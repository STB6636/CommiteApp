import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileText, Pencil, Tag, Unlock, UsersRound } from 'lucide-react';
import { ResponsiveModal } from '@/components/common/ResponsiveModal';
import { PagedTable, type PagedTableColumn } from '@/components/common/PagedTable';
import { BmaFlipLoader } from '@/components/common/BmaFlipLoader';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import {
  isCommiteAdminOrAbove,
  isCommiteSuperAdmin,
  resolveEffectiveCommiteAdminScope,
  useAuthStore,
} from '@/stores/useAuthStore';
import { useUiStore } from '@/stores/useUiStore';
import { toast } from '@/stores/useToastStore';
import { commiteService } from '@/services/commiteService';
import { driveBridgeService } from '@/services/driveBridgeService';
import { portalDirectoryService } from '@/services/portalDirectoryService';
import { formatFySeqLabel } from '@/utils/fiscalYear';
import {
  GRAD_D,
  GRAD_L,
  formatFullName,
  getComPalettePair,
  normalizeCommitteeDisplayName,
  nvJoin,
} from '@/utils/formatters';
import { formatThaiDateShort } from '@/utils/thaiDate';
import type {
  CommiteMember,
  CommitePersonnelPoolRow,
  CommiteProject,
} from '@/types/commite.types';

export interface ProjectProfileModalProps {
  projectId?: string | null;
  open?: boolean;
  initialProject?: CommiteProject | null;
  canWriteProject?: boolean;
  onClose?: () => void;
  onOpenPerson?: (personId: string) => void;
  onEditProject?: (projectId: string) => void;
}

interface HydratedMemberRow {
  id: string;
  personId: string;
  personName: string;
  positionLabel: string;
  unitLabel: string;
}

export function ProjectProfileModal({
  projectId: propProjectId,
  open: propOpen,
  initialProject = null,
  canWriteProject: propCanWrite,
  onClose,
  onOpenPerson,
  onEditProject,
}: ProjectProfileModalProps) {
  const theme = useOptionalTheme();
  const isDark = Boolean(theme?.isDark);
  const user = useAuthStore((s) => s.user);
  const appPermission = useAuthStore((s) => s.appPermission);

  const storeProjectId = useUiStore((s) => s.activeProjectProfileId);
  const setActiveProjectProfileId = useUiStore((s) => s.setActiveProjectProfileId);
  const setActivePersonProfileId = useUiStore((s) => s.setActivePersonProfileId);

  const activeProjectId = propProjectId !== undefined ? propProjectId : storeProjectId;
  const isOpen = propOpen !== undefined ? propOpen : Boolean(activeProjectId);

  const derivedCanWrite = useMemo(() => {
    if (isCommiteSuperAdmin(user, appPermission)) return true;
    if (isCommiteAdminOrAbove(user, appPermission)) {
      const scope = resolveEffectiveCommiteAdminScope(user, appPermission);
      return scope?.scope_level_no === 2;
    }
    return false;
  }, [user, appPermission]);

  const canWrite = propCanWrite !== undefined ? propCanWrite : derivedCanWrite;

  const handleClose = () => {
    if (onClose) onClose();
    else setActiveProjectProfileId(null);
  };

  const handleOpenPerson = (personId: string) => {
    if (onOpenPerson) {
      onOpenPerson(personId);
    } else {
      setActiveProjectProfileId(null);
      setActivePersonProfileId(personId);
    }
  };

  const { data: fetchedProject, isLoading } = useQuery({
    queryKey: ['commite-project-detail', activeProjectId],
    queryFn: () => commiteService.getProjectById(activeProjectId!),
    enabled: Boolean(isOpen && activeProjectId && !initialProject),
    staleTime: 30_000,
  });

  const { data: personnelPool = [] } = useQuery({
    queryKey: ['commite-personnel-pool', 'all'],
    queryFn: () => portalDirectoryService.getPersonnelPool({ includeAll: true }),
    enabled: Boolean(isOpen),
    staleTime: 60_000,
  });

  const { data: committeeTypes = [] } = useQuery({
    queryKey: ['commite-committee-types'],
    queryFn: () => commiteService.listCommitteeTypes(),
    enabled: Boolean(isOpen),
    staleTime: 60_000,
  });

  const project = initialProject ?? fetchedProject ?? null;

  const personById = useMemo(() => {
    const map = new Map<string, CommitePersonnelPoolRow>();
    for (const p of personnelPool) {
      map.set(p.id, p);
    }
    return map;
  }, [personnelPool]);

  const ctypeColorMap = useMemo(() => {
    const map = new Map<string, number>();
    committeeTypes.forEach((ct, idx) => {
      map.set(ct.name, idx % 4);
    });
    return map;
  }, [committeeTypes]);

  const memberColumns: PagedTableColumn<HydratedMemberRow>[] = useMemo(
    () => [
      {
        key: 'no',
        label: 'ที่',
        tw: 'no',
        align: 'center',
        render: (_r, idx) => <span className="text-xs text-[var(--muted)]">{idx + 1}</span>,
      },
      {
        key: 'personName',
        label: 'ชื่อ-นามสกุล',
        tw: 'name',
        render: (row) => (
          <span
            className="font-semibold hover:underline break-words"
            style={{ color: 'var(--brand-1)' }}
          >
            {row.personName}
          </span>
        ),
      },
      {
        key: 'positionLabel',
        label: 'ตำแหน่ง / ระดับ',
        tw: 'position',
        render: (row) => (
          <span className="text-xs text-[var(--muted)] break-words">{row.positionLabel}</span>
        ),
      },
      {
        key: 'unitLabel',
        label: 'สังกัด',
        render: (row) => (
          <span className="text-xs text-[var(--muted)] break-words">{row.unitLabel}</span>
        ),
      },
    ],
    []
  );

  const [heroFrom, heroTo] = (isDark ? GRAD_D : GRAD_L)[1];

  const committees = project?.committees ?? [];
  const totalMembers = committees.reduce((sum, c) => sum + (c.members?.length ?? 0), 0);
  const seqLabel = project
    ? project.seq_label || formatFySeqLabel(project.fy_seq, project.fy)
    : '-';
  const workLabel = project
    ? project.work_type === 'อื่นๆ' && project.work_type_other
      ? project.work_type_other
      : project.work_type
    : '-';

  return (
    <ResponsiveModal
      open={isOpen}
      onClose={handleClose}
      title="โปรไฟล์โครงการ / กิจกรรม"
      subtitle={project?.name || undefined}
      icon="fa-folder-open"
      size="2xl"
      footer={
        <div className="flex items-center justify-end gap-2 no-print">
          <button type="button" onClick={handleClose} className="bma-btn-outline">
            ปิด
          </button>
          {canWrite && project && (
            <button
              type="button"
              onClick={() => {
                if (onEditProject) {
                  onEditProject(project.id);
                } else {
                  toast.info('กรุณาเปิดแก้ไขจากหน้าจัดการโครงการ');
                }
              }}
              className="bma-btn-primary"
            >
              <Pencil className="w-4 h-4" />
              <span>แก้ไขรายละเอียด</span>
            </button>
          )}
        </div>
      }
    >
      {isLoading && !project ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3">
          <BmaFlipLoader size={64} />
          <p className="text-xs text-[var(--muted)]">กำลังโหลดข้อมูลโครงการ...</p>
        </div>
      ) : !project ? (
        <div className="py-12 text-center text-sm text-[var(--muted)]">
          ไม่พบข้อมูลโครงการ
        </div>
      ) : (
        <div className="space-y-4">
          {/* Gradient Hero Card */}
          <div
            className="rounded-2xl p-5 text-white shadow-md"
            style={{ background: `linear-gradient(135deg, ${heroFrom}, ${heroTo})` }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-white/25 text-white">
                ลำดับที่ {seqLabel}
              </span>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-white/25 text-white">
                {workLabel}
              </span>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-white/25 text-white">
                {project.nature || '-'}
              </span>
              {project.allow_same_tor_inspect && (
                <span
                  className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100/95 text-emerald-900"
                  title="วงเงินไม่เกิน 100,000 บาท (อนุญาตให้กรรมการร่างขอบเขตฯ/ราคากลาง และตรวจรับพัสดุ เป็นคนเดียวกันได้)"
                >
                  ≤ 100,000 บ.
                </span>
              )}
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-white/25 text-white ml-auto">
                อนุมัติ {formatThaiDateShort(project.proj_date)}
              </span>
            </div>

            <p className="text-xl font-extrabold mt-3 break-words leading-snug">{project.name}</p>
            <p className="text-xs text-white/90 mt-1 break-words whitespace-pre-line">
              {project.detail || '— ไม่มีรายละเอียด —'}
            </p>

            <div className="flex flex-wrap gap-6 mt-4">
              <div>
                <p className="text-2xl font-extrabold">{committees.length}</p>
                <p className="text-[11px] text-white/85">คณะกรรมการ</p>
              </div>
              <div>
                <p className="text-2xl font-extrabold">{totalMembers}</p>
                <p className="text-[11px] text-white/85">รายชื่อทั้งหมด</p>
              </div>
            </div>
          </div>

          {/* Tags Box */}
          <div
            className="rounded-xl p-3.5"
            style={{
              backgroundColor: 'var(--surface2)',
              border: '1px solid var(--border)',
            }}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--muted)] mb-2">
              <Tag className="w-3.5 h-3.5" />
              <span>แท็กรายละเอียดโครงการ</span>
            </div>
            {project.tags && project.tags.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {project.tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold"
                    style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
                  >
                    {tag}
                  </span>
                ))}
              </div>
            ) : (
              <span className="text-xs text-[var(--muted)]">— ไม่ระบุแท็ก —</span>
            )}
          </div>

          {/* Color-Coded Committee Cards */}
          <div className="space-y-3">
            {committees.length === 0 ? (
              <div className="bma-card p-8 text-center text-sm text-[var(--muted)]">
                ยังไม่มีคณะกรรมการ
              </div>
            ) : (
              committees.map((com, ci) => {
                const colorIdx = ctypeColorMap.get(com.ctype) ?? ci;
                const [c0, c1] = getComPalettePair(colorIdx, isDark);
                const displayName = normalizeCommitteeDisplayName(com.ctype, com.ctype_other);

                const memberRows: HydratedMemberRow[] = (com.members ?? []).map(
                  (m: CommiteMember) => {
                    const p = personById.get(m.person_id);
                    const personName =
                      m.person_name || (p ? formatFullName(p) : '') || m.person_id;
                    const positionLabel =
                      nvJoin(
                        [
                          m.position_name ?? p?.position_name,
                          m.position_level_name ?? p?.position_level_name,
                        ],
                        ' '
                      ) || '-';
                    const unitLabel =
                      m.unit_label ||
                      nvJoin([p?.office_name, p?.department_name, p?.division_name], ' › ') ||
                      '-';
                    return {
                      id: m.id,
                      personId: m.person_id,
                      personName,
                      positionLabel,
                      unitLabel,
                    };
                  }
                );

                return (
                  <div
                    key={com.id}
                    className="rounded-2xl overflow-hidden"
                    style={{ border: '1px solid var(--border)' }}
                  >
                    <div
                      className="px-4 py-2.5 text-white flex flex-wrap items-center gap-2"
                      style={{ background: `linear-gradient(120deg, ${c0}, ${c1})` }}
                    >
                      <UsersRound className="w-4 h-4 shrink-0" />
                      <span className="text-sm font-bold break-words">{displayName}</span>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/25 text-white">
                        {com.times} ครั้ง
                      </span>
                      {com.unlock && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/25 text-white">
                          <Unlock className="w-3 h-3" />
                          <span>ปลดล็อก</span>
                        </span>
                      )}
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/25 text-white ml-auto">
                        {memberRows.length} คน
                      </span>
                    </div>

                    <div
                      className="px-4 py-2.5 flex flex-wrap items-center gap-3 text-xs text-[var(--muted)]"
                      style={{
                        backgroundColor: 'var(--surface2)',
                        borderBottom: '1px solid var(--border)',
                      }}
                    >
                      <span>
                        <strong className="text-[var(--text)]">เลขที่คำสั่ง :</strong>{' '}
                        {com.order_no || '-'}
                      </span>
                      <span>
                        <strong className="text-[var(--text)]">ลงวันที่ :</strong>{' '}
                        {formatThaiDateShort(com.order_date)}
                      </span>
                      {com.file_id || com.file_url ? (
                        <button
                          type="button"
                          onClick={() => {
                            const opened = driveBridgeService.openDrivePdf(
                              com.file_id,
                              com.file_url
                            );
                            if (!opened) toast.warning('ไม่มีไฟล์แนบ');
                          }}
                          className="bma-btn-outline !py-1 !px-2.5 !text-[11px] ml-auto"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>เปิดไฟล์คำสั่ง (PDF)</span>
                        </button>
                      ) : (
                        <span
                          className="ml-auto inline-flex items-center px-2 py-0.5 rounded-full text-[11px]"
                          style={{
                            backgroundColor: 'var(--surface)',
                            color: 'var(--muted)',
                            border: '1px solid var(--border)',
                          }}
                        >
                          ไม่มีไฟล์แนบ
                        </span>
                      )}
                    </div>

                    <PagedTable
                      columns={memberColumns}
                      rows={memberRows}
                      rowKey={(row) => row.id}
                      defaultPageSize={5}
                      pageSizes={[5, 10, 'all']}
                      minWidth="580px"
                      emptyMessage="ไม่มีรายชื่อ"
                      onRowClick={(row) => handleOpenPerson(row.personId)}
                    />
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </ResponsiveModal>
  );
}
