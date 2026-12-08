import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  Info,
  ListChecks,
  Plus,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Table2,
  TableProperties,
  UserSearch,
  X,
} from 'lucide-react';
import { BmaFlipLoader } from '@/components/common/BmaFlipLoader';
import { SectionBar } from '@/components/common/SectionBar';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { QUERY_KEYS } from '@/lib/queryClient';
import { commiteService } from '@/services/commiteService';
import {
  DEFAULT_OVERVIEW_COLS,
  DEFAULT_PERSON_COLS,
  RPT_CENTER,
  parseReportCols,
} from '@/services/reportPdfService';
import { confirmDialog } from '@/stores/useConfirmStore';
import { toast } from '@/stores/useToastStore';
import { useUiStore } from '@/stores/useUiStore';
import type { ReportColumnConfig } from '@/types/commite.types';
import { formatThaiDateShort } from '@/utils/thaiDate';

type ReportTabKey = 'overview' | 'person';

const EMPTY_SETTINGS: Record<string, string> = {};

export function ReportLayoutSetupPage() {
  const theme = useOptionalTheme();
  const isDark = Boolean(theme?.isDark);
  const queryClient = useQueryClient();

  const orgName = useUiStore((s) => s.orgName);
  const systemName = useUiStore((s) => s.systemName);
  const showBlockingLoader = useUiStore((s) => s.showBlockingLoader);
  const hideBlockingLoader = useUiStore((s) => s.hideBlockingLoader);

  const { data: settings = EMPTY_SETTINGS, isLoading, isFetching, refetch } = useQuery({
    queryKey: QUERY_KEYS.settings,
    queryFn: () => commiteService.listSettings(),
  });

  const [activeTab, setActiveTab] = useState<ReportTabKey>('overview');
  const [overviewCols, setOverviewCols] = useState<ReportColumnConfig[]>(() =>
    DEFAULT_OVERVIEW_COLS.map((c) => ({ ...c }))
  );
  const [personCols, setPersonCols] = useState<ReportColumnConfig[]>(() =>
    DEFAULT_PERSON_COLS.map((c) => ({ ...c }))
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setOverviewCols(parseReportCols(settings.rptColsOverview, DEFAULT_OVERVIEW_COLS));
    setPersonCols(parseReportCols(settings.rptColsPerson, DEFAULT_PERSON_COLS));
  }, [settings]);

  const activeCols = activeTab === 'overview' ? overviewCols : personCols;
  const setActiveCols = activeTab === 'overview' ? setOverviewCols : setPersonCols;

  const enabledCols = useMemo(() => activeCols.filter((c) => c.enabled), [activeCols]);
  const disabledCols = useMemo(() => activeCols.filter((c) => !c.enabled), [activeCols]);

  const totalPercent = useMemo(
    () => enabledCols.reduce((sum, c) => sum + Number(c.width || 0), 0),
    [enabledCols]
  );

  const handleMoveEnabled = (enabledIdx: number, dir: -1 | 1) => {
    const targetIdx = enabledIdx + dir;
    if (targetIdx < 0 || targetIdx >= enabledCols.length) return;

    const nextEnabled = [...enabledCols];
    const [moved] = nextEnabled.splice(enabledIdx, 1);
    nextEnabled.splice(targetIdx, 0, moved);
    setActiveCols([...nextEnabled, ...disabledCols]);
  };

  const handleRemoveCol = (key: string) => {
    if (enabledCols.length <= 1) {
      toast.warning('ต้องมีคอลัมน์แสดงผลอย่างน้อย 1 คอลัมน์');
      return;
    }
    const nextEnabled = enabledCols.filter((c) => c.key !== key);
    const removed = enabledCols.find((c) => c.key === key);
    if (!removed) return;
    setActiveCols([...nextEnabled, { ...removed, enabled: false }, ...disabledCols]);
  };

  const handleAddCol = (key: string) => {
    const target = disabledCols.find((c) => c.key === key);
    if (!target) return;
    const nextDisabled = disabledCols.filter((c) => c.key !== key);
    setActiveCols([...enabledCols, { ...target, enabled: true }, ...nextDisabled]);
  };

  const handleWidthChange = (key: string, nextWidth: number) => {
    const clamped = Math.max(4, Math.min(60, Math.round(Number(nextWidth) || 4)));
    setActiveCols((prev) =>
      prev.map((c) => (c.key === key ? { ...c, width: clamped } : c))
    );
  };

  const handleNormalizeTo100 = () => {
    if (enabledCols.length === 0) return;
    const sum = enabledCols.reduce((acc, c) => acc + Math.max(4, c.width), 0) || 1;
    let running = 0;
    const normalized = enabledCols.map((c, idx) => {
      if (idx === enabledCols.length - 1) {
        return { ...c, width: Math.max(4, 100 - running) };
      }
      const w = Math.max(4, Math.round((c.width / sum) * 100));
      running += w;
      return { ...c, width: w };
    });
    setActiveCols([...normalized, ...disabledCols]);
    toast.success('ปรับสัดส่วนความกว้างรวมเป็น 100% แล้ว');
  };

  const handleResetDefault = async () => {
    const tabLabel = activeTab === 'overview' ? 'รายงานภาพรวม' : 'รายงานรายบุคคล';
    const confirmed = await confirmDialog({
      variant: 'warning',
      title: 'รีเซ็ตค่าเริ่มต้น?',
      subtitle: `คืนค่าคอลัมน์และความกว้างมาตรฐานของ${tabLabel}`,
      message: 'การรีเซ็ตจะปรับตารางตัวอย่างทันที กรุณากด "บันทึกโครงสร้างรายงาน" เพื่อยืนยันการบันทึกลงฐานข้อมูล',
      confirmText: 'รีเซ็ตค่าเริ่มต้น',
      cancelText: 'ยกเลิก',
    });
    if (!confirmed) return;

    const defaults = activeTab === 'overview' ? DEFAULT_OVERVIEW_COLS : DEFAULT_PERSON_COLS;
    setActiveCols(defaults.map((c) => ({ ...c })));
    toast.info('คืนค่าเริ่มต้นแล้ว — กด "บันทึกโครงสร้างรายงาน" เพื่อยืนยัน');
  };

  const handleSave = async () => {
    if (enabledCols.length === 0) {
      toast.warning('กรุณาเลือกอย่างน้อย 1 คอลัมน์');
      return;
    }

    const settingKey = activeTab === 'overview' ? 'rptColsOverview' : 'rptColsPerson';
    const tabLabel = activeTab === 'overview' ? 'รายงานภาพรวม' : 'รายงานรายบุคคล';

    setSaving(true);
    showBlockingLoader(`กำลังบันทึกโครงสร้าง${tabLabel}...`);
    try {
      await commiteService.saveSettings({
        [settingKey]: JSON.stringify(activeCols),
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.settings }),
        queryClient.invalidateQueries({ queryKey: ['commite-settings'] }),
      ]);
      toast.success(`บันทึกโครงสร้าง${tabLabel}เรียบร้อยแล้ว`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ไม่สามารถบันทึกโครงสร้างรายงานได้');
    } finally {
      hideBlockingLoader();
      setSaving(false);
    }
  };

  const todayShort = useMemo(() => formatThaiDateShort(new Date()), []);

  const demoValues: Record<string, string> = useMemo(
    () => ({
      no: '1',
      fySeq: '1/2569',
      fullName: 'นายสมชาย ใจดี',
      position: 'นักวิชาการพัสดุ ชำนาญการ',
      posType: 'ประเภทวิชาการ',
      unit: 'สำนักงานเลขานุการ › ฝ่ายบริหารงานทั่วไป',
      jobs: '4',
      score: '12',
      projDate: todayShort,
      projectName: 'จัดซื้อวัสดุสำนักงาน ประจำปีงบประมาณ',
      workType: 'การจัดซื้อ',
      ctype: 'คณะกรรมการตรวจรับพัสดุ',
      tags: 'วัสดุสำนักงาน',
      times: '3',
      orderNo: 'สตบ. 45/2569',
      orderDate: todayShort,
    }),
    [todayShort]
  );

  if (isLoading) {
    return <BmaFlipLoader mode="page" message="กำลังโหลดโครงสร้างรายงาน..." />;
  }

  const totalBarColor =
    totalPercent === 100
      ? '#16A34A'
      : totalPercent > 100
        ? '#DC2626'
        : '#EA580C';

  const tabLabel = activeTab === 'overview' ? 'รายงานภาพรวม' : 'รายงานรายบุคคล';
  const tagHint =
    activeTab === 'overview'
      ? '{{ตาราง}} ในเทมเพลตรายงานภาพรวม'
      : '{{ตาราง}} ในเทมเพลตรายงานรายบุคคล';

  return (
    <div className="space-y-4">
      <SectionBar
        title="ตั้งค่าโครงสร้างรายงาน"
        subtitle="กำหนดคอลัมน์ ลำดับ และสัดส่วนความกว้าง (%) สำหรับตารางเอกสารรายงาน A4"
        icon={Table2}
        right={
          <>
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              className="bma-btn-outline !py-2 !text-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
              รีเฟรช
            </button>
            <button
              type="button"
              onClick={handleResetDefault}
              disabled={saving}
              className="bma-btn-outline !py-2 !text-xs"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              รีเซ็ตค่าเริ่มต้น
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="bma-btn-primary !py-2 !text-xs"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'กำลังบันทึก...' : 'บันทึกโครงสร้างรายงาน'}
            </button>
          </>
        }
      />

      <div
        className="bma-card p-3.5 flex flex-wrap items-start gap-2.5 text-xs text-[var(--muted)] leading-relaxed"
        style={{ borderLeft: '4px solid var(--brand-2)' }}
      >
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-[var(--brand-1)]" />
        <div className="flex-1 min-w-0">
          <strong className="text-[var(--brand-1)]">หน้านี้ควบคุม :</strong> คอลัมน์ · ลำดับ · สัดส่วนความกว้าง (%) ของตารางที่แทรกลงใน{' '}
          <code className="px-1 py-0.5 rounded bg-black/5 dark:bg-white/10">{tagHint}</code> —
          ระบบจะเพิ่มแถวรวมท้ายตารางให้อัตโนมัติและปรับสัดส่วนให้พอดีหน้ากระดาษ A4
        </div>
      </div>

      {/* 2 Report Tabs */}
      <div
        className="inline-flex rounded-xl overflow-hidden"
        style={{ border: '1px solid var(--border)' }}
      >
        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          className="px-4 py-2 text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors"
          style={
            activeTab === 'overview'
              ? { backgroundColor: 'var(--brand-1)', color: '#fff' }
              : { backgroundColor: 'var(--surface)', color: 'var(--muted)' }
          }
        >
          <TableProperties className="w-4 h-4" />
          รายงานภาพรวม
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('person')}
          className="px-4 py-2 text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors"
          style={
            activeTab === 'person'
              ? { backgroundColor: 'var(--brand-1)', color: '#fff' }
              : { backgroundColor: 'var(--surface)', color: 'var(--muted)' }
          }
        >
          <UserSearch className="w-4 h-4" />
          รายงานรายบุคคล
        </button>
      </div>

      <div className="grid lg:grid-cols-2 gap-4 items-start">
        {/* Left: Selected Columns + Width Sliders + Total % Bar */}
        <div className="bma-card overflow-hidden">
          <div
            className="px-4 py-3 flex items-center gap-2 text-white"
            style={{ background: 'var(--header-bg)' }}
          >
            <ListChecks className="w-4 h-4" />
            <span className="text-sm font-bold">คอลัมน์ใน{tabLabel}</span>
            <span className="ml-auto px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/20">
              {enabledCols.length} คอลัมน์
            </span>
          </div>

          {/* Total % Indicator Bar */}
          <div
            className="px-4 py-3 space-y-2"
            style={{ backgroundColor: 'var(--surface2)', borderBottom: '1px solid var(--border)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-[var(--text)]">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--brand-1)]" />
                <span>ความกว้างรวมทั้งหมด:</span>
                <span style={{ color: totalBarColor }}>{totalPercent}%</span>
                <span className="text-[11px] font-normal text-[var(--muted)]">
                  {totalPercent === 100
                    ? '(พอดี 100%)'
                    : totalPercent > 100
                      ? '(เกิน 100%)'
                      : '(น้อยกว่า 100%)'}
                </span>
              </div>
              {totalPercent !== 100 && (
                <button
                  type="button"
                  onClick={handleNormalizeTo100}
                  className="bma-btn-outline !py-1 !px-2.5 !text-[11px]"
                >
                  ปรับสัดส่วนเป็น 100%
                </button>
              )}
            </div>
            <div
              className="h-2 rounded-full overflow-hidden"
              style={{ backgroundColor: 'var(--border)' }}
            >
              <div
                className="h-full rounded-full transition-all duration-200"
                style={{
                  width: `${Math.min(100, Math.max(0, totalPercent))}%`,
                  backgroundColor: totalBarColor,
                }}
              />
            </div>
          </div>

          {/* Enabled Column List */}
          <div className="p-4 space-y-2">
            {enabledCols.map((col, idx) => (
              <div
                key={col.key}
                className="rounded-xl px-3 py-2.5 space-y-2"
                style={{
                  backgroundColor: 'var(--surface2)',
                  border: '1px solid var(--border)',
                }}
              >
                <div className="flex items-center gap-2">
                  <div className="flex flex-col gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleMoveEnabled(idx, -1)}
                      disabled={idx === 0}
                      title="เลื่อนขึ้น"
                      aria-label={`เลื่อนคอลัมน์ ${col.label} ขึ้น`}
                      className="p-0.5 rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--brand-1)] disabled:opacity-35"
                    >
                      <ChevronUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveEnabled(idx, 1)}
                      disabled={idx === enabledCols.length - 1}
                      title="เลื่อนลง"
                      aria-label={`เลื่อนคอลัมน์ ${col.label} ลง`}
                      className="p-0.5 rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--brand-1)] disabled:opacity-35"
                    >
                      <ChevronDown className="w-3 h-3" />
                    </button>
                  </div>

                  <span
                    className="w-6 h-6 rounded-lg flex items-center justify-center text-[11px] font-bold text-white shrink-0"
                    style={{ backgroundColor: 'var(--brand-1)' }}
                  >
                    {idx + 1}
                  </span>

                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-bold text-[var(--text)] truncate">{col.label}</p>
                    <p className="text-[10.5px] text-[var(--muted)]">key: {col.key}</p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      type="number"
                      min={4}
                      max={60}
                      value={col.width}
                      onChange={(e) => handleWidthChange(col.key, Number(e.target.value))}
                      aria-label={`ความกว้างคอลัมน์ ${col.label} (%)`}
                      className="bma-input !w-16 !py-1 !px-2 !text-xs text-center font-bold"
                    />
                    <span className="text-xs font-bold text-[var(--muted)]">%</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRemoveCol(col.key)}
                    title="นำคอลัมน์ออก"
                    aria-label={`นำคอลัมน์ ${col.label} ออก`}
                    className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-500/15 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <input
                  type="range"
                  min={4}
                  max={60}
                  value={Math.max(4, Math.min(60, col.width))}
                  onChange={(e) => handleWidthChange(col.key, Number(e.target.value))}
                  aria-label={`สไลเดอร์ความกว้าง ${col.label}`}
                  className="w-full accent-[#EA580C] cursor-pointer h-1.5"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Right: Available Catalog + Live A4 Preview */}
        <div className="space-y-4">
          <div className="bma-card overflow-hidden">
            <div
              className="px-4 py-3 flex items-center gap-2 text-white"
              style={{ background: 'linear-gradient(120deg, #6D28D9, #8B5CF6)' }}
            >
              <PlusCircle className="w-4 h-4" />
              <span className="text-sm font-bold">คอลัมน์ที่เพิ่มได้จากแคตตาล็อก</span>
              <span className="ml-auto px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/20">
                {disabledCols.length} รายการ
              </span>
            </div>
            <div className="p-4 flex flex-wrap gap-2">
              {disabledCols.length === 0 ? (
                <span className="text-xs text-[var(--muted)]">เลือกครบทุกคอลัมน์ในแคตตาล็อกแล้ว</span>
              ) : (
                disabledCols.map((col) => (
                  <button
                    key={col.key}
                    type="button"
                    onClick={() => handleAddCol(col.key)}
                    className="tagbtn"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {col.label} ({col.width}%)
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Live A4 Preview Sheet */}
          <div className="bma-card overflow-hidden">
            <div
              className="px-4 py-3 flex items-center gap-2 text-white"
              style={{ background: 'linear-gradient(120deg, #0F766E, #14B8A6)' }}
            >
              <Eye className="w-4 h-4" />
              <span className="text-sm font-bold">ตัวอย่างตารางบนหน้ากระดาษ A4 (Live Preview)</span>
            </div>
            <div className="p-4">
              <div
                className="rounded-xl p-4 shadow-inner overflow-x-auto"
                style={{
                  backgroundColor: isDark ? '#1A1410' : '#FFFFFF',
                  border: '1px solid var(--border)',
                }}
              >
                <div className="text-center mb-3 pb-2 border-b border-[var(--border)]">
                  <p className="text-xs font-bold text-[var(--text)]">{orgName}</p>
                  <p className="text-[11px] text-[var(--muted)]">
                    {systemName} · {tabLabel}
                  </p>
                </div>

                <table className="w-full text-[11px] border-collapse" style={{ minWidth: '520px' }}>
                  <thead>
                    <tr>
                      {enabledCols.map((col) => {
                        const effectivePct =
                          totalPercent > 0 ? Math.round((col.width / totalPercent) * 100) : 10;
                        return (
                          <th
                            key={col.key}
                            style={{
                              width: `${effectivePct}%`,
                              backgroundColor: 'var(--thead)',
                              color: 'var(--thead-tx)',
                              border: '1px solid var(--border)',
                            }}
                            className={`px-2 py-1.5 font-bold ${RPT_CENTER[col.key] ? 'text-center' : 'text-left'}`}
                          >
                            <div>{col.label}</div>
                            <div className="text-[9.5px] font-normal opacity-75">{effectivePct}%</div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      {enabledCols.map((col) => (
                        <td
                          key={col.key}
                          style={{ border: '1px solid var(--border)' }}
                          className={`px-2 py-1.5 text-[var(--text)] ${RPT_CENTER[col.key] ? 'text-center' : 'text-left'}`}
                        >
                          {demoValues[col.key] ?? '-'}
                        </td>
                      ))}
                    </tr>
                    <tr style={{ backgroundColor: 'var(--surface2)' }}>
                      {enabledCols.map((col) => {
                        const summaryVal =
                          col.key === 'score'
                            ? '12'
                            : col.key === 'jobs'
                              ? '4'
                              : col.key === 'fullName' || col.key === 'projectName'
                                ? 'รวมทั้งสิ้น'
                                : '-';
                        return (
                          <td
                            key={col.key}
                            style={{ border: '1px solid var(--border)' }}
                            className={`px-2 py-1.5 font-bold text-[var(--text)] ${RPT_CENTER[col.key] ? 'text-center' : 'text-left'}`}
                          >
                            {summaryVal}
                          </td>
                        );
                      })}
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-[var(--muted)] mt-2">
                * ข้อมูลตัวอย่างเพื่อแสดงสัดส่วนคอลัมน์บนกระดาษ A4 เท่านั้น (ปรับสัดส่วนตามน้ำหนักอัตโนมัติ)
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default ReportLayoutSetupPage;
