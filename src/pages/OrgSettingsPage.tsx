import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Image as ImageIcon,
  Info,
  RefreshCw,
  Save,
  SearchCheck,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { BmaFlipLoader, normalizeLogoUrl } from '@/components/common/BmaFlipLoader';
import { SectionBar } from '@/components/common/SectionBar';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { QUERY_KEYS } from '@/lib/queryClient';
import { commiteService } from '@/services/commiteService';
import { driveBridgeService, validateLogoImageFile } from '@/services/driveBridgeService';
import { toast } from '@/stores/useToastStore';
import { DEFAULT_LOGO_DEPT, useUiStore } from '@/stores/useUiStore';

const EMPTY_SETTINGS: Record<string, string> = {};

interface ImageCheckResult {
  ok: boolean;
  url: string;
  message: string;
  dimensions?: string;
}

function probeImageUrl(rawUrl: string): Promise<ImageCheckResult> {
  const resolved = normalizeLogoUrl(rawUrl);
  if (!resolved) {
    return Promise.resolve({ ok: false, url: '', message: 'ไม่พบ URL รูปภาพ' });
  }
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const done = (result: ImageCheckResult) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(result);
    };
    const timer = window.setTimeout(() => {
      done({
        ok: false,
        url: resolved,
        message: 'หมดเวลาการโหลดรูปภาพ (เกิน 10 วินาที) กรุณาตรวจสอบว่าลิงก์เข้าถึงแบบสาธารณะได้',
      });
    }, 10_000);

    img.onload = () => {
      done({
        ok: true,
        url: resolved,
        message: 'ตรวจสอบลิงก์รูปภาพผ่าน — พร้อมใช้งาน',
        dimensions: `${img.naturalWidth} × ${img.naturalHeight} px`,
      });
    };
    img.onerror = () => {
      done({
        ok: false,
        url: resolved,
        message: 'ไม่สามารถโหลดรูปภาพจาก URL นี้ได้ กรุณาตรวจสอบลิงก์หรือสิทธิ์การแชร์สาธารณะ',
      });
    };
    img.src = resolved;
  });
}

