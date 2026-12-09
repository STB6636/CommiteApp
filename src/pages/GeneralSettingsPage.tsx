import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BadgeInfo,
  CheckCircle2,
  ExternalLink,
  FileText,
  FolderCog,
  ListOrdered,
  Lock,
  LockOpen,
  PlugZap,
  RefreshCw,
  Save,
  SearchCheck,
  ServerCog,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { BmaFlipLoader, normalizeLogoUrl } from '@/components/common/BmaFlipLoader';
import { SectionBar } from '@/components/common/SectionBar';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { QUERY_KEYS } from '@/lib/queryClient';
import { commiteService } from '@/services/commiteService';
import {
  driveBridgeService,
  extractGoogleDriveId,
  type DriveTestResult,
} from '@/services/driveBridgeService';
import { confirmDialog } from '@/stores/useConfirmStore';
import { toast } from '@/stores/useToastStore';
import { DEFAULT_LOGO_BMA, useUiStore } from '@/stores/useUiStore';

const EMPTY_SETTINGS: Record<string, string> = {};

interface LogoProbe {
  ok: boolean;
  url: string;
  message: string;
}

function probeBmaImage(rawUrl: string): Promise<LogoProbe> {
  const resolved = normalizeLogoUrl(rawUrl);
  if (!resolved) {
    return Promise.resolve({ ok: true, url: '', message: 'เว้นว่าง = ใช้ตราสัญลักษณ์ กทม. เริ่มต้น' });
  }
  return new Promise((resolve) => {
    const img = new Image();
    let done = false;
    const finish = (res: LogoProbe) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      resolve(res);
    };
    const timer = window.setTimeout(() => {
      finish({ ok: false, url: resolved, message: 'หมดเวลาโหลดรูปภาพ (เกิน 10 วินาที)' });
    }, 10_000);
    img.onload = () => {
      finish({
        ok: true,
        url: resolved,
        message: `โหลดรูปภาพสำเร็จ (${img.naturalWidth} × ${img.naturalHeight} px)`,
      });
    };
    img.onerror = () => {
      finish({ ok: false, url: resolved, message: 'ไม่สามารถโหลดรูปภาพจากลิงก์นี้ได้' });
    };
    img.src = resolved;
  });
}

