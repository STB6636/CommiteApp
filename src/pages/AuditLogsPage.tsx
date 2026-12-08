import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  Clock,
  Eraser,
  History,
  Info,
  List,
  RefreshCw,
  Timer,
  ToggleLeft,
  ToggleRight,
} from 'lucide-react';
import { BmaFlipLoader } from '@/components/common/BmaFlipLoader';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import { SectionBar } from '@/components/common/SectionBar';
import { StatCard } from '@/components/common/StatCard';
import { QUERY_KEYS } from '@/lib/queryClient';
import { commiteService } from '@/services/commiteService';
import { confirmDialog } from '@/stores/useConfirmStore';
import { toast } from '@/stores/useToastStore';
import { useUiStore } from '@/stores/useUiStore';
import type { CommiteAuditLog } from '@/types/commite.types';
import { formatThaiDateShort, formatThaiDateTime } from '@/utils/thaiDate';

const AUDIT_LOGS_KEY = ['commiteapp', 'audit_logs'] as const;
const LOG_CRON_KEY = ['commiteapp', 'log_cron_status'] as const;

export function AuditLogsPage() {
  const queryClient = useQueryClient();
  const showBlockingLoader = useUiStore((s) => s.showBlockingLoader);
  const hideBlockingLoader = useUiStore((s) => s.hideBlockingLoader);

  const [togglingCron, setTogglingCron] = useState(false);

  const {
    data: logs = [],
    isLoading: loadingLogs,
    isFetching: fetchingLogs,
    refetch: refetchLogs,
  } = useQuery({
    queryKey: AUDIT_LOGS_KEY,
    queryFn: () => commiteService.listAuditLogs(500),
  });

  const {
    data: cronStatus,
    isFetching: fetchingCron,
    refetch: refetchCron,
  } = useQuery({
    queryKey: LOG_CRON_KEY,
    queryFn: () => commiteService.getLogCronStatus(),
    retry: false,
  });

  const { data: settings = {} } = useQuery({
    queryKey: QUERY_KEYS.settings,
    queryFn: () => commiteService.listSettings(),
  });

  const keepDays = useMemo(() => {
    const n = Number(settings.logKeepDays);
    return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 7;
  }, [settings.logKeepDays]);

  const oldestDateLabel = useMemo(() => {
    if (logs.length === 0) return '-';
    let oldestTs = Infinity;
    let oldestIso = '';
    for (const row of logs) {
      if (!row.created_at) continue;
      const ts = Date.parse(row.created_at);
      if (Number.isFinite(ts) && ts < oldestTs) {
        oldestTs = ts;
        oldestIso = row.created_at;
      }
    }
    return oldestIso ? formatThaiDateShort(oldestIso, '-') : '-';
  }, [logs]);

  const cronEnabled = Boolean(cronStatus?.enabled);

  const handleRefresh = () => {
    void refetchLogs();
    void refetchCron();
  };

  const handleToggleCron = async () => {
    const nextEnabled = !cronEnabled;
    setTogglingCron(true);
    showBlockingLoader(
      nextEnabled ? 'กำลังเปิดการล้างประวัติอัตโนมัติ...' : 'กำลังปิดการล้างประวัติอัตโนมัติ...'
    );
    try {
      const updated = await commiteService.setLogCronEnabled(nextEnabled);
      queryClient.setQueryData(LOG_CRON_KEY, updated);
      await queryClient.invalidateQueries({ queryKey: AUDIT_LOGS_KEY });
      toast.success(
        updated.enabled
          ? 'เปิดการล้างประวัติอัตโนมัติทุกวันเวลา 00:01 น. แล้ว'
          : 'ปิดการล้างประวัติอัตโนมัติแล้ว'
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'ไม่สามารถเปลี่ยนสถานะการล้างประวัติอัตโนมัติได้'
      );
    } finally {
      hideBlockingLoader();
      setTogglingCron(false);
    }
  };

  const handlePurgeNow = async () => {
    const confirmed = await confirmDialog({
      variant: 'warning',
      title: 'ล้างรายการเก่าทันที?',
      subtitle: `ลบประวัติการใช้งานที่เก่ากว่า ${keepDays} วัน`,
      message: `ระบบจะลบประวัติการใช้งานที่เก่ากว่า ${keepDays} วันออกจากฐานข้อมูลอย่างถาวร`,
      confirmText: 'ล้างรายการเก่าทันที',
      cancelText: 'ยกเลิก',
    });
    if (!confirmed) return;

    showBlockingLoader('กำลังล้างประวัติการใช้งานที่เก่ากว่ากำหนด...');
    try {
      const removedCount = await commiteService.purgeOldLogs();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: AUDIT_LOGS_KEY }),
        queryClient.invalidateQueries({ queryKey: LOG_CRON_KEY }),
      ]);
      toast.success(
        removedCount > 0
          ? `ล้างประวัติการใช้งานเก่าเรียบร้อย (ลบ ${removedCount.toLocaleString('th-TH')} รายการ)`
          : `ไม่พบรายการที่เก่ากว่า ${keepDays} วัน`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ไม่สามารถล้างประวัติการใช้งานได้');
    } finally {
      hideBlockingLoader();
    }
  };

  const columns = useMemo<DataTableColumn<CommiteAuditLog>[]>(
    () => [
      {
        key: '_no',
        label: '#',
        tw: 'no',
        align: 'center',
        sortable: false,
        render: (_row, idx) => <span className="text-xs text-[var(--muted)]">{idx + 1}</span>,
      },
      {
        key: 'created_at',
        label: 'วันเวลา',
        width: '155px',
        sortValue: (r) => Date.parse(r.created_at) || 0,
        render: (row) => (
          <span className="text-xs whitespace-nowrap text-[var(--text)]">
            {formatThaiDateTime(row.created_at)}
          </span>
        ),
      },
      {
        key: 'username',
        label: 'ผู้ใช้งาน',
        width: '165px',
        searchValue: (r) => `${r.username} ${r.full_name}`,
        render: (row) => (
          <div className="min-w-0">
            <div className="font-bold text-[var(--brand-1)] text-xs break-words">
              {row.username || '-'}
            </div>
            <div className="text-[11px] text-[var(--muted)] break-words">
              {row.full_name || '-'}
            </div>
          </div>
        ),
      },
      {
        key: 'action',
        label: 'การกระทำ',
        width: '175px',
        render: (row) => (
          <span
            className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap"
            style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
          >
            {row.action || '-'}
          </span>
        ),
      },
      {
        key: 'detail',
        label: 'รายละเอียด',
        render: (row) => (
          <span className="text-xs text-[var(--text)] break-words">{row.detail || '-'}</span>
        ),
      },
      {
        key: 'ip',
        label: 'IP',
        width: '120px',
        render: (row) => (
          <span className="text-[11px] text-[var(--muted)] font-mono">{row.ip || '-'}</span>
        ),
      },
    ],
    []
  );

  if (loadingLogs) {
    return <BmaFlipLoader mode="page" message="กำลังโหลดประวัติการใช้งานระบบ..." />;
  }

  return (
    <div className="space-y-4">
      <SectionBar
        title="ประวัติการใช้งาน (Activity Log)"
        subtitle="บันทึกกิจกรรมและการเปลี่ยนแปลงข้อมูลภายในระบบคณะกรรมการ"
        icon={History}
        right={
          <>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={fetchingLogs || fetchingCron}
              className="bma-btn-outline !py-2 !text-xs"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${fetchingLogs || fetchingCron ? 'animate-spin' : ''}`}
              />
              รีเฟรช
            </button>
            <button
              type="button"
              onClick={handlePurgeNow}
              className="bma-btn-primary !py-2 !text-xs"
            >
              <Eraser className="w-3.5 h-3.5" />
              ล้างรายการเก่าทันที
            </button>
          </>
        }
      />

      {/* 4 KPI StatCards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <StatCard
          title="รายการทั้งหมด"
          value={logs.length}
          icon={List}
          gradientIndex={0}
          subtitle="รายการ"
        />
        <StatCard
          title={`เก็บย้อนหลัง ${keepDays} วัน`}
          value={keepDays}
          icon={CalendarClock}
          gradientIndex={1}
          subtitle="วัน"
        />
        <StatCard
          title="รายการเก่าสุด"
          value={oldestDateLabel}
          icon={Clock}
          gradientIndex={2}
          subtitle="วันที่บันทึก"
        />
        <StatCard
          title="ล้างอัตโนมัติ"
          value={cronEnabled ? 'เปิด' : 'ปิด'}
          icon={Timer}
          gradientIndex={cronEnabled ? 3 : 5}
          subtitle="ทุกวัน 00:01 น."
        />
      </div>

      {/* Policy Banner + Auto-Purge Toggle */}
      <div
        className="bma-card p-4 flex flex-wrap items-center gap-3 text-xs text-[var(--muted)]"
        style={{ borderLeft: '4px solid var(--brand-2)' }}
      >
        <Info className="w-4 h-4 shrink-0 text-[var(--brand-1)]" />
        <span className="flex-1 min-w-[220px] leading-relaxed">
          <strong className="text-[var(--brand-1)]">นโยบายการเก็บข้อมูล :</strong> ระบบจะลบ Log ที่เก่ากว่า{' '}
          <strong>{keepDays} วัน</strong> โดยอัตโนมัติทุกวันเวลา 00:01 น.
          {cronStatus && !cronStatus.extension_installed && (
            <span className="block text-amber-600 dark:text-amber-400 mt-0.5">
              * ไม่พบส่วนขยาย pg_cron ในฐานข้อมูล — สามารถใช้ปุ่ม "ล้างรายการเก่าทันที" แทนได้
            </span>
          )}
        </span>
        <button
          type="button"
          onClick={handleToggleCron}
          disabled={togglingCron || (cronStatus !== undefined && !cronStatus.extension_installed)}
          className="bma-btn-outline !py-1.5 !text-xs ml-auto shrink-0 disabled:opacity-50"
        >
          {cronEnabled ? (
            <ToggleRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <ToggleLeft className="w-4 h-4 text-[var(--muted)]" />
          )}
          {cronEnabled ? 'ปิดการล้างอัตโนมัติ' : 'เปิดการล้างอัตโนมัติ'}
        </button>
      </div>

      {/* Audit Log DataTable */}
      <DataTable
        columns={columns}
        rows={logs}
        rowKey={(row) => row.id}
        defaultPageSize={15}
        pageSizes={[5, 10, 15, 20, 25, 'all']}
        searchPlaceholder="ค้นหา ผู้ใช้งาน / การกระทำ / รายละเอียด / IP..."
        emptyMessage="ยังไม่มีประวัติการใช้งานในระบบ"
        minWidth="780px"
      />
    </div>
  );
}

export default AuditLogsPage;
