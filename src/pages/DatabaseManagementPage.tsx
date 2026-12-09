import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FolderKanban,
  History,
  ListOrdered,
  RefreshCw,
  ServerCog,
  ShieldAlert,
  SlidersHorizontal,
  Tags,
  Trash2,
  Users,
  UsersRound,
} from 'lucide-react';
import { commiteService } from '@/services/commiteService';
import { portalDirectoryService } from '@/services/portalDirectoryService';
import { confirmDialog } from '@/stores/useConfirmStore';
import { toast } from '@/stores/useToastStore';
import { BmaFlipLoader } from '@/components/common/BmaFlipLoader';
import { formatThaiDateTime } from '@/utils/thaiDate';

type PurgeMode = 'test_transactions' | 'audit_logs_only';

const REQUIRED_CONFIRM_PHRASE = 'DELETE TEST DATA';

export function DatabaseManagementPage() {
  const queryClient = useQueryClient();
  const [purgeMode, setPurgeMode] = useState<PurgeMode>('test_transactions');
  const [confirmText, setConfirmText] = useState('');
  const [isBackfilling, setIsBackfilling] = useState(false);
  const [isPurging, setIsPurging] = useState(false);

  const {
    data: health,
    isLoading: isLoadingHealth,
    isFetching: isFetchingHealth,
    error: healthError,
    refetch: refetchHealth,
  } = useQuery({
    queryKey: ['commiteapp', 'db_health'],
    queryFn: () => commiteService.getDbHealth(),
    staleTime: 30_000,
  });

  const {
    data: portalPersonnel = [],
    isFetching: isFetchingPersonnel,
    refetch: refetchPersonnel,
  } = useQuery({
    queryKey: ['commiteapp', 'portal_personnel_all'],
    queryFn: () => portalDirectoryService.getPersonnelPool({ includeAll: true }),
    staleTime: 60_000,
  });

  const handleRefresh = async () => {
    await Promise.all([refetchHealth(), refetchPersonnel()]);
    toast.success('รีเฟรชสถานะฐานข้อมูลเรียบร้อยแล้ว');
  };

  const handleBackfillFySeq = async () => {
    if (isBackfilling) return;
    const confirmed = await confirmDialog({
      variant: 'warning',
      title: 'จัดเรียงลำดับ fy_seq ใหม่?',
      message:
        'ระบบจะคำนวณและจัดเรียงลำดับโครงการประจำปีงบประมาณ (fy_seq) ใหม่ทั้งหมดตามวันที่อนุมัติโครงการ',
      confirmText: 'จัดเรียงลำดับใหม่',
      cancelText: 'ยกเลิก',
    });
    if (!confirmed) return;

    setIsBackfilling(true);
    try {
      const res = await commiteService.backfillFySeq();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['commiteapp', 'db_health'] }),
        queryClient.invalidateQueries({ queryKey: ['projects'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
      toast.success(
        `จัดเรียงลำดับ fy_seq ใหม่เรียบร้อยแล้ว (${res.updated_projects.toLocaleString('th-TH')} โครงการ ใน ${res.fy_count} ปีงบประมาณ)`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถจัดเรียงลำดับ fy_seq ได้';
      toast.error(msg);
    } finally {
      setIsBackfilling(false);
    }
  };

  const isConfirmPhraseValid = confirmText.trim() === REQUIRED_CONFIRM_PHRASE;

  const handlePurge = async () => {
    if (isPurging || !isConfirmPhraseValid) return;

    const modeTitle =
      purgeMode === 'test_transactions'
        ? 'ล้างข้อมูลทดสอบทั้งหมด (โครงการ คณะกรรมการ สมาชิก และ Activity Log)'
        : 'ล้างเฉพาะประวัติการใช้งาน (Activity Log)';

    const modeDesc =
      purgeMode === 'test_transactions'
        ? 'ข้อมูลโครงการ คณะกรรมการ รายชื่อสมาชิก และประวัติการใช้งานทั้งหมดจะถูกลบอย่างถาวร (คง Master Data เช่น ประเภทคณะกรรมการ แท็กโครงการ และตั้งค่าระบบไว้)'
        : 'ประวัติการใช้งาน (audit_logs) ทั้งหมดจะถูกลบอย่างถาวร โดยไม่กระทบข้อมูลโครงการและคณะกรรมการ';

    const confirmed = await confirmDialog({
      variant: 'danger',
      title: `ยืนยัน: ${modeTitle}?`,
      message: `${modeDesc} — การดำเนินการนี้ไม่สามารถย้อนกลับได้`,
      confirmText: 'ยืนยันล้างข้อมูลถาวร',
      cancelText: 'ยกเลิก',
    });
    if (!confirmed) return;

    setIsPurging(true);
    try {
      const res = await commiteService.purgeTestData(purgeMode);
      setConfirmText('');
      await queryClient.invalidateQueries();
      const summary =
        purgeMode === 'test_transactions'
          ? `ลบโครงการ ${res.deleted.projects ?? 0} · คณะฯ ${res.deleted.committees ?? 0} · สมาชิก ${res.deleted.committee_members ?? 0} · Log ${res.deleted.audit_logs}`
          : `ลบประวัติการใช้งาน ${res.deleted.audit_logs} รายการ`;
      toast.success(`ล้างข้อมูลเรียบร้อยแล้ว (${summary})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถล้างข้อมูลได้';
      toast.error(msg);
    } finally {
      setIsPurging(false);
    }
  };

  const tableStats = [
    {
      key: 'projects',
      label: 'โครงการ / กิจกรรม',
      table: 'commiteapp.projects',
      count: health?.counts.projects ?? 0,
      icon: FolderKanban,
    },
    {
      key: 'committees',
      label: 'คณะกรรมการ',
      table: 'commiteapp.committees',
      count: health?.counts.committees ?? 0,
      icon: UsersRound,
    },
    {
      key: 'committee_members',
      label: 'รายชื่อกรรมการ',
      table: 'commiteapp.committee_members',
      count: health?.counts.committee_members ?? 0,
      icon: Users,
    },
    {
      key: 'committee_types',
      label: 'ประเภทคณะกรรมการ',
      table: 'commiteapp.committee_types',
      count: health?.counts.committee_types ?? 0,
      icon: ListOrdered,
    },
    {
      key: 'project_tags',
      label: 'แท็กโครงการ',
      table: 'commiteapp.project_tags',
      count: health?.counts.project_tags ?? 0,
      icon: Tags,
    },
    {
      key: 'app_settings',
      label: 'ตั้งค่าระบบ',
      table: 'commiteapp.app_settings',
      count: health?.counts.app_settings ?? 0,
      icon: ServerCog,
    },
    {
      key: 'user_preferences',
      label: 'ตั้งค่าผู้ใช้',
      table: 'commiteapp.user_preferences',
      count: health?.counts.user_preferences ?? 0,
      icon: SlidersHorizontal,
    },
    {
      key: 'audit_logs',
      label: 'ประวัติการใช้งาน',
      table: 'commiteapp.audit_logs',
      count: health?.counts.audit_logs ?? 0,
      icon: History,
    },
    {
      key: 'portal_personnel',
      label: 'บุคลากร Portal SSO',
      table: 'public.personnel (pool)',
      count: portalPersonnel.length,
      icon: Database,
    },
  ];

  const integrityItems = [
    {
      key: 'orphan_projects',
      label: 'โครงการที่ไม่มีคณะกรรมการ (orphan_projects)',
      value: health?.integrity.orphan_projects ?? 0,
      isIssue: (health?.integrity.orphan_projects ?? 0) > 0,
    },
    {
      key: 'empty_committees',
      label: 'คณะกรรมการที่ไม่มีสมาชิก (empty_committees)',
      value: health?.integrity.empty_committees ?? 0,
      isIssue: (health?.integrity.empty_committees ?? 0) > 0,
    },
    {
      key: 'missing_fy_seq',
      label: 'โครงการที่ยังไม่มีลำดับ fy_seq (missing_fy_seq)',
      value: health?.integrity.missing_fy_seq ?? 0,
      isIssue: (health?.integrity.missing_fy_seq ?? 0) > 0,
    },
    {
      key: 'total_fys',
      label: 'จำนวนปีงบประมาณที่มีข้อมูล (total_fys)',
      value: health?.integrity.total_fys ?? 0,
      isIssue: false,
    },
  ];

  return (
    <div className="space-y-6 pb-8">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[var(--text)] flex items-center gap-2">
            <Database className="w-5 h-5" style={{ color: 'var(--brand-1)' }} />
            <span>จัดการฐานข้อมูล</span>
          </h1>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            ตรวจสอบสถานะสุขภาพฐานข้อมูล ความสมบูรณ์ของข้อมูล และล้างข้อมูลทดสอบ (เฉพาะ SuperAdmin)
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={isFetchingHealth || isFetchingPersonnel}
          className="bma-btn-outline disabled:opacity-50"
        >
          <RefreshCw
            className={`w-4 h-4 ${isFetchingHealth || isFetchingPersonnel ? 'animate-spin' : ''}`}
          />
          <span>รีเฟรชสถานะ</span>
        </button>
      </div>

      {/* Section 1: Database Health Check */}
      <section className="bma-card p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[var(--text)]">
              สถานะฐานข้อมูล (Database Health Check)
            </h2>
            <p className="text-xs text-[var(--muted)]">
              จำนวนรายการในตารางทั้งหมดของ schema <code className="font-mono">commiteapp</code> และข้อมูลบุคลากรจาก Portal SSO
            </p>
          </div>
          {health?.checked_at && (
            <span className="text-[11px] text-[var(--muted)]">
              ตรวจสอบล่าสุด: {formatThaiDateTime(health.checked_at)}
            </span>
          )}
        </div>

        {isLoadingHealth ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2">
            <BmaFlipLoader size={56} />
            <p className="text-xs text-[var(--muted)]">กำลังตรวจสอบสถานะฐานข้อมูล...</p>
          </div>
        ) : healthError ? (
          <div className="rounded-xl p-4 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
            ไม่สามารถโหลดสถานะฐานข้อมูลได้:{' '}
            {healthError instanceof Error ? healthError.message : 'เกิดข้อผิดพลาด'}
          </div>
        ) : (
          <>
            {/* 9 Stat Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {tableStats.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.key}
                    className="rounded-xl p-4 flex items-center justify-between gap-3"
                    style={{
                      backgroundColor: 'var(--surface2)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[var(--text)] truncate">{item.label}</p>
                      <p className="text-[11px] font-mono text-[var(--muted)] truncate mt-0.5">
                        {item.table}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span
                        className="text-xl font-extrabold tabular-nums"
                        style={{ color: 'var(--brand-1)' }}
                      >
                        {item.count.toLocaleString('th-TH')}
                      </span>
                      <div
                        className="w-9 h-9 rounded-lg flex items-center justify-center"
                        style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Integrity Checks */}
            <div
              className="rounded-xl p-4 space-y-3"
              style={{
                backgroundColor: 'var(--surface2)',
                border: '1px solid var(--border)',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--text)]">
                  ตรวจสอบความสมบูรณ์ของข้อมูล (Integrity Checks)
                </h3>
                <button
                  type="button"
                  onClick={handleBackfillFySeq}
                  disabled={isBackfilling}
                  className="bma-btn-outline text-xs py-1.5 px-3 disabled:opacity-50"
                >
                  <ListOrdered className="w-3.5 h-3.5" />
                  <span>{isBackfilling ? 'กำลังจัดเรียง...' : 'จัดเรียงลำดับ fy_seq ใหม่'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {integrityItems.map((item) => (
                  <div
                    key={item.key}
                    className="rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-3"
                    style={{
                      backgroundColor: 'var(--surface)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {item.isIssue ? (
                        <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
                      )}
                      <span className="text-xs font-medium text-[var(--text)] truncate">
                        {item.label}
                      </span>
                    </div>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold tabular-nums shrink-0 ${
                        item.isIssue
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200'
                      }`}
                    >
                      {item.value.toLocaleString('th-TH')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </section>

      {/* Section 2: Danger Zone — Test Data Purge */}
      <section className="bma-card p-5 space-y-4 border-2 border-red-300 dark:border-red-900/70">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-red-600 dark:text-red-400">
              Danger Zone: ล้างข้อมูลทดสอบ (Test Data Purge)
            </h2>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              ใช้สำหรับล้างข้อมูลทดสอบก่อนเปิดใช้งานจริง การลบข้อมูลจะไม่สามารถกู้คืนได้ กรุณาตรวจสอบให้แน่ใจก่อนดำเนินการ
            </p>
          </div>
        </div>

        {/* Mode Selector */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label
            className={`rounded-xl p-4 cursor-pointer border-2 transition-colors ${
              purgeMode === 'test_transactions'
                ? 'border-red-500 bg-red-50/70 dark:bg-red-950/25'
                : 'border-[var(--border)] bg-[var(--surface2)]'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <input
                type="radio"
                name="purge-mode"
                value="test_transactions"
                checked={purgeMode === 'test_transactions'}
                onChange={() => setPurgeMode('test_transactions')}
                className="mt-1 accent-red-600"
              />
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-bold text-[var(--text)]">
                    ล้างข้อมูลธุรกรรมทดสอบ (test_transactions)
                  </span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
                    แนะนำหลังทดสอบเสร็จ
                  </span>
                </div>
                <p className="text-xs text-[var(--muted)] leading-relaxed">
                  ล้างเฉพาะข้อมูลโครงการ คณะกรรมการ สมาชิก และ Activity Log —{' '}
                  <strong className="text-[var(--text)]">คง Master Data</strong> (
                  <code className="font-mono">committee_types</code>,{' '}
                  <code className="font-mono">project_tags</code>,{' '}
                  <code className="font-mono">app_settings</code>,{' '}
                  <code className="font-mono">user_preferences</code>) ไว้ครบ
                </p>
              </div>
            </div>
          </label>

          <label
            className={`rounded-xl p-4 cursor-pointer border-2 transition-colors ${
              purgeMode === 'audit_logs_only'
                ? 'border-red-500 bg-red-50/70 dark:bg-red-950/25'
                : 'border-[var(--border)] bg-[var(--surface2)]'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <input
                type="radio"
                name="purge-mode"
                value="audit_logs_only"
                checked={purgeMode === 'audit_logs_only'}
                onChange={() => setPurgeMode('audit_logs_only')}
                className="mt-1 accent-red-600"
              />
              <div className="space-y-1">
                <span className="text-sm font-bold text-[var(--text)]">
                  ล้างเฉพาะประวัติการใช้งาน (audit_logs_only)
                </span>
                <p className="text-xs text-[var(--muted)] leading-relaxed">
                  ล้างเฉพาะประวัติการใช้งาน (<code className="font-mono">audit_logs</code>) โดยไม่กระทบข้อมูลโครงการ คณะกรรมการ หรือ Master Data
                </p>
              </div>
            </div>
          </label>
        </div>

        {/* Typed Confirmation Guard */}
        <div
          className="rounded-xl p-4 space-y-3"
          style={{
            backgroundColor: 'var(--surface2)',
            border: '1px solid var(--border)',
          }}
        >
          <label htmlFor="purge-confirm-input" className="block text-xs font-bold text-[var(--text)]">
            พิมพ์คำว่า{' '}
            <code className="px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 font-mono font-extrabold">
              {REQUIRED_CONFIRM_PHRASE}
            </code>{' '}
            เพื่อเปิดใช้งานปุ่มล้างข้อมูล
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              id="purge-confirm-input"
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder={REQUIRED_CONFIRM_PHRASE}
              autoComplete="off"
              className="bma-input font-mono flex-1"
            />
            <button
              type="button"
              onClick={handlePurge}
              disabled={!isConfirmPhraseValid || isPurging}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-red-600 hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
            >
              <Trash2 className="w-4 h-4" />
              <span>{isPurging ? 'กำลังล้างข้อมูล...' : 'ล้างข้อมูลตามโหมดที่เลือก'}</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

export default DatabaseManagementPage;