export function GeneralSettingsPage() {
  const theme = useOptionalTheme();
  const isDark = Boolean(theme?.isDark);
  const queryClient = useQueryClient();

  const setBranding = useUiStore((s) => s.setBranding);
  const setUnlockAllStore = useUiStore((s) => s.setUnlockAll);
  const showBlockingLoader = useUiStore((s) => s.showBlockingLoader);
  const hideBlockingLoader = useUiStore((s) => s.hideBlockingLoader);

  const { data: settings = EMPTY_SETTINGS, isLoading, isFetching, refetch } = useQuery({
    queryKey: QUERY_KEYS.settings,
    queryFn: () => commiteService.listSettings(),
  });

  const invalidateSettingsCaches = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.settings }),
      queryClient.invalidateQueries({ queryKey: ['commite-settings'] }),
    ]);

  // Branding fields
  const [systemName, setSystemName] = useState('');
  const [systemDesc, setSystemDesc] = useState('');
  const [logoBma, setLogoBma] = useState('');
  const [logoProbe, setLogoProbe] = useState<LogoProbe | null>(null);
  const [checkingBma, setCheckingBma] = useState(false);

  // Report template fields
  const [docTplOverview, setDocTplOverview] = useState('');
  const [docTplPerson, setDocTplPerson] = useState('');

  // Drive Bridge fields
  const [gasBridgeUrl, setGasBridgeUrl] = useState('');
  const [folderOrder, setFolderOrder] = useState('');
  const [folderImage, setFolderImage] = useState('');
  const [bridgeTest, setBridgeTest] = useState<DriveTestResult | null>(null);
  const [orderFolderTest, setOrderFolderTest] = useState<DriveTestResult | null>(null);
  const [imageFolderTest, setImageFolderTest] = useState<DriveTestResult | null>(null);
  const [testingBridge, setTestingBridge] = useState(false);

  // Unlock all state
  const [unlockAll, setUnlockAll] = useState(false);
  const [savingSection, setSavingSection] = useState<string | null>(null);

  useEffect(() => {
    setSystemName(settings.systemName ?? 'ระบบบริหารจัดการรายชื่อคณะกรรมการ');
    setSystemDesc(settings.systemDesc ?? '');
    setLogoBma(settings.logoBma ?? '');
    setDocTplOverview(settings.docTplOverview ?? '');
    setDocTplPerson(settings.docTplPerson ?? '');
    setGasBridgeUrl(settings.gasBridgeUrl ?? '');
    setFolderOrder(settings.folderOrder ?? '');
    setFolderImage(settings.folderImage ?? '');
    const isUnlocked = String(settings.unlockAll || '').toLowerCase() === 'on';
    setUnlockAll(isUnlocked);
    setUnlockAllStore(isUnlocked);
  }, [settings, setUnlockAllStore]);

  const handleCheckLogoBma = async () => {
    setCheckingBma(true);
    try {
      const res = await probeBmaImage(logoBma.trim());
      setLogoProbe(res);
    } finally {
      setCheckingBma(false);
    }
  };

  const handleSaveSystemInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = systemName.trim();
    if (!trimmedName) {
      toast.error('กรุณากรอกชื่อระบบ');
      return;
    }

    setSavingSection('system');
    showBlockingLoader('กำลังบันทึกข้อมูลระบบ...');
    try {
      const trimmedLogoBma = logoBma.trim();
      await commiteService.saveSettings({
        systemName: trimmedName,
        systemDesc: systemDesc.trim(),
        logoBma: trimmedLogoBma,
      });
      setBranding({
        systemName: trimmedName,
        logoBma: trimmedLogoBma || DEFAULT_LOGO_BMA,
      });
      await invalidateSettingsCaches();
      toast.success('บันทึกข้อมูลชื่อระบบเรียบร้อยแล้ว');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลระบบได้');
    } finally {
      hideBlockingLoader();
      setSavingSection(null);
    }
  };

  const handleSaveTemplates = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSection('templates');
    showBlockingLoader('กำลังบันทึก Google Doc Template...');
    try {
      const ovId = docTplOverview.trim()
        ? extractGoogleDriveId(docTplOverview.trim()) || docTplOverview.trim()
        : '';
      const psId = docTplPerson.trim()
        ? extractGoogleDriveId(docTplPerson.trim()) || docTplPerson.trim()
        : '';

      await commiteService.saveSettings({
        docTplOverview: ovId,
        docTplPerson: psId,
      });
      setDocTplOverview(ovId);
      setDocTplPerson(psId);
      await invalidateSettingsCaches();
      toast.success('บันทึก Google Doc Template เรียบร้อยแล้ว');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ไม่สามารถบันทึก Template ได้');
    } finally {
      hideBlockingLoader();
      setSavingSection(null);
    }
  };

  const handleTestDriveBridge = async (target: 'bridge' | 'order' | 'image') => {
    setTestingBridge(true);
    try {
      if (target === 'bridge') {
        const res = await driveBridgeService.testDriveBridgeConnection(gasBridgeUrl);
        setBridgeTest(res);
        if (res.ok) toast.success(res.message);
        else toast.error(res.message);
      } else if (target === 'order') {
        const res = await driveBridgeService.testDriveBridgeConnection(gasBridgeUrl, folderOrder);
        setOrderFolderTest(res);
        if (res.ok) toast.success(res.message);
        else toast.error(res.message);
      } else {
        const res = await driveBridgeService.testDriveBridgeConnection(gasBridgeUrl, folderImage);
        setImageFolderTest(res);
        if (res.ok) toast.success(res.message);
        else toast.error(res.message);
      }
    } finally {
      setTestingBridge(false);
    }
  };

  const handleSaveDriveBridge = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSection('drive');
    showBlockingLoader('กำลังบันทึกการตั้งค่า Google Drive Bridge...');
    try {
      const nextBridge = gasBridgeUrl.trim();
      const nextOrder = folderOrder.trim()
        ? extractGoogleDriveId(folderOrder.trim()) || folderOrder.trim()
        : '';
      const nextImage = folderImage.trim()
        ? extractGoogleDriveId(folderImage.trim()) || folderImage.trim()
        : '';

      await commiteService.saveSettings({
        gasBridgeUrl: nextBridge,
        folderOrder: nextOrder,
        folderImage: nextImage,
      });
      setGasBridgeUrl(nextBridge);
      setFolderOrder(nextOrder);
      setFolderImage(nextImage);
      await invalidateSettingsCaches();
      toast.success('บันทึกการตั้งค่า Drive Bridge และโฟลเดอร์เรียบร้อยแล้ว');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ไม่สามารถบันทึกการตั้งค่า Drive Bridge ได้');
    } finally {
      hideBlockingLoader();
      setSavingSection(null);
    }
  };

  const handleBackfillFySeq = async () => {
    const confirmed = await confirmDialog({
      variant: 'warning',
      title: 'จัดเรียงเลขลำดับปีงบประมาณใหม่?',
      subtitle: 'Backfill FY Sequence (fy_seq)',
      message:
        'ระบบจะคำนวณเลขลำดับโครงการประจำปีงบประมาณ (เช่น 1/2569, 2/2569) ใหม่ทั้งหมดตามลำดับวันที่โครงการ เพื่อให้เลขลำดับต่อเนื่องไม่ขาดช่วง',
      confirmText: 'เริ่มจัดเรียงลำดับใหม่',
      cancelText: 'ยกเลิก',
    });
    if (!confirmed) return;

    setSavingSection('backfill');
    showBlockingLoader('กำลังจัดเรียงเลขลำดับปีงบประมาณใหม่...');
    try {
      const res = await commiteService.backfillFySeq();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.projects }),
        queryClient.invalidateQueries({ queryKey: ['projects'] }),
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.committeeScores }),
      ]);
      toast.success(
        `จัดเรียงลำดับใหม่เรียบร้อย · อัปเดต ${res.updated_projects.toLocaleString('th-TH')} โครงการ (${res.fy_count} ปีงบประมาณ)`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ไม่สามารถจัดเรียงเลขลำดับปีงบประมาณได้');
    } finally {
      hideBlockingLoader();
      setSavingSection(null);
    }
  };

  const handleToggleUnlockAll = async () => {
    const nextState = !unlockAll;
    const confirmed = await confirmDialog({
      variant: 'warning',
      title: nextState ? 'เปิดปลดล็อกเงื่อนไขทั้งระบบ?' : 'ปิดปลดล็อกเงื่อนไขทั้งระบบ?',
      subtitle: nextState
        ? 'ข้ามกฎเว้น 1 โครงการและเงื่อนไขการแต่งตั้งทุกคณะกรรมการ'
        : 'กลับมาบังคับใช้เงื่อนไขการแต่งตั้งตามปกติ',
      warningNote: nextState
        ? {
            tone: 'warning',
            text: 'เมื่อเปิดใช้งาน กฎเว้น 1 โครงการ (Gap-1) และกฎห้ามซ้ำคนต่างคณะฯ ในโครงการเดียวกัน จะถูกปลดล็อกทั้งระบบ แนะนำให้ปลดล็อกเป็นรายคณะกรรมการในฟอร์มโครงการแทน (กฎห้ามเลือกประเภทคณะกรรมการซ้ำในโครงการเดียวกันยังคงมีผลเสมอ)',
          }
        : {
            tone: 'info',
            text: 'ระบบจะกลับมาตรวจสอบเงื่อนไขการแต่งตั้งคณะกรรมการตามมาตรฐานปกติ',
          },
      confirmText: nextState ? 'เปิดปลดล็อกทั้งระบบ' : 'ปิดปลดล็อก (ใช้กฎปกติ)',
      cancelText: 'ยกเลิก',
    });
    if (!confirmed) return;

    setSavingSection('unlock');
    showBlockingLoader(nextState ? 'กำลังเปิดโหมดปลดล็อกทั้งระบบ...' : 'กำลังปิดโหมดปลดล็อกทั้งระบบ...');
    try {
      await commiteService.saveSettings({ unlockAll: nextState ? 'on' : 'off' });
      setUnlockAll(nextState);
      setUnlockAllStore(nextState);
      await invalidateSettingsCaches();
      toast.success(
        nextState
          ? 'เปิดปลดล็อกเงื่อนไขทั้งระบบแล้ว'
          : 'ปิดปลดล็อกทั้งระบบแล้ว — กลับมาบังคับใช้กฎปกติ'
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ไม่สามารถอัปเดตสถานะปลดล็อกได้');
    } finally {
      hideBlockingLoader();
      setSavingSection(null);
    }
  };

  const renderTestBadge = (res: DriveTestResult | null) => {
    if (!res) return null;
    return (
      <div
        className="mt-2 p-2.5 rounded-xl flex items-start gap-2 text-xs"
        style={
          res.ok
            ? {
                backgroundColor: isDark ? 'rgba(34, 197, 94, 0.16)' : '#F0FDF4',
                color: isDark ? '#86EFAC' : '#15803D',
                border: `1px solid ${isDark ? 'rgba(34, 197, 94, 0.3)' : '#BBF7D0'}`,
              }
            : {
                backgroundColor: isDark ? 'rgba(239, 68, 68, 0.16)' : '#FEF2F2',
                color: isDark ? '#FCA5A5' : '#B91C1C',
                border: `1px solid ${isDark ? 'rgba(239, 68, 68, 0.3)' : '#FECACA'}`,
              }
        }
      >
        {res.ok ? (
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
        ) : (
          <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
        )}
        <div className="min-w-0">
          <div className="font-bold break-words">{res.message}</div>
          {res.folderName && (
            <div className="text-[11px] opacity-85 mt-0.5">โฟลเดอร์: {res.folderName}</div>
          )}
        </div>
      </div>
    );
  };

  if (isLoading) {
    return <BmaFlipLoader mode="page" message="กำลังโหลดการตั้งค่าทั่วไป..." />;
  }

  return (
    <div className="space-y-4">
      <SectionBar
        title="ตั้งค่าทั่วไป"
        subtitle="ชื่อระบบ · Google Doc Template · Google Drive Bridge · บำรุงรักษา และปลดล็อกเงื่อนไข"
        icon={ServerCog}
        right={
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="bma-btn-outline !py-2 !text-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            รีเฟรช
          </button>
        }
      />

      {/* 1. Prominent Unlock All Toggle Card */}
      <div
        className="bma-card p-5"
        style={{
          border: unlockAll
            ? `2px solid ${isDark ? '#E6A885' : '#C97A57'}`
            : '1px solid var(--border)',
          backgroundColor: unlockAll
            ? isDark
              ? 'rgba(234, 88, 12, 0.14)'
              : '#FFF7ED'
            : 'var(--surface)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: unlockAll
                  ? isDark
                    ? 'rgba(234, 88, 12, 0.3)'
                    : '#FFEDD5'
                  : 'var(--surface2)',
                color: unlockAll ? 'var(--brand-1)' : 'var(--muted)',
              }}
            >
              {unlockAll ? <LockOpen className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-extrabold text-sm text-[var(--text)]">
                  ปลดล็อกเงื่อนไขทั้งระบบ (Unlock All)
                </h3>
                <span
                  className="px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                  style={
                    unlockAll
                      ? { backgroundColor: '#B86B4B', color: '#FFFFFF' }
                      : { backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }
                  }
                >
                  {unlockAll ? 'กำลังเปิดใช้งาน' : 'ปิดอยู่ (ใช้กฎปกติ)'}
                </span>
              </div>
              <p className="text-xs text-[var(--muted)] mt-1 leading-relaxed">
                เปิดเพื่อข้ามเงื่อนไขการแต่งตั้ง (เช่น กฎเว้น 1 โครงการ) ทุกคณะกรรมการทั้งระบบ —
                แนะนำให้ปลดล็อกเฉพาะคณะกรรมการในฟอร์มโครงการแทน
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleToggleUnlockAll}
            disabled={savingSection === 'unlock'}
            className={unlockAll ? 'bma-btn-primary shrink-0' : 'bma-btn-outline shrink-0'}
          >
            {unlockAll ? <Lock className="w-4 h-4" /> : <LockOpen className="w-4 h-4" />}
            {unlockAll ? 'ปิดปลดล็อกทั้งระบบ' : 'เปิดปลดล็อกทั้งระบบ'}
          </button>
        </div>
      </div>

      {/* 2. System Name & Logo BMA */}
      <form onSubmit={handleSaveSystemInfo} className="bma-card overflow-hidden">
        <div
          className="px-5 py-3.5 flex items-center gap-2 text-white"
          style={{ background: 'var(--header-bg)' }}
        >
          <BadgeInfo className="w-4 h-4" />
          <span className="font-bold text-sm">ชื่อระบบและตราสัญลักษณ์</span>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label htmlFor="sysNameInput" className="bma-label">
              ชื่อระบบ *
            </label>
            <input
              id="sysNameInput"
              type="text"
              className="bma-input"
              value={systemName}
              onChange={(e) => setSystemName(e.target.value)}
              placeholder="เช่น ระบบบริหารจัดการรายชื่อคณะกรรมการ"
              required
            />
          </div>

          <div>
            <label htmlFor="sysDescInput" className="bma-label">
              คำอธิบายระบบ
            </label>
            <textarea
              id="sysDescInput"
              rows={3}
              className="bma-input"
              value={systemDesc}
              onChange={(e) => setSystemDesc(e.target.value)}
              placeholder={'เช่น ระบบจัดการรายชื่อคณะกรรมการ\nจัดซื้อจัดจ้าง และตรวจรับพัสดุ'}
            />
          </div>

          <div>
            <label htmlFor="logoBmaInput" className="bma-label">
              URL โลโก้หน่วยงานต้นสังกัด / ตราสัญลักษณ์ กทม. (ใช้ในหน้าจอโหลด 3D Flip)
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="logoBmaInput"
                type="text"
                className="bma-input flex-1 min-w-[220px]"
                value={logoBma}
                onChange={(e) => {
                  setLogoBma(e.target.value);
                  setLogoProbe(null);
                }}
                placeholder="วางลิงก์รูปภาพ หรือลิงก์ Google Drive (เว้นว่าง = ใช้ตราสัญลักษณ์เริ่มต้น)"
              />
              <button
                type="button"
                onClick={handleCheckLogoBma}
                disabled={checkingBma}
                className="bma-btn-outline shrink-0"
              >
                <SearchCheck className="w-4 h-4" />
                {checkingBma ? 'กำลังตรวจสอบ...' : 'ตรวจสอบ'}
              </button>
            </div>
            {logoProbe && (
              <div
                className="mt-2 p-2.5 rounded-xl flex items-center gap-3 text-xs"
                style={
                  logoProbe.ok
                    ? {
                        backgroundColor: isDark ? 'rgba(34, 197, 94, 0.16)' : '#F0FDF4',
                        color: isDark ? '#86EFAC' : '#15803D',
                      }
                    : {
                        backgroundColor: isDark ? 'rgba(239, 68, 68, 0.16)' : '#FEF2F2',
                        color: isDark ? '#FCA5A5' : '#B91C1C',
                      }
                }
              >
                {logoProbe.ok && logoProbe.url && (
                  <img
                    src={logoProbe.url}
                    alt="ตัวอย่างตราสัญลักษณ์"
                    className="w-10 h-10 object-contain rounded-lg bg-white p-1 shrink-0"
                  />
                )}
                <span className="font-bold">{logoProbe.message}</span>
              </div>
            )}
          </div>

          <div className="pt-2 flex justify-end border-t border-[var(--border)]">
            <button
              type="submit"
              disabled={savingSection === 'system'}
              className="bma-btn-primary"
            >
              <Save className="w-4 h-4" />
              {savingSection === 'system' ? 'กำลังบันทึก...' : 'บันทึกชื่อระบบ'}
            </button>
          </div>
        </div>
      </form>

      {/* 3. Report Templates */}
      <form onSubmit={handleSaveTemplates} className="bma-card overflow-hidden">
        <div
          className="px-5 py-3.5 flex items-center gap-2 text-white"
          style={{ background: 'linear-gradient(120deg, #B45309, #F59E0B)' }}
        >
          <FileText className="w-4 h-4" />
          <span className="font-bold text-sm">Google Doc Template สำหรับรายงาน</span>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label htmlFor="tplOverviewInput" className="bma-label">
              Template รายงานภาพรวม (docTplOverview)
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="tplOverviewInput"
                type="text"
                className="bma-input flex-1 min-w-[220px]"
                value={docTplOverview}
                onChange={(e) => setDocTplOverview(e.target.value)}
                placeholder="วางลิงก์ Google Doc หรือ Document ID"
              />
              {docTplOverview.trim() && (
                <a
                  href={`https://docs.google.com/document/d/${encodeURIComponent(extractGoogleDriveId(docTplOverview) || docTplOverview.trim())}/edit`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bma-btn-outline shrink-0"
                >
                  <ExternalLink className="w-4 h-4" />
                  เปิดเอกสาร
                </a>
              )}
            </div>
            <p className="text-[11px] text-[var(--muted)] mt-1">
              Tag แนะนำ: <code>{'{{ตาราง}}'}</code> <code>{'{{ชื่อหน่วยงาน}}'}</code>{' '}
              <code>{'{{ชื่อสังกัด}}'}</code> <code>{'{{ปีงบประมาณ}}'}</code>
            </p>
          </div>

          <div>
            <label htmlFor="tplPersonInput" className="bma-label">
              Template รายงานรายบุคคล (docTplPerson)
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="tplPersonInput"
                type="text"
                className="bma-input flex-1 min-w-[220px]"
                value={docTplPerson}
                onChange={(e) => setDocTplPerson(e.target.value)}
                placeholder="วางลิงก์ Google Doc หรือ Document ID"
              />
              {docTplPerson.trim() && (
                <a
                  href={`https://docs.google.com/document/d/${encodeURIComponent(extractGoogleDriveId(docTplPerson) || docTplPerson.trim())}/edit`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bma-btn-outline shrink-0"
                >
                  <ExternalLink className="w-4 h-4" />
                  เปิดเอกสาร
                </a>
              )}
            </div>
            <p className="text-[11px] text-[var(--muted)] mt-1">
              Tag แนะนำ: <code>{'{{ตาราง}}'}</code> <code>{'{{ชื่อ-นามสกุล}}'}</code>{' '}
              <code>{'{{ตำแหน่ง}}'}</code> <code>{'{{สังกัด}}'}</code> <code>{'{{คะแนนรวม}}'}</code>
            </p>
          </div>

          <div className="pt-2 flex justify-end border-t border-[var(--border)]">
            <button
              type="submit"
              disabled={savingSection === 'templates'}
              className="bma-btn-primary"
            >
              <Save className="w-4 h-4" />
              {savingSection === 'templates' ? 'กำลังบันทึก...' : 'บันทึก Template'}
            </button>
          </div>
        </div>
      </form>

      {/* 4. Drive Bridge & Folders */}
      <form onSubmit={handleSaveDriveBridge} className="bma-card overflow-hidden">
        <div
          className="px-5 py-3.5 flex items-center gap-2 text-white"
          style={{ background: 'linear-gradient(120deg, #6D28D9, #8B5CF6)' }}
        >
          <FolderCog className="w-4 h-4" />
          <span className="font-bold text-sm">Google Drive Bridge & โฟลเดอร์จัดเก็บไฟล์</span>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label htmlFor="gasBridgeUrlInput" className="bma-label">
              GAS Web App URL (gasBridgeUrl) — ลงท้ายด้วย /exec
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="gasBridgeUrlInput"
                type="url"
                className="bma-input flex-1 min-w-[240px]"
                value={gasBridgeUrl}
                onChange={(e) => {
                  setGasBridgeUrl(e.target.value);
                  setBridgeTest(null);
                }}
                placeholder="https://script.google.com/macros/s/.../exec"
              />
              <button
                type="button"
                onClick={() => handleTestDriveBridge('bridge')}
                disabled={testingBridge}
                className="bma-btn-outline shrink-0"
              >
                <PlugZap className="w-4 h-4" />
                {testingBridge ? 'กำลังทดสอบ...' : 'ทดสอบการเชื่อมต่อ'}
              </button>
            </div>
            {renderTestBadge(bridgeTest)}
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="folderOrderInput" className="bma-label">
                โฟลเดอร์ไฟล์คำสั่งแต่งตั้ง PDF (folderOrder)
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  id="folderOrderInput"
                  type="text"
                  className="bma-input flex-1 min-w-[180px]"
                  value={folderOrder}
                  onChange={(e) => {
                    setFolderOrder(e.target.value);
                    setOrderFolderTest(null);
                  }}
                  placeholder="Google Drive Folder ID หรือ URL"
                />
                <button
                  type="button"
                  onClick={() => handleTestDriveBridge('order')}
                  disabled={testingBridge || !folderOrder.trim()}
                  className="bma-btn-outline shrink-0 !px-3"
                  title="ทดสอบโฟลเดอร์คำสั่ง"
                >
                  <SearchCheck className="w-4 h-4" />
                </button>
              </div>
              {renderTestBadge(orderFolderTest)}
            </div>

            <div>
              <label htmlFor="folderImageInput" className="bma-label">
                โฟลเดอร์รูปภาพ / โลโก้หน่วยงาน (folderImage)
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  id="folderImageInput"
                  type="text"
                  className="bma-input flex-1 min-w-[180px]"
                  value={folderImage}
                  onChange={(e) => {
                    setFolderImage(e.target.value);
                    setImageFolderTest(null);
                  }}
                  placeholder="Google Drive Folder ID หรือ URL"
                />
                <button
                  type="button"
                  onClick={() => handleTestDriveBridge('image')}
                  disabled={testingBridge || !folderImage.trim()}
                  className="bma-btn-outline shrink-0 !px-3"
                  title="ทดสอบโฟลเดอร์รูปภาพ"
                >
                  <SearchCheck className="w-4 h-4" />
                </button>
              </div>
              {renderTestBadge(imageFolderTest)}
            </div>
          </div>

          <div className="pt-2 flex justify-end border-t border-[var(--border)]">
            <button
              type="submit"
              disabled={savingSection === 'drive'}
              className="bma-btn-primary"
            >
              <Save className="w-4 h-4" />
              {savingSection === 'drive' ? 'กำลังบันทึก...' : 'บันทึก Drive Bridge & โฟลเดอร์'}
            </button>
          </div>
        </div>
      </form>

      {/* 5. Maintenance: Backfill FY Seq */}
      <div className="bma-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
          >
            <ListOrdered className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="font-bold text-sm text-[var(--text)] flex items-center gap-1.5">
              จัดเรียงเลขลำดับปีงบประมาณใหม่ (Backfill FY Seq)
            </h3>
            <p className="text-xs text-[var(--muted)] mt-0.5 leading-relaxed">
              คำนวณและจัดเรียงเลขลำดับโครงการรายปีงบประมาณ (เช่น 1/2569, 2/2569) ใหม่ให้เรียงต่อเนื่องตามวันที่โครงการ
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleBackfillFySeq}
          disabled={savingSection === 'backfill'}
          className="bma-btn-outline shrink-0"
        >
          <ShieldAlert className="w-4 h-4 text-[var(--brand-1)]" />
          จัดเรียงเลขลำดับปีงบฯ ใหม่ (Backfill FY Seq)
        </button>
      </div>
    </div>
  );
}

export default GeneralSettingsPage;
