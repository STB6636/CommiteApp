import { useState } from 'react';
import { FileDown, FileText, Info, Loader2, Printer } from 'lucide-react';
import { ResponsiveModal } from '@/components/common/ResponsiveModal';
import { printHtmlViaHiddenIframe } from '@/services/reportPdfService';
import { toast } from '@/stores/useToastStore';

export interface PdfPreviewModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  html: string;
  onGasExport?: () => Promise<void>;
  gasExportLabel?: string;
  gasExportLoading?: boolean;
}

export function PdfPreviewModal({
  open,
  onClose,
  title = 'ตัวอย่างรายงาน PDF (A4)',
  subtitle,
  html,
  onGasExport,
  gasExportLabel = 'สร้างผ่าน Google Docs Template',
  gasExportLoading = false,
}: PdfPreviewModalProps) {
  const [printing, setPrinting] = useState(false);

  const handlePrint = async () => {
    if (!html) {
      toast.warning('ไม่มีเนื้อหารายงานสำหรับพิมพ์');
      return;
    }
    setPrinting(true);
    try {
      await printHtmlViaHiddenIframe(html);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ไม่สามารถสั่งพิมพ์เอกสารได้');
    } finally {
      setPrinting(false);
    }
  };

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      icon="fa-file-pdf"
      size="xl"
      bodyClassName="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3"
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              disabled={printing || !html}
              className="bma-btn-primary"
            >
              {printing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Printer className="w-4 h-4" />
              )}
              <span>พิมพ์ / บันทึก PDF (A4)</span>
            </button>

            {onGasExport && (
              <button
                type="button"
                onClick={onGasExport}
                disabled={gasExportLoading || printing}
                className="bma-btn-outline"
              >
                {gasExportLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileDown className="w-4 h-4" />
                )}
                <span>{gasExportLabel}</span>
              </button>
            )}
          </div>

          <button type="button" onClick={onClose} className="bma-btn-outline">
            ปิด
          </button>
        </div>
      }
    >
      <div
        className="rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2"
        style={{
          backgroundColor: 'var(--surface2)',
          border: '1px solid var(--border)',
          color: 'var(--muted)',
        }}
      >
        <Info className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--brand-1)' }} />
        <p className="leading-relaxed">
          จัดหน้าเอกสารขนาด <strong className="text-[var(--text)]">A4 แนวตั้ง</strong> พร้อมใช้งานทันที —
          กดปุ่ม <strong className="text-[var(--text)]">&ldquo;พิมพ์ / บันทึก PDF (A4)&rdquo;</strong> แล้วเลือก{' '}
          <strong className="text-[var(--text)]">Save as PDF</strong> เพื่อบันทึกไฟล์ลงเครื่องโดยไม่สร้างไฟล์ตกค้างบนคลาวด์
        </p>
      </div>

      {html ? (
        <div
          className="rounded-xl overflow-hidden shadow-inner"
          style={{
            border: '1px solid var(--border)',
            backgroundColor: '#E2E8F0',
          }}
        >
          <iframe
            title={title}
            srcDoc={html}
            sandbox=""
            className="w-full h-[64vh] min-h-[420px] border-0 block bg-white"
          />
        </div>
      ) : (
        <div className="py-16 text-center text-sm text-[var(--muted)] flex flex-col items-center gap-2">
          <FileText className="w-8 h-8 opacity-40" />
          <span>ไม่พบเนื้อหารายงาน</span>
        </div>
      )}
    </ResponsiveModal>
  );
}
