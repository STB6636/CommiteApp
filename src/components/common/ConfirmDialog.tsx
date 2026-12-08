import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  useConfirmStore,
  type ConfirmDialogVariant,
  type ConfirmWarningNote,
} from '@/stores/useConfirmStore';
import { acquireBodyScrollLock } from '@/utils/scrollLock';

const WIDTH_CLASSES = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
} as const;

function normalizeFaClass(icon: string | undefined, fallback: string): string {
  const raw = (icon || fallback).trim();
  if (/^fa-(solid|regular|brands)\s/.test(raw)) return raw;
  return `fa-solid ${raw}`;
}

function getDefaultIcon(variant: ConfirmDialogVariant): string {
  if (variant === 'danger') return 'fa-solid fa-trash-can';
  if (variant === 'warning') return 'fa-solid fa-triangle-exclamation';
  if (variant === 'logout') return 'fa-solid fa-right-from-bracket';
  return 'fa-solid fa-floppy-disk';
}

const WARNING_TONE_CLASSES: Record<
  NonNullable<ConfirmWarningNote['tone']>,
  { box: string; icon: string; defaultIcon: string }
> = {
  danger: {
    box: 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-200',
    icon: 'text-rose-600 dark:text-rose-400',
    defaultIcon: 'fa-solid fa-triangle-exclamation',
  },
  warning: {
    box: 'bg-amber-50 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-200',
    icon: 'text-amber-600 dark:text-amber-400',
    defaultIcon: 'fa-solid fa-triangle-exclamation',
  },
  info: {
    box: 'bg-[#FFF1E6] dark:bg-[#2A1D15] border-[#F5DFCE] dark:border-[#3D2B20] text-[#7C2D12] dark:text-[#FDBA74]',
    icon: 'text-[#C2410C] dark:text-[#FB923C]',
    defaultIcon: 'fa-solid fa-shield-halved',
  },
};

