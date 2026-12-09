import { CheckCircle2, AlertTriangle, Info, XCircle, X } from 'lucide-react';
import { useToastStore, type ToastVariant } from '@/stores/useToastStore';

const VARIANT_STYLES: Record<
  ToastVariant,
  {
    card: string;
    iconWrap: string;
    bar: string;
    Icon: typeof CheckCircle2;
  }
> = {
  success: {
    card: 'bg-white dark:bg-[#182224] border-emerald-200 dark:border-emerald-800/60',
    iconWrap: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    bar: 'bg-emerald-500',
    Icon: CheckCircle2,
  },
  error: {
    card: 'bg-white dark:bg-[#182224] border-rose-200 dark:border-rose-800/60',
    iconWrap: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
    bar: 'bg-rose-500',
    Icon: XCircle,
  },
  warning: {
    card: 'bg-white dark:bg-[#182224] border-amber-200 dark:border-amber-800/60',
    iconWrap: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
    bar: 'bg-amber-500',
    Icon: AlertTriangle,
  },
  info: {
    card: 'bg-white dark:bg-[#182224] border-[#D6E5D8] dark:border-[#2D4044]',
    iconWrap: 'bg-[#558E93]/15 text-[#558E93] dark:text-[#73A9AD]',
    bar: 'bg-gradient-to-r from-[#2F5D62] to-[#558E93]',
    Icon: Info,
  },
};

export function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts);
  const dismissToast = useToastStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div id="bmaToastWrapper" aria-live="polite" aria-atomic="false" className="no-print">
      {toasts.map((item) => {
        const style = VARIANT_STYLES[item.variant];
        const Icon = style.Icon;

        return (
          <div
            key={item.id}
            role="status"
            className={`bma-toast-card relative overflow-hidden rounded-2xl border shadow-xl backdrop-blur-md ${style.card}`}
          >
            <div className="flex items-start gap-3 px-3.5 py-3">
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${style.iconWrap}`}
              >
                <Icon className="w-4 h-4" />
              </div>

              <div className="min-w-0 flex-1 pt-0.5">
                {item.title && (
                  <p className="text-xs font-extrabold text-slate-900 dark:text-[#EEF5F4] leading-tight mb-0.5">
                    {item.title}
                  </p>
                )}
                <p className="text-xs sm:text-[13px] font-semibold text-slate-700 dark:text-[#E6F3E8]/90 leading-snug break-words">
                  {item.message}
                </p>
              </div>

              <button
                type="button"
                onClick={() => dismissToast(item.id)}
                aria-label="ปิดการแจ้งเตือน"
                className="w-6 h-6 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-[#E6F3E8] hover:bg-[#E6F3E8]/60 dark:hover:bg-white/10 flex items-center justify-center shrink-0 transition"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {item.duration > 0 && (
              <div className="h-1 w-full bg-slate-100 dark:bg-[#202D30]">
                <div
                  className={`h-full w-full bma-toast-progress ${style.bar}`}
                  style={{ animationDuration: `${item.duration}ms` }}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