export function OrgSettingsPage() {
  const theme = useOptionalTheme();
  const isDark = Boolean(theme?.isDark);
  const queryClient = useQueryClient();

  const setBranding = useUiStore((s) => s.setBranding);
  const showBlockingLoader = useUiStore((s) => s.showBlockingLoader);
  const hideBlockingLoader = useUiStore((s) => s.hideBlockingLoader);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const { data: settings = EMPTY_SETTINGS, isLoading, isFetching, refetch } = useQuery({
    queryKey: QUERY_KEYS.settings,
    queryFn: () => commiteService.listSettings(),
  });

  const [orgName, setOrgName] = useState('');
  const [orgSub, setOrgSub] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [savedLogoUrl, setSavedLogoUrl] = useState('');

  const [verifiedUrl, setVerifiedUrl] = useState<string | null>(null);
  const [checkResult, setCheckResult] = useState<ImageCheckResult | null>(null);
  const [checking, setChecking] = useState(false);

  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingDataUrl, setPendingDataUrl] = useState<string>('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const nextOrgName = settings.orgName ?? '';
    const nextOrgSub = settings.orgSub ?? '';
    const nextLogo = settings.logoUrl ?? '';
    setOrgName(nextOrgName);
    setOrgSub(nextOrgSub);
    setLogoUrl(nextLogo);
    setSavedLogoUrl(nextLogo);
    setVerifiedUrl(nextLogo ? nextLogo.trim() : null);
    setCheckResult(null);
    setPendingFile(null);
    setPendingDataUrl('');
  }, [settings]);

  const gasBridgeUrl = String(settings.gasBridgeUrl || '').trim();
  const folderImage = String(settings.folderImage || '').trim();
  const canUploadDrive = Boolean(gasBridgeUrl && folderImage);

  const activePreviewUrl = pendingDataUrl || normalizeLogoUrl(logoUrl);

  const handlePickFileClick = () => {
    if (!canUploadDrive) {
      toast.warning(
        'ยังไม่ได้ตั้งค่า GAS Bridge URL หรือโฟลเดอร์ Google Drive สำหรับรูปภาพ — กรุณาตั้งค่าที่เมนู "ตั้งค่าทั่วไป" ก่อน หรือวาง URL โลโก้โดยตรง'
      );
      return;
    }
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validation = validateLogoImageFile(file);
    if (!validation.valid) {
      toast.error(validation.error || 'ไฟล์รูปภาพไม่ถูกต้อง');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setPendingFile(file);
      setPendingDataUrl(String(reader.result || ''));
      setCheckResult(null);
    };
    reader.onerror = () => {
      toast.error('ไม่สามารถอ่านไฟล์รูปภาพที่เลือกได้');
    };
    reader.readAsDataURL(file);
  };

  const handleClearPendingFile = () => {
    setPendingFile(null);
    setPendingDataUrl('');
  };

  const handleCheckLogo = async () => {
    const trimmed = logoUrl.trim();
    if (!trimmed) {
      setVerifiedUrl('');
      setCheckResult({
        ok: true,
        url: '',
        message: 'เว้นว่าง = ใช้โลโก้เริ่มต้นของระบบ',
      });
      return;
    }
    setChecking(true);
    try {
      const result = await probeImageUrl(trimmed);
      setCheckResult(result);
      setVerifiedUrl(result.ok ? trimmed : null);
    } finally {
      setChecking(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedOrgName = orgName.trim();
    const trimmedOrgSub = orgSub.trim();
    const trimmedLogoUrl = logoUrl.trim();

    if (!trimmedOrgName) {
      toast.error('กรุณากรอกชื่อหน่วยงาน');
      return;
    }

    // Mandatory preview verification when URL is non-empty, changed (or never checked), and no file upload pending
    if (!pendingFile && trimmedLogoUrl) {
      const changedFromSaved = trimmedLogoUrl !== savedLogoUrl.trim();
      const isVerified = verifiedUrl === trimmedLogoUrl;
      if (!isVerified || (changedFromSaved && !checkResult?.ok)) {
        toast.warning('กรุณากดปุ่ม "ตรวจสอบ" URL โลโก้ให้ผ่านก่อนบันทึกข้อมูล');
        return;
      }
    }

    setSaving(true);
    showBlockingLoader(pendingFile ? 'กำลังอัปโหลดโลโก้และบันทึกข้อมูล...' : 'กำลังบันทึกข้อมูลหน่วยงาน...');
    try {
      let finalLogoUrl = trimmedLogoUrl;

      if (pendingFile) {
        const uploaded = await driveBridgeService.uploadLogoImage({
          gasBridgeUrl,
          folderImage,
          file: pendingFile,
        });
        finalLogoUrl = uploaded.fileId
          ? `https://drive.google.com/thumbnail?id=${uploaded.fileId}&sz=w400`
          : uploaded.url;
      }

      await commiteService.saveSettings({
        orgName: trimmedOrgName,
        orgSub: trimmedOrgSub,
        logoUrl: finalLogoUrl,
      });

      setBranding({
        orgName: trimmedOrgName,
        logoUrl: finalLogoUrl || DEFAULT_LOGO_DEPT,
      });

      setLogoUrl(finalLogoUrl);
      setSavedLogoUrl(finalLogoUrl);
      setVerifiedUrl(finalLogoUrl || null);
      setPendingFile(null);
      setPendingDataUrl('');
      setCheckResult(null);

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.settings }),
        queryClient.invalidateQueries({ queryKey: ['commite-settings'] }),
      ]);
      toast.success('บันทึกข้อมูลหน่วยงานเรียบร้อยแล้ว');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลหน่วยงานได้';
      toast.error(msg);
    } finally {
      hideBlockingLoader();
      setSaving(false);
    }
  };

  if (isLoading) {
    return <BmaFlipLoader mode="page" message="กำลังโหลดข้อมูลหน่วยงาน..." />;
  }

  const needsCheck =
    !pendingFile &&
    Boolean(logoUrl.trim()) &&
    verifiedUrl !== logoUrl.trim();

  return (
    <div className="space-y-4">
      <SectionBar
        title="ข้อมูลหน่วยงาน"
        subtitle="ตั้งค่าชื่อหน่วยงาน สังกัด และโลโก้ประจำหน่วยงาน"
        icon={Building2}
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

      {!canUploadDrive && (
        <div
          className="bma-card p-3.5 flex items-start gap-2.5 text-xs"
          style={{
            backgroundColor: isDark ? 'rgba(245, 158, 11, 0.14)' : '#FFFBEB',
            borderColor: isDark ? 'rgba(245, 158, 11, 0.35)' : '#FDE68A',
            color: isDark ? '#FCD34D' : '#B45309',
          }}
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            ยังไม่ได้ตั้งค่า <strong>GAS Bridge URL</strong> หรือโฟลเดอร์ Google Drive สำหรับ{' '}
            <strong>"รูปภาพ / โลโก้"</strong> ในหน้าตั้งค่าทั่วไป — จะอัปโหลดไฟล์โลโก้ไม่ได้ (ยังสามารถวาง URL โลโก้โดยตรงและกดตรวจสอบได้)
          </span>
        </div>
      )}

      <form onSubmit={handleSave} className="bma-card p-6 grid md:grid-cols-3 gap-6">
        {/* Left: Logo Preview & Upload */}
        <div className="flex flex-col items-center text-center">
          <div
            className="w-44 h-44 rounded-2xl flex items-center justify-center overflow-hidden p-3"
            style={{
              backgroundColor: 'var(--surface2)',
              border: activePreviewUrl ? '1px solid var(--border)' : '2px dashed var(--border)',
            }}
          >
            {activePreviewUrl ? (
              <img
                src={activePreviewUrl}
                alt="ตัวอย่างโลโก้หน่วยงาน"
                className="w-full h-full object-contain"
              />
            ) : (
              <div className="flex flex-col items-center gap-1.5 text-[var(--muted)]">
                <ImageIcon className="w-10 h-10 opacity-45" />
                <span className="text-[11px]">ยังไม่มีโลโก้</span>
              </div>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png"
            className="hidden"
            onChange={handleFileChange}
          />

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={handlePickFileClick}
              className="bma-btn-outline !text-xs"
            >
              <Upload className="w-3.5 h-3.5" />
              เลือกไฟล์โลโก้ (Drive)
            </button>
            {pendingFile && (
              <button
                type="button"
                onClick={handleClearPendingFile}
                className="bma-btn-outline !text-xs !px-2.5 text-red-600"
                title="ยกเลิกไฟล์ที่เลือก"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {pendingFile ? (
            <p className="text-[11px] text-[var(--brand-1)] font-semibold mt-2 break-all">
              พร้อมอัปโหลด: {pendingFile.name}
            </p>
          ) : (
            <p className="text-[11px] text-[var(--muted)] mt-2">
              รองรับ JPG / PNG สูงสุด 5 MB
            </p>
          )}
        </div>

        {/* Right: Form Fields */}
        <div className="md:col-span-2 space-y-4">
          <div>
            <label htmlFor="orgNameInput" className="bma-label">
              ชื่อหน่วยงาน *
            </label>
            <input
              id="orgNameInput"
              type="text"
              className="bma-input"
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              placeholder="เช่น สำนักงานตรวจสอบภายใน"
              required
            />
          </div>

          <div>
            <label htmlFor="orgSubInput" className="bma-label">
              ชื่อสังกัด
            </label>
            <input
              id="orgSubInput"
              type="text"
              className="bma-input"
              value={orgSub}
              onChange={(e) => setOrgSub(e.target.value)}
              placeholder="เช่น กรุงเทพมหานคร"
            />
          </div>

          <div>
            <label htmlFor="orgLogoUrlInput" className="bma-label">
              URL โลโก้หน่วยงาน
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="orgLogoUrlInput"
                type="text"
                className="bma-input flex-1 min-w-[200px]"
                value={logoUrl}
                onChange={(e) => {
                  const val = e.target.value;
                  setLogoUrl(val);
                  setPendingFile(null);
                  setPendingDataUrl('');
                  setCheckResult(null);
                  if (val.trim() !== savedLogoUrl.trim()) {
                    setVerifiedUrl(null);
                  } else {
                    setVerifiedUrl(val.trim() || null);
                  }
                }}
                placeholder="วางลิงก์รูปภาพ (https://...) หรือลิงก์ Google Drive"
              />
              <button
                type="button"
                onClick={handleCheckLogo}
                disabled={checking}
                className="bma-btn-outline shrink-0"
              >
                <SearchCheck className={`w-4 h-4 ${checking ? 'animate-pulse' : ''}`} />
                {checking ? 'กำลังตรวจสอบ...' : 'ตรวจสอบ'}
              </button>
            </div>

            {checkResult && (
              <div
                className="mt-2.5 p-3 rounded-xl flex items-center gap-3 text-xs"
                style={
                  checkResult.ok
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
                {checkResult.ok ? (
                  checkResult.url ? (
                    <img
                      src={checkResult.url}
                      alt="ตรวจสอบโลโก้"
                      className="w-11 h-11 object-contain rounded-lg bg-white p-1 shrink-0"
                    />
                  ) : (
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                  )
                ) : (
                  <XCircle className="w-5 h-5 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="font-bold">{checkResult.message}</div>
                  {checkResult.dimensions && (
                    <div className="text-[11px] opacity-85 mt-0.5">ขนาดภาพ: {checkResult.dimensions}</div>
                  )}
                </div>
              </div>
            )}

            <p className="text-[11px] text-[var(--muted)] mt-1.5">
              {needsCheck ? (
                <span className="text-amber-600 dark:text-amber-400 font-semibold">
                  * ต้องกดปุ่ม "ตรวจสอบ" URL โลโก้ให้ผ่านก่อนจึงจะบันทึกได้
                </span>
              ) : (
                'ต้องกดปุ่ม "ตรวจสอบ" ให้ผ่านก่อนเมื่อมีการเปลี่ยน URL โลโก้ · เว้นว่าง = ใช้โลโก้เริ่มต้น'
              )}
            </p>
          </div>

          <div className="bma-info-box p-3.5 text-xs text-[var(--muted)] flex items-start gap-2 leading-relaxed">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-[var(--brand-1)]" />
            <span>
              ข้อมูลนี้แสดงผลทันทีที่ <strong>หน้าโหลดระบบ</strong> · <strong>หัวเมนู</strong> ·{' '}
              <strong>Footer</strong> และ Tag{' '}
              <code className="px-1 py-0.5 rounded bg-black/5 dark:bg-white/10">{'{{ชื่อหน่วยงาน}}'}</code>{' '}
              <code className="px-1 py-0.5 rounded bg-black/5 dark:bg-white/10">{'{{ชื่อสังกัด}}'}</code> ในเอกสารรายงาน
            </span>
          </div>

          <div className="pt-2 flex justify-end">
            <button type="submit" disabled={saving || checking} className="bma-btn-primary">
              <Save className="w-4 h-4" />
              {saving ? 'กำลังบันทึก...' : 'บันทึกข้อมูล'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

export default OrgSettingsPage;
