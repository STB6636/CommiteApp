import { AlertTriangle, OctagonAlert, ShieldAlert } from 'lucide-react';
import { ResponsiveModal } from '@/components/common/ResponsiveModal';

export interface ConflictConfirmDialogProps {
  open: boolean;
  errors: ReadonlyArray<string>;
  warns: ReadonlyArray<string>;
  submitting?: boolean;
  onCancel: () => void;
  onForceConfirm: () => void;
}

export function ConflictConfirmDialog({
  open,
  errors,
  warns,
  submitting = false,
  onCancel,
  onForceConfirm,
}: ConflictConfirmDialogProps) {
  const hasErrors = errors.length > 0;
  const hasWarns = warns.length > 0;

  return (
    <ResponsiveModal
      open={open}
      onClose={onCancel}
      title="พบข้อขัดแย้งกับเงื่อนไขการแต่งตั้ง"
      subtitle="กรุณาตรวจสอบรายการด้านล่างก่อนยืนยันการบันทึก"
      icon="fa-triangle-exclamation"
      size="md"
      preventBackdropClose={submitting}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2 w-full">
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="bma-btn-outline disabled:opacity-50"
          >
            กลับไปแก้ไข
          </button>
          <button
            type="button"
            onClick={onForceConfirm}
            disabled={submitting}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-md transition hover:brightness-110 disabled:opacity-50 cursor-pointer"
            style={{
              background: 'linear-gradient(135deg, #6D28D9 0%, #7C3AED 100%)',
            }}
          >
            <ShieldAlert className="w-4 h-4" />
            <span>{submitting ? 'กำลังบันทึก...' : 'บันทึกโดยข้ามเงื่อนไข'}</span>
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {hasErrors && (
          <div className="rounded-xl border border-red-300 dark:border-red-800/70 bg-red-50/90 dark:bg-red-950/35 p-3.5">
            <div className="flex items-center gap-2 text-red-700 dark:text-red-300 font-bold text-xs mb-2">
              <OctagonAlert className="w-4 h-4 shrink-0" />
              <span>ไม่ผ่านเงื่อนไข ({errors.length} รายการ)</span>
            </div>
            <ul className="space-y-1.5 text-xs text-red-800 dark:text-red-200 list-disc pl-5 leading-relaxed">
              {errors.map((msg, idx) => (
                <li key={`err-${idx}`} className="break-words">
                  {msg}
                </li>
              ))}
            </ul>
          </div>
        )}

        {hasWarns && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-800/70 bg-amber-50/90 dark:bg-amber-950/30 p-3.5">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-bold text-xs mb-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>คำเตือน / รายการที่ปลดล็อกแล้ว ({warns.length} รายการ)</span>
            </div>
            <ul className="space-y-1.5 text-xs text-amber-900 dark:text-amber-200 list-disc pl-5 leading-relaxed">
              {warns.map((msg, idx) => (
                <li key={`warn-${idx}`} className="break-words">
                  {msg}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div
          className="rounded-xl px-3.5 py-2.5 text-[11.5px] leading-relaxed"
          style={{
            backgroundColor: 'var(--surface2)',
            border: '1px solid var(--border)',
            color: 'var(--muted)',
          }}
        >
          <strong className="text-[var(--text)]">คำแนะนำ :</strong>{' '}
          ท่านสามารถกด <strong className="text-[var(--text)]">&ldquo;กลับไปแก้ไข&rdquo;</strong>{' '}
          เพื่อปรับรายชื่อหรือติ๊ก &ldquo;ปลดล็อกเงื่อนไข&rdquo; ในคณะกรรมการชุดที่เกี่ยวข้อง
          หรือกด <strong className="text-[#7C3AED] dark:text-purple-300">&ldquo;บันทึกโดยข้ามเงื่อนไข&rdquo;</strong>{' '}
          เพื่อยืนยันการบันทึกโครงการนี้
        </div>
      </div>
    </ResponsiveModal>
  );
}
