import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  FolderKanban,
  Info,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Unlock,
} from 'lucide-react';
import { BmaFlipLoader } from '@/components/common/BmaFlipLoader';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import { FyNoteBanner } from '@/components/common/FyNoteBanner';
import { SectionBar } from '@/components/common/SectionBar';
import { ProjectFormModal } from '@/components/projects/ProjectFormModal';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { QUERY_KEYS } from '@/lib/queryClient';
import { commiteService } from '@/services/commiteService';
import {
  getAdminScopeSummary,
  isCommiteAdminOrAbove,
  isCommiteSuperAdmin,
  resolveEffectiveCommiteAdminScope,
  useAuthStore,
} from '@/stores/useAuthStore';
import { confirmDialog } from '@/stores/useConfirmStore';
import { toast } from '@/stores/useToastStore';
import { useUiStore } from '@/stores/useUiStore';
import type { CommiteProject } from '@/types/commite.types';
import { formatFySeqLabel } from '@/utils/fiscalYear';
import {
  getComPalettePair,
  getWorkColorMeta,
  normalizeCommitteeDisplayName,
} from '@/utils/formatters';
import { formatThaiDateShort } from '@/utils/thaiDate';

export function ProjectsPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const theme = useOptionalTheme();
  const isDark = Boolean(theme?.isDark);

  const user = useAuthStore((s) => s.user);
  const personnel = useAuthStore((s) => s.personnel);
  const appPermission = useAuthStore((s) => s.appPermission);

  const selectedFY = useUiStore((s) => s.selectedFY);
  const setActiveProjectProfileId = useUiStore((s) => s.setActiveProjectProfileId);
  const showBlockingLoader = useUiStore((s) => s.showBlockingLoader);
  const hideBlockingLoader = useUiStore((s) => s.hideBlockingLoader);

  const [formOpen, setFormOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<CommiteProject | null>(null);

  const canWriteProject = useMemo(() => {
    if (isCommiteSuperAdmin(user, appPermission)) return true;
    if (isCommiteAdminOrAbove(user, appPermission)) {
      const scope = resolveEffectiveCommiteAdminScope(user, appPermission);
      return scope?.scope_level_no === 2;
    }
    return false;
  }, [user, appPermission]);

  const scopeSummary = useMemo(
    () =>
      getAdminScopeSummary(
        user,
        appPermission,
        personnel?.department_name || personnel?.office_name
      ),
    [user, appPermission, personnel]
  );

  // Load projects filtered by selectedFY
  const {
    data: projects = [],
    isLoading: isLoadingProjects,
    isFetching: isFetchingProjects,
    refetch: refetchProjects,
  } = useQuery({
    queryKey: ['projects', selectedFY],
    queryFn: () => commiteService.listProjects(selectedFY),
    staleTime: 30_000,
  });

  // Support deep-link ?edit=<projectId> from global ProjectProfileModal
  const editParam = searchParams.get('edit');
  useEffect(() => {
    if (!editParam || !canWriteProject) return;
    let cancelled = false;

    const openTarget = async () => {
      const localMatch = projects.find((p) => p.id === editParam);
      if (localMatch) {
        if (!cancelled) {
          setEditingProject(localMatch);
          setFormOpen(true);
          setSearchParams({}, { replace: true });
        }
        return;
      }
      try {
        const fetched = await commiteService.getProjectById(editParam);
        if (!cancelled && fetched) {
          setEditingProject(fetched);
          setFormOpen(true);
        }
      } finally {
        if (!cancelled) {
          setSearchParams({}, { replace: true });
        }
      }
    };

    void openTarget();
    return () => {
      cancelled = true;
    };
  }, [editParam, canWriteProject, projects, setSearchParams]);

  // Load committee types for COM_PALETTE seq coloring
  const { data: committeeTypes = [] } = useQuery({
    queryKey: ['commite-committee-types'],
    queryFn: () => commiteService.listCommitteeTypes(),
    staleTime: 60_000,
  });

  // Load app settings to check folderOrder
  const { data: settings = {}, isFetched: isSettingsFetched } = useQuery({
    queryKey: ['commite-settings'],
    queryFn: () => commiteService.listSettings(),
    staleTime: 60_000,
  });

  const folderOrder = String(settings.folderOrder || settings.folder_order || '').trim();
  const showMissingFolderWarn = isSettingsFetched && !folderOrder;

  const ctypeSeqMap = useMemo(() => {
    const map = new Map<string, number>();
    committeeTypes.forEach((ct, idx) => {
      map.set(ct.name, Number(ct.seq ?? idx));
    });
    return map;
  }, [committeeTypes]);

  const handleOpenCreate = () => {
    if (!canWriteProject) {
      toast.warning('ขอบเขตสิทธิ์ของท่านไม่สามารถเพิ่มโครงการได้');
      return;
    }
    setEditingProject(null);
    setFormOpen(true);
  };

  const handleOpenEdit = (proj: CommiteProject) => {
    if (!canWriteProject) {
      toast.warning('ขอบเขตสิทธิ์ของท่านไม่สามารถแก้ไขโครงการได้');
      return;
    }
    setEditingProject(proj);
    setFormOpen(true);
  };

  const handleDeleteProject = async (proj: CommiteProject) => {
    if (!canWriteProject) {
      toast.warning('ขอบเขตสิทธิ์ของท่านไม่สามารถลบโครงการได้');
      return;
    }
    const seqLabel = proj.seq_label || formatFySeqLabel(proj.fy_seq, proj.fy);
    const totalMembers = (proj.committees ?? []).reduce(
      (sum, c) => sum + (c.members?.length ?? 0),
      0
    );

    const confirmed = await confirmDialog({
      variant: 'danger',
      title: 'ยืนยันการลบโครงการ?',
      subtitle: 'การดำเนินการนี้ไม่สามารถย้อนกลับได้',
      message: 'โครงการ คณะกรรมการ และรายชื่อกรรมการทั้งหมดในโครงการนี้จะถูกลบออกจากระบบ',
      targetCard: {
        title: proj.name,
        badge: `ลำดับ ${seqLabel}`,
        subtitle: `${proj.committees?.length ?? 0} คณะกรรมการ · ${totalMembers} คน`,
      },
      confirmText: 'ลบโครงการ',
      cancelText: 'ยกเลิก',
    });

    if (!confirmed) return;

    showBlockingLoader('กำลังลบโครงการ...');
    try {
      await commiteService.deleteProject(proj.id);
      if (useUiStore.getState().activeProjectProfileId === proj.id) {
        setActiveProjectProfileId(null);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['projects'] }),
        queryClient.invalidateQueries({ queryKey: ['members'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
        queryClient.invalidateQueries({ queryKey: ['commiteapp', 'audit_logs'] }),
        queryClient.invalidateQueries({ queryKey: ['commite-project-detail'] }),
        queryClient.invalidateQueries({ queryKey: ['commite-person-profile'] }),
        queryClient.invalidateQueries({ queryKey: ['commite-scored-personnel'] }),
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.projects }),
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.appointments }),
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.committeeScores }),
      ]);
      toast.success(`ลบโครงการ "${proj.name}" เรียบร้อยแล้ว`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถลบโครงการได้';
      toast.error(msg);
    } finally {
      hideBlockingLoader();
    }
  };

  const columns: DataTableColumn<CommiteProject>[] = useMemo(() => {
    const baseCols: DataTableColumn<CommiteProject>[] = [
      {
        key: 'seq',
        label: 'ลำดับ',
        tw: 'seq',
        align: 'center',
        sortValue: (p) => Number(p.seq || 0),
        searchValue: (p) => p.seq_label || formatFySeqLabel(p.fy_seq, p.fy),
        render: (p) => {
          const label = p.seq_label || formatFySeqLabel(p.fy_seq, p.fy);
          return (
            <span
              className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-full text-xs font-extrabold text-white whitespace-nowrap"
              style={{ background: 'linear-gradient(135deg, var(--brand-1), var(--brand-2))' }}
            >
              {label}
            </span>
          );
        },
      },
      {
        key: 'name',
        label: 'ชื่อโครงการ / กิจกรรม',
        sortValue: (p) => p.name || '',
        searchValue: (p) =>
          [
            p.name,
            p.detail,
            ...(p.tags ?? []),
            ...(p.committees ?? []).map((c) => normalizeCommitteeDisplayName(c.ctype, c.ctype_other)),
          ]
            .filter(Boolean)
            .join(' '),
        render: (p) => {
          const committees = p.committees ?? [];
          return (
            <div className="space-y-1.5 min-w-[220px]">
              <div
                className="font-bold text-sm leading-snug break-words hover:underline flex flex-wrap items-center gap-1.5"
                style={{ color: 'var(--brand-1)' }}
              >
                <span>{p.name}</span>
                {p.allow_same_tor_inspect && (
                  <span
                    className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200 no-underline"
                    title="วงเงินไม่เกิน 100,000 บาท (อนุญาตให้กรรมการร่างขอบเขตฯ/ราคากลาง และตรวจรับพัสดุ เป็นคนเดียวกันได้)"
                  >
                    ≤ 100,000 บ.
                  </span>
                )}
              </div>

              {/* Project Tags */}
              <div className="flex flex-wrap gap-1">
                {p.tags && p.tags.length > 0 ? (
                  p.tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold"
                      style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
                    >
                      {tag}
                    </span>
                  ))
                ) : (
                  <span className="text-[10.5px] text-[var(--muted)]">— ไม่ระบุแท็ก —</span>
                )}
              </div>

              {/* Committee Color Chips */}
              {committees.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {committees.map((c, ci) => {
                    const seqForColor = ctypeSeqMap.has(c.ctype)
                      ? ctypeSeqMap.get(c.ctype)!
                      : ci;
                    const [c0] = getComPalettePair(seqForColor, isDark);
                    const label = normalizeCommitteeDisplayName(c.ctype, c.ctype_other).replace(
                      /^คณะกรรมการ/,
                      ''
                    );
                    return (
                      <span
                        key={c.id || `${p.id}-c-${ci}`}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold text-white"
                        style={{ backgroundColor: c0 }}
                      >
                        {c.unlock && <Unlock className="w-2.5 h-2.5 shrink-0" />}
                        <span>
                          {label || c.group_key} ({c.times})
                        </span>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          );
        },
      },
      {
        key: 'work_type',
        label: 'ประเภทงาน',
        tw: 'work',
        sortValue: (p) =>
          p.work_type === 'อื่นๆ' && p.work_type_other ? p.work_type_other : p.work_type,
        searchValue: (p) => `${p.work_type} ${p.work_type_other} ${p.nature}`,
        render: (p) => {
          const meta = getWorkColorMeta(p.work_type);
          const color = isDark ? meta.d : meta.l;
          const label =
            p.work_type === 'อื่นๆ' && p.work_type_other ? p.work_type_other : p.work_type;
          return (
            <div>
              <span
                className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap"
                style={{
                  backgroundColor: `${color}1f`,
                  color,
                }}
              >
                {label}
              </span>
              <div className="text-[10.5px] text-[var(--muted)] mt-1 whitespace-nowrap">
                {p.nature || '-'}
              </div>
            </div>
          );
        },
      },
      {
        key: 'proj_date',
        label: 'วันที่อนุมัติ',
        tw: 'date',
        sortValue: (p) => p.proj_date || '',
        render: (p) => (
          <span className="whitespace-nowrap text-xs text-[var(--text)]">
            {formatThaiDateShort(p.proj_date)}
          </span>
        ),
      },
      {
        key: 'coms',
        label: 'คณะฯ',
        width: '76px',
        align: 'center',
        sortValue: (p) => p.committees?.length ?? 0,
        render: (p) => (
          <span className="text-xs font-semibold whitespace-nowrap">
            {p.committees?.length ?? 0} ชุด
          </span>
        ),
      },
      {
        key: 'members',
        label: 'กรรมการ',
        width: '86px',
        align: 'center',
        sortValue: (p) =>
          (p.committees ?? []).reduce((sum, c) => sum + (c.members?.length ?? 0), 0),
        render: (p) => {
          const count = (p.committees ?? []).reduce(
            (sum, c) => sum + (c.members?.length ?? 0),
            0
          );
          return <span className="text-xs font-semibold whitespace-nowrap">{count} คน</span>;
        },
      },
    ];

    if (canWriteProject) {
      baseCols.push({
        key: 'actions',
        label: 'จัดการ',
        tw: 'action',
        align: 'center',
        sortable: false,
        render: (p) => (
          <div
            className="inline-flex items-center justify-center gap-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => handleOpenEdit(p)}
              aria-label={`แก้ไข ${p.name}`}
              title="แก้ไขโครงการ"
              className="p-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-800 dark:bg-amber-900/50 dark:hover:bg-amber-900/80 dark:text-amber-300 transition cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                void handleDeleteProject(p);
              }}
              aria-label={`ลบ ${p.name}`}
              title="ลบโครงการ"
              className="p-1.5 rounded-lg bg-red-100 hover:bg-red-200 text-red-700 dark:bg-red-950/60 dark:hover:bg-red-950/90 dark:text-red-300 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ),
      });
    }

    return baseCols;
  }, [canWriteProject, ctypeSeqMap, isDark]);

  return (
    <div className="space-y-4">
      <SectionBar
        title="โครงการ / กิจกรรม"
        subtitle="จัดการรายการโครงการ คำสั่งแต่งตั้งคณะกรรมการ และเอกสารแนบ"
        icon={FolderKanban}
        right={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void refetchProjects();
              }}
              disabled={isFetchingProjects}
              aria-label="รีเฟรชรายการโครงการ"
              title="รีเฟรชข้อมูล"
              className="bma-btn-outline !py-2 !px-3 disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isFetchingProjects ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">รีเฟรช</span>
            </button>
            {canWriteProject && (
              <button type="button" onClick={handleOpenCreate} className="bma-btn-primary">
                <Plus className="w-4 h-4" />
                <span>เพิ่มโครงการ</span>
              </button>
            )}
          </div>
        }
      />

      {/* Fiscal Year Note Banner */}
      <FyNoteBanner className="!mb-0" />

      {/* Red Warning Banner if folderOrder is empty */}
      {showMissingFolderWarn && (
        <div
          className="bma-card px-4 py-3 text-xs flex items-start gap-2.5 text-red-700 dark:text-red-300"
          style={{ borderLeft: '4px solid #DC2626' }}
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
          <div className="leading-relaxed">
            <strong>ยังไม่ได้ตั้งค่าโฟลเดอร์เอกสารคำสั่ง (folderOrder)</strong> — จะไม่สามารถแนบไฟล์คำสั่ง
            PDF ได้ กรุณาไปที่ <strong>ตั้งค่าระบบ › ตั้งค่าทั่วไป → โฟลเดอร์ Google Drive</strong> ก่อน
          </div>
        </div>
      )}

      {/* Blue Read-Only Notice if !canWriteProject */}
      {!canWriteProject && (
        <div
          className="bma-card px-4 py-3 text-xs flex items-start gap-2.5 text-blue-800 dark:text-blue-200"
          style={{ borderLeft: '4px solid #2563EB' }}
        >
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
          <div className="leading-relaxed">
            ขอบเขตสิทธิ์ของท่าน (<strong>{scopeSummary.levelLabel}</strong>)
            สามารถดูรายละเอียดโครงการได้อย่างเดียว ไม่สามารถเพิ่ม แก้ไข หรือลบโครงการได้
          </div>
        </div>
      )}

      {/* Amber Rule Summary Banner (Rules ① ② ③) */}
      <div
        className="bma-card px-4 py-3.5 text-xs leading-relaxed text-[var(--muted)]"
        style={{ borderLeft: '4px solid #F59E0B' }}
      >
        <div>
          <strong style={{ color: 'var(--brand-1)' }}>เงื่อนไขระบบ :</strong>{' '}
          ① ผู้ที่เป็นคณะกรรมการในโครงการล่าสุด (ทุกประเภท) ต้องเว้น 1 โครงการ · ② 1 คน
          เป็นได้เพียง 1 คณะฯ ต่อ 1 โครงการ · ③ ห้ามเลือกประเภทคณะกรรมการซ้ำในโครงการเดียวกัน
        </div>
        <div className="mt-1 font-medium text-[#7C3AED] dark:text-purple-300">
          ลำดับโครงการนับใหม่ทุกปีงบประมาณ (เช่น 1/69) · คลิกที่แถวเพื่อดูรายละเอียดโครงการ
        </div>
      </div>

      {/* Projects DataTable */}
      {isLoadingProjects ? (
        <div className="bma-card py-16 flex flex-col items-center justify-center gap-3">
          <BmaFlipLoader size={64} />
          <p className="text-xs text-[var(--muted)]">กำลังโหลดรายการโครงการ...</p>
        </div>
      ) : (
        <DataTable
          columns={columns}
          rows={projects}
          rowKey={(p) => p.id}
          defaultSortKey="seq"
          defaultSortDir="desc"
          defaultPageSize={5}
          pageSizes={[5, 10, 15, 20, 25, 'all']}
          searchable
          searchPlaceholder="ค้นหาโครงการ / แท็ก / ประเภทคณะกรรมการ..."
          onRowClick={(p) => setActiveProjectProfileId(p.id)}
          emptyMessage="ยังไม่มีรายการโครงการในปีงบประมาณที่เลือก"
          minWidth="720px"
        />
      )}

      {/* Create / Edit Project Form Modal */}
      <ProjectFormModal
        open={formOpen}
        project={editingProject}
        onClose={() => {
          setFormOpen(false);
          setEditingProject(null);
        }}
      />
    </div>
  );
}