export function ConfirmDialog() {
  const current = useConfirmStore((s) => s.current);
  const respond = useConfirmStore((s) => s.respond);
  const titleId = useId();
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);

  const variant: ConfirmDialogVariant = current?.options.variant ?? 'primary';

  useEffect(() => {
    if (!current) return undefined;

    const releaseScrollLock = acquireBodyScrollLock();

    const targetBtn =
      variant === 'danger' || variant === 'logout'
        ? cancelBtnRef.current
        : confirmBtnRef.current;
    targetBtn?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        respond(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      releaseScrollLock();
    };
  }, [current, respond, variant]);

  if (!current || typeof document === 'undefined') return null;

  const { options } = current;
  const isDanger = variant === 'danger';
  const isWarning = variant === 'warning';
  const isLogout = variant === 'logout';

  const maxWidthKey =
    options.maxWidth ??
    (isLogout ? 'sm' : options.changes?.some((c) => c.monospace) ? 'lg' : 'md');

  const topBarClass = isDanger
    ? 'bg-gradient-to-r from-rose-500 to-red-600'
    : isWarning
      ? 'bg-gradient-to-r from-amber-500 to-orange-500'
      : 'bg-gradient-to-r from-[#C2410C] via-[#EA580C] to-[#FB923C]';

  const iconBadgeClass = isDanger
    ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400 ring-1 ring-rose-500/20'
    : isWarning
      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/25'
      : 'bg-orange-500/12 text-[#C2410C] dark:text-[#FB923C] ring-1 ring-orange-500/25';

  const confirmBtnClass =
    isDanger || isLogout
      ? 'bg-rose-600 hover:bg-rose-700 focus:ring-rose-500/50'
      : isWarning
        ? 'bg-amber-600 hover:bg-amber-700 focus:ring-amber-500/50'
        : 'bg-gradient-to-r from-[#C2410C] to-[#EA580C] hover:brightness-105 focus:ring-orange-500/50';

  const iconClass = normalizeFaClass(options.icon, getDefaultIcon(variant));
  const confirmBtnIconClass = options.confirmIcon
    ? normalizeFaClass(options.confirmIcon, '')
    : isDanger
      ? 'fa-solid fa-trash-can'
      : isWarning
        ? 'fa-solid fa-check'
        : isLogout
          ? 'fa-solid fa-right-from-bracket'
          : 'fa-solid fa-floppy-disk';

  const cancelLabel = options.cancelText ?? (isLogout ? 'อยู่ในระบบต่อ' : 'ยกเลิก');
  const confirmLabel =
    options.confirmText ??
    (isDanger ? 'ยืนยันลบ' : isWarning ? 'ดำเนินการต่อ' : isLogout ? 'ออกจากระบบ' : 'ยืนยันบันทึก');

  const warningTone = options.warningNote
    ? WARNING_TONE_CLASSES[
        options.warningNote.tone ?? (isDanger ? 'danger' : isWarning ? 'warning' : 'info')
      ]
    : null;

  return createPortal(
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          respond(false);
        }
      }}
      className="fixed inset-0 z-[10050] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
    >
      <div
        className={`bma-confirm-enter w-full ${WIDTH_CLASSES[maxWidthKey]} rounded-2xl bg-white dark:bg-[#1F1712] border border-[#F5DFCE] dark:border-[#3D2B20] shadow-2xl overflow-hidden`}
      >
        <div className={`h-1 w-full ${topBarClass}`} />

        {isLogout ? (
          <div className="p-6 pb-4 text-center relative">
            <button
              type="button"
              onClick={() => respond(false)}
              aria-label="ปิดหน้าต่าง"
              className="absolute top-4 right-4 w-8 h-8 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-orange-100 hover:bg-orange-50 dark:hover:bg-white/10 flex items-center justify-center transition"
            >
              <i className="fa-solid fa-xmark" />
            </button>

            <div
              className={`w-12 h-12 mx-auto rounded-2xl ${iconBadgeClass} flex items-center justify-center text-xl`}
            >
              <i className={iconClass} />
            </div>

            <h3
              id={titleId}
              className="font-extrabold text-base text-slate-900 dark:text-[#FFF7ED] mt-3 leading-snug"
            >
              {options.title}
            </h3>
            {options.subtitle && (
              <p className="text-xs text-slate-500 dark:text-[#B89F8D] mt-1">{options.subtitle}</p>
            )}

            {options.userCard && (
              <div className="mt-4 rounded-xl bg-[#FFFBF7] dark:bg-[#261C15] border border-[#F5DFCE] dark:border-[#3D2B20] p-3 flex items-center gap-3 text-left">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#C2410C] to-[#F97316] text-white font-extrabold text-sm flex items-center justify-center shrink-0 shadow-sm">
                  {options.userCard.initials}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-extrabold text-sm text-slate-800 dark:text-[#FFF7ED] truncate">
                    {options.userCard.name}
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FFEDD5] dark:bg-[#3B2112] text-[#C2410C] dark:text-[#FDBA74] shrink-0">
                      {options.userCard.role}
                    </span>
                    {options.userCard.org && (
                      <span className="text-[11px] text-slate-500 dark:text-[#B89F8D] truncate">
                        {options.userCard.org}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {options.message && (
              <p className="mt-3 text-xs text-slate-600 dark:text-orange-100/80 leading-relaxed">
                {options.message}
              </p>
            )}

            {options.warningNote && warningTone && (
              <div
                className={`mt-3 rounded-xl border px-3 py-2 flex items-center gap-2 text-[11px] text-left ${warningTone.box}`}
              >
                <i
                  className={`${normalizeFaClass(options.warningNote.icon, warningTone.defaultIcon)} ${warningTone.icon} shrink-0`}
                />
                <span>{options.warningNote.text}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="p-6 pb-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3.5 min-w-0">
                <div
                  className={`w-11 h-11 rounded-2xl ${iconBadgeClass} flex items-center justify-center shrink-0 text-lg`}
                >
                  <i className={iconClass} />
                </div>
                <div className="min-w-0 pt-0.5">
                  <h3
                    id={titleId}
                    className="font-extrabold text-base text-slate-900 dark:text-[#FFF7ED] leading-snug"
                  >
                    {options.title}
                  </h3>
                  {options.subtitle && (
                    <p className="text-xs text-slate-500 dark:text-[#B89F8D] mt-0.5">
                      {options.subtitle}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => respond(false)}
                aria-label="ปิดหน้าต่าง"
                className="w-8 h-8 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-orange-100 hover:bg-orange-50 dark:hover:bg-white/10 flex items-center justify-center shrink-0 transition"
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>

            {options.message && (
              <p className="mt-3.5 text-sm text-slate-600 dark:text-orange-100/85 leading-relaxed whitespace-pre-line">
                {options.message}
              </p>
            )}

            {options.targetCard && (
              <div className="mt-4 rounded-xl bg-[#FFFBF7] dark:bg-[#261C15] border border-[#F5DFCE] dark:border-[#3D2B20] p-3.5 flex items-center gap-3">
                <div
                  className={`w-10 h-10 rounded-xl ${
                    isDanger
                      ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                      : isWarning
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : 'bg-orange-500/12 text-[#C2410C] dark:text-[#FB923C]'
                  } flex items-center justify-center shrink-0`}
                >
                  <i
                    className={normalizeFaClass(
                      options.targetCard.icon,
                      'fa-solid fa-circle-info'
                    )}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-sm text-slate-800 dark:text-[#FFF7ED] break-words">
                      {options.targetCard.title}
                    </span>
                    {options.targetCard.badge && (
                      <code className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#FFEDD5] dark:bg-[#3B2112] text-[#C2410C] dark:text-[#FDBA74]">
                        {options.targetCard.badge}
                      </code>
                    )}
                  </div>
                  {options.targetCard.subtitle && (
                    <p className="text-xs text-slate-500 dark:text-[#B89F8D] mt-0.5 truncate">
                      {options.targetCard.subtitle}
                    </p>
                  )}
                </div>
              </div>
            )}

            {options.changes && options.changes.length > 0 && (
              <div className="mt-4 space-y-2.5 max-h-[44vh] overflow-y-auto pr-0.5">
                {options.changes.map((item, idx) => {
                  const hasOld = Boolean(item.oldValue && item.oldValue.trim());
                  const hasNew = Boolean(item.newValue && item.newValue.trim());
                  const valueFontClass = item.monospace
                    ? 'font-mono text-[11px] break-all'
                    : 'text-xs break-words';

                  return (
                    <div
                      key={`${item.keyName || item.label}-${idx}`}
                      className="rounded-xl bg-[#FFFBF7] dark:bg-[#261C15] border border-[#F5DFCE] dark:border-[#3D2B20] p-3 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-slate-800 dark:text-[#FFF7ED]">
                          {item.label}
                        </span>
                        {item.keyName && (
                          <code className="text-[10px] px-1.5 py-0.5 rounded bg-orange-100/80 dark:bg-[#3B2112] text-[#7C2D12] dark:text-[#FDBA74]">
                            {item.keyName}
                          </code>
                        )}
                      </div>

                      <div className="flex items-start gap-2">
                        <span className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-200/90 dark:bg-[#3D2B20] text-slate-600 dark:text-[#B89F8D] mt-0.5">
                          เดิม
                        </span>
                        {hasOld ? (
                          <span
                            className={`${valueFontClass} text-slate-500 dark:text-[#B89F8D] ${
                              item.monospace ? '' : 'line-through'
                            }`}
                          >
                            {item.oldValue}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400 italic">(ว่าง)</span>
                        )}
                      </div>

                      <div className="flex items-start gap-2">
                        <span className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#FFEDD5] dark:bg-[#3B2112] text-[#C2410C] dark:text-[#FDBA74] mt-0.5">
                          ใหม่
                        </span>
                        {hasNew ? (
                          <span
                            className={`${valueFontClass} font-bold text-[#C2410C] dark:text-[#FB923C]`}
                          >
                            {item.newValue}
                          </span>
                        ) : (
                          <span className="text-xs text-amber-600 dark:text-amber-400 italic">
                            (ล้างค่าเป็นว่าง)
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {options.warningNote && warningTone && (
              <div
                className={`mt-3.5 rounded-xl border p-3 flex items-start gap-2.5 text-xs leading-relaxed ${warningTone.box}`}
              >
                <i
                  className={`${normalizeFaClass(options.warningNote.icon, warningTone.defaultIcon)} ${warningTone.icon} mt-0.5 shrink-0`}
                />
                <span>{options.warningNote.text}</span>
              </div>
            )}
          </div>
        )}

        <div
          className={`px-6 py-4 bg-[#FFFBF7] dark:bg-[#261C15]/80 border-t border-[#F5DFCE] dark:border-[#3D2B20] ${
            isLogout ? 'grid grid-cols-2 gap-2.5' : 'flex items-center justify-end gap-2.5'
          }`}
        >
          <button
            ref={cancelBtnRef}
            type="button"
            onClick={() => respond(false)}
            className="px-4 py-2 rounded-xl text-xs font-bold transition inline-flex items-center justify-center gap-1.5 border border-[#F5DFCE] dark:border-[#3D2B20] bg-white dark:bg-[#1F1712] text-[#7C2D12] dark:text-[#FED7AA] hover:bg-[#FFF1E6] dark:hover:bg-[#3B2112] focus:outline-none focus:ring-2 focus:ring-orange-400/40"
          >
            <span>{cancelLabel}</span>
          </button>

          <button
            ref={confirmBtnRef}
            type="button"
            onClick={() => respond(true)}
            className={`px-4 py-2 rounded-xl text-xs font-bold text-white shadow-sm transition inline-flex items-center justify-center gap-1.5 focus:outline-none focus:ring-2 ${confirmBtnClass}`}
          >
            <i className={confirmBtnIconClass} />
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
