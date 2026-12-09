import type { CSSProperties } from 'react';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useUiStore } from '@/stores/useUiStore';
import { toast } from '@/stores/useToastStore';

export type BmaFlipLoaderMode = 'splash' | 'mask' | 'page' | 'inline';

export interface BmaFlipLoaderProps {
  mode?: BmaFlipLoaderMode;
  /** Used for `mask` mode; when omitted, binds to `useUiStore.blockingLoader.open`. */
  open?: boolean;
  message?: string;
  subtitle?: string;
  /** Override spinner diameter in px (defaults: splash=104, mask=74, page=96, inline=56). */
  size?: number;
  logoBma?: string;
  logoDept?: string;
  /** Watchdog duration in ms for `mask` mode (default: 60_000ms). */
  watchdogMs?: number;
  onWatchdogTimeout?: () => void;
  className?: string;
}

const MODE_DEFAULT_SIZES: Record<BmaFlipLoaderMode, number> = {
  splash: 104,
  mask: 74,
  page: 96,
  inline: 56,
};

export function normalizeLogoUrl(url?: string | null): string {
  const raw = String(url ?? '').trim();
  if (!raw) return '';
  // Use lh3.googleusercontent.com/d/<id> instead of drive.google.com/thumbnail
  // because /thumbnail converts transparent PNGs to JPEG with a black background.
  const driveMatch = raw.match(/(?:\/d\/|[?&]id=|\/file\/d\/)([-\w]{25,})/);
  if (driveMatch) {
    return `https://lh3.googleusercontent.com/d/${driveMatch[1]}`;
  }
  if (/^[-\w]{25,}$/.test(raw)) {
    return `https://lh3.googleusercontent.com/d/${raw}`;
  }
  return raw;
}

export function BmaFlipLoader({
  mode = 'page',
  open,
  message,
  subtitle,
  size,
  logoBma,
  logoDept,
  watchdogMs = 60_000,
  onWatchdogTimeout,
  className = '',
}: BmaFlipLoaderProps) {
  const storeBlocking = useUiStore((s) => s.blockingLoader);
  const hideBlockingLoader = useUiStore((s) => s.hideBlockingLoader);
  const storeLogoBma = useUiStore((s) => s.logoBma);
  const storeLogoUrl = useUiStore((s) => s.logoUrl);

  const isMask = mode === 'mask';
  const isOpen = isMask ? (open ?? storeBlocking.open) : true;
  const effectiveMessage =
    message ?? (isMask ? storeBlocking.message ?? 'กำลังดำเนินการ...' : 'กำลังโหลดข้อมูล...');
  const effectiveSize = size ?? MODE_DEFAULT_SIZES[mode];

  const resolvedBma = normalizeLogoUrl(logoBma ?? storeLogoBma);
  const resolvedDept = normalizeLogoUrl(logoDept ?? storeLogoUrl);

  // 60-second watchdog for blocking mask overlay (re-arms on each showBlockingLoader call)
  useEffect(() => {
    if (!isMask || !isOpen || watchdogMs <= 0) return undefined;

    const timer = window.setTimeout(() => {
      if (onWatchdogTimeout) {
        onWatchdogTimeout();
      } else {
        hideBlockingLoader();
      }
      toast.warning(
        'ระบบปิดหน้าจอรอโดยอัตโนมัติ หากข้อมูลยังไม่อัปเดต กรุณากดรีเฟรชหรือลองใหม่อีกครั้ง',
        { title: 'การทำงานใช้เวลานานผิดปกติ', duration: 6000 }
      );
    }, watchdogMs);

    return () => window.clearTimeout(timer);
  }, [
    isMask,
    isOpen,
    watchdogMs,
    onWatchdogTimeout,
    hideBlockingLoader,
    storeBlocking.seq,
    effectiveMessage,
  ]);

  const spinnerStyle = {
    '--ld-size': `${effectiveSize}px`,
    ...(resolvedBma ? { '--logo-bma': `url(${JSON.stringify(resolvedBma)})` } : {}),
    ...(resolvedDept ? { '--logo-dept': `url(${JSON.stringify(resolvedDept)})` } : {}),
  } as CSSProperties;

  if (mode === 'mask') {
    if (!isOpen || typeof document === 'undefined') return null;

    return createPortal(
      <div
        role="status"
        aria-live="assertive"
        aria-busy="true"
        className={`fixed inset-0 z-[10040] bg-slate-950/45 backdrop-blur-xs flex items-center justify-center p-4 ${className}`}
      >
        <div className="bg-white dark:bg-[#182224] border border-[#D6E5D8] dark:border-[#2D4044] rounded-2xl px-8 py-6 shadow-2xl flex flex-col items-center gap-3.5 min-w-[220px]">
          <div className="bma-flip-loader" style={spinnerStyle} aria-hidden="true" />
          <p className="text-sm font-bold text-[#2F5D62] dark:text-[#EEF5F4] text-center leading-snug">
            {effectiveMessage}
          </p>
          {subtitle && (
            <p className="text-xs text-slate-500 dark:text-[#94B2B0] -mt-2 text-center">
              {subtitle}
            </p>
          )}
          <div className="ld-bar">
            <span />
          </div>
        </div>
      </div>,
      document.body
    );
  }

  if (mode === 'splash') {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`fixed inset-0 z-[10030] flex flex-col items-center justify-center gap-5 p-6 bg-gradient-to-br from-[#2F5D62] via-[#457A7F] to-[#558E93] dark:from-[#111819] dark:via-[#1C2F32] dark:to-[#2F5257] text-white ${className}`}
      >
        <div className="bma-flip-loader drop-shadow-xl" style={spinnerStyle} aria-hidden="true" />
        <div className="text-center space-y-1.5">
          <p className="text-base sm:text-lg font-extrabold tracking-tight">
            {message ?? 'ระบบบริหารจัดการรายชื่อคณะกรรมการ'}
          </p>
          {subtitle && <p className="text-xs sm:text-sm text-[#E6F3E8]/90">{subtitle}</p>}
        </div>
        <div className="ld-bar bg-white/25">
          <span />
        </div>
      </div>
    );
  }

  if (mode === 'inline') {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`flex items-center justify-center gap-3 py-8 px-4 ${className}`}
      >
        <div className="bma-flip-loader" style={spinnerStyle} aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-bold text-[#2F5D62] dark:text-[#C4DFAA]">
            {effectiveMessage}
          </p>
          {subtitle && <p className="text-[11px] text-slate-500 dark:text-[#94B2B0]">{subtitle}</p>}
        </div>
      </div>
    );
  }

  // Default: mode === 'page'
  return (
    <div
      role="status"
      aria-live="polite"
      className={`min-h-[54vh] flex flex-col items-center justify-center gap-4 text-center p-6 ${className}`}
    >
      <div className="bma-flip-loader" style={spinnerStyle} aria-hidden="true" />
      <p className="text-sm sm:text-base font-bold text-[#2F5D62] dark:text-[#EEF5F4]">
        {effectiveMessage}
      </p>
      {subtitle && (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#E6F3E8] dark:bg-[#1F3639] text-[#2F5D62] dark:text-[#C4DFAA]">
          {subtitle}
        </span>
      )}
      <div className="ld-bar">
        <span />
      </div>
    </div>
  );
}
