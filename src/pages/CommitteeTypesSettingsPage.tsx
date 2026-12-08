import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronUp,
  Info,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  UsersRound,
  X,
} from 'lucide-react';
import { BmaFlipLoader } from '@/components/common/BmaFlipLoader';
import { ResponsiveModal } from '@/components/common/ResponsiveModal';
import { SectionBar } from '@/components/common/SectionBar';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { QUERY_KEYS } from '@/lib/queryClient';
import { commiteService } from '@/services/commiteService';
import { confirmDialog } from '@/stores/useConfirmStore';
import { toast } from '@/stores/useToastStore';
import { useUiStore } from '@/stores/useUiStore';
import type { CommitteeTypeItem } from '@/types/commite.types';
import { COM_PALETTE, getComPalettePair } from '@/utils/formatters';

const CTYPE_QUERY_KEY = ['commiteapp', 'committee_types'] as const;

export function CommitteeTypesSettingsPage() {
  const theme = useOptionalTheme();
  const isDark = Boolean(theme?.isDark);
  const queryClient = useQueryClient();

  const showBlockingLoader = useUiStore((s) => s.showBlockingLoader);
  const hideBlockingLoader = useUiStore((s) => s.hideBlockingLoader);

  const { data: items = [], isLoading, isFetching, refetch } = useQuery({
    queryKey: CTYPE_QUERY_KEY,
    queryFn: () => commiteService.listCommitteeTypes(),
  });

  // Load projects to calculate real usage count per committee type
  const { data: projects = [] } = useQuery({
    queryKey: [...QUERY_KEYS.projects, 'all'],
    queryFn: () => commiteService.listProjects('all'),
  });

  const usageByCtype = useMemo(() => {
    const map = new Map<string, number>();
    for (const proj of projects) {
      for (const com of proj.committees ?? []) {
        const key = String(com.ctype || '').trim();
        if (key) {
          map.set(key, (map.get(key) ?? 0) + 1);
        }
      }
    }
    return map;
  }, [projects]);

  // Batch add modal state
  const [addOpen, setAddOpen] = useState(false);
  const [batchRows, setBatchRows] = useState<string[]>(['']);
  const [submittingBatch, setSubmittingBatch] = useState(false);
  const rowInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  // Edit (Cascade Rename) modal state
  const [editItem, setEditItem] = useState<CommitteeTypeItem | null>(null);
  const [editName, setEditName] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Reorder state
  const [reordering, setReordering] = useState(false);

  const invalidateCommitteeTypeCaches = (includeProjects = false) => {
    const tasks: Promise<unknown>[] = [
      queryClient.invalidateQueries({ queryKey: CTYPE_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: ['commite-committee-types'] }),
      queryClient.invalidateQueries({ queryKey: [...QUERY_KEYS.committees, 'types'] }),
    ];
    if (includeProjects) {
      tasks.push(
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.projects }),
        queryClient.invalidateQueries({ queryKey: ['projects'] }),
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.committeeScores })
      );
    }
    return Promise.all(tasks);
  };

  const openAddModal = () => {
    setBatchRows(['']);
    setAddOpen(true);
    window.setTimeout(() => rowInputRefs.current[0]?.focus(), 60);
  };

  const handleBatchRowChange = (idx: number, value: string) => {
    setBatchRows((prev) => prev.map((v, i) => (i === idx ? value : v)));
  };

  const handleBatchAddRow = (focusIndex?: number) => {
    setBatchRows((prev) => [...prev, '']);
    const targetIdx = focusIndex ?? batchRows.length;
    window.setTimeout(() => rowInputRefs.current[targetIdx]?.focus(), 30);
  };

  const handleBatchRemoveRow = (idx: number) => {
    setBatchRows((prev) => (prev.length <= 1 ? [''] : prev.filter((_, i) => i !== idx)));
  };

  const handleBatchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, idx: number) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (idx === batchRows.length - 1) {
        handleBatchAddRow(idx + 1);
      } else {
        rowInputRefs.current[idx + 1]?.focus();
      }
    }
  };

  const handleSaveBatch = async () => {
    const cleaned = Array.from(new Set(batchRows.map((s) => s.trim()).filter(Boolean)));
    if (cleaned.length === 0) {
      toast.warning('กรุณากรอกชื่อประเภทคณะกรรมการอย่างน้อย 1 รายการ');
      return;
    }

    setSubmittingBatch(true);
    showBlockingLoader('กำลังเพิ่มประเภทคณะกรรมการ...');
    try {
      const inserted = await commiteService.saveCommitteeTypesBatch(cleaned);
      const dupCount = cleaned.length - inserted.length;
      await invalidateCommitteeTypeCaches(false);
      setAddOpen(false);
      if (inserted.length === 0) {
        toast.info('รายการที่กรอกมีอยู่ในระบบแล้วทั้งหมด');
      } else {
        toast.success(
          `เพิ่มสำเร็จ ${inserted.length} รายการ${dupCount > 0 ? ` (ข้ามรายการซ้ำ ${dupCount})` : ''}`
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ไม่สามารถเพิ่มประเภทคณะกรรมการได้');
    } finally {
      hideBlockingLoader();
      setSubmittingBatch(false);
    }
  };

  const openEditModal = (item: CommitteeTypeItem) => {
    setEditItem(item);
    setEditName(item.name);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editItem) return;
    const trimmed = editName.trim();
    if (!trimmed) {
      toast.warning('กรุณากรอกชื่อประเภทคณะกรรมการ');
      return;
    }
    if (trimmed === editItem.name.trim()) {
      setEditItem(null);
      return;
    }

    setSavingEdit(true);
    showBlockingLoader('กำลังเปลี่ยนชื่อและอัปเดตข้อมูลที่อ้างอิง...');
    try {
      const res = await commiteService.renameCommitteeType(editItem.id, trimmed);
      await invalidateCommitteeTypeCaches(true);
      setEditItem(null);
      toast.success(
        `เปลี่ยนชื่อเรียบร้อย · อัปเดตคณะกรรมการที่อ้างอิง ${res.affected_committees.toLocaleString('th-TH')} รายการ`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ไม่สามารถเปลี่ยนชื่อประเภทคณะกรรมการได้');
    } finally {
      hideBlockingLoader();
      setSavingEdit(false);
    }
  };

  const handleDelete = async (item: CommitteeTypeItem) => {
    const usedCount = usageByCtype.get(item.name.trim()) ?? 0;
    const confirmed = await confirmDialog({
      variant: 'danger',
      title: 'ลบประเภทคณะกรรมการ?',
      subtitle: 'การลบจะนำตัวเลือกนี้ออกจาก Dropdown ในฟอร์มโครงการ',
      targetCard: {
        icon: 'fa-users',
        title: item.name,
        badge: `ใช้งานอยู่ ${usedCount.toLocaleString('th-TH')} คณะฯ`,
        subtitle: `ลำดับที่ ${item.seq}`,
      },
      warningNote:
        usedCount > 0
          ? {
              tone: 'danger',
              text: `ประเภทนี้ถูกใช้งานอยู่ในโครงการแล้ว ${usedCount.toLocaleString('th-TH')} คณะฯ — ข้อมูลโครงการเดิมจะยังคงชื่อเดิมไว้ แต่จะไม่แสดงในตัวเลือกใหม่`,
            }
          : {
              tone: 'info',
              text: 'ยังไม่พบโครงการที่ใช้งานประเภทนี้ สามารถลบได้อย่างปลอดภัย',
            },
      confirmText: 'ยืนยันลบรายการ',
      cancelText: 'ยกเลิก',
    });

    if (!confirmed) return;

    showBlockingLoader('กำลังลบประเภทคณะกรรมการ...');
    try {
      await commiteService.deleteCommitteeType(item.id);
      await invalidateCommitteeTypeCaches(false);
      toast.success(`ลบ "${item.name}" เรียบร้อยแล้ว`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ไม่สามารถลบประเภทคณะกรรมการได้');
    } finally {
      hideBlockingLoader();
    }
  };

  const handleMove = async (index: number, dir: -1 | 1) => {
    const targetIdx = index + dir;
    if (reordering || targetIdx < 0 || targetIdx >= items.length) return;

    const reordered = [...items];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);

    const optimistic: CommitteeTypeItem[] = reordered.map((it, idx) => ({
      ...it,
      seq: idx + 1,
    }));

    // Optimistic cache update so color preview badge shifts immediately
    queryClient.setQueryData<CommitteeTypeItem[]>(CTYPE_QUERY_KEY, optimistic);
    setReordering(true);
    try {
      await commiteService.reorderCommitteeTypes(optimistic.map((it) => it.id));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['commite-committee-types'] }),
        queryClient.invalidateQueries({ queryKey: [...QUERY_KEYS.committees, 'types'] }),
      ]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ไม่สามารถบันทึกลำดับใหม่ได้');
      await invalidateCommitteeTypeCaches(false);
    } finally {
      setReordering(false);
    }
  };

  if (isLoading) {
    return <BmaFlipLoader mode="page" message="กำลังโหลดประเภทคณะกรรมการ..." />;
  }

  return (
    <div className="space-y-4">
      <SectionBar
        title="ตั้งค่าประเภทคณะกรรมการ"
        subtitle="จัดการตัวเลือกประเภทคณะกรรมการ Cascade Rename และลำดับสีประจำคณะฯ"
        icon={UsersRound}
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
            <button type="button" onClick={openAddModal} className="bma-btn-primary !py-2 !text-xs">
              <Plus className="w-3.5 h-3.5" />
              เพิ่มรายการ
            </button>
          </>
        }
      />

      <div
        className="bma-card p-3.5 flex flex-wrap items-start gap-2.5 text-xs text-[var(--muted)] leading-relaxed"
        style={{ borderLeft: '4px solid var(--brand-2)' }}
      >
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-[var(--brand-1)]" />
        <div className="flex-1 min-w-0 space-y-1">
          <div>
            <strong className="text-[var(--brand-1)]">ใช้กับ :</strong> Dropdown "ประเภทคณะกรรมการ" ในฟอร์มเพิ่มโครงการ/กิจกรรม ·
            ระบบจะเพิ่มตัวเลือก <strong>"อื่นๆ"</strong> ให้อัตโนมัติเสมอ
          </div>
          <div className="text-amber-700 dark:text-amber-300">
            * ประเภทที่มีคำว่า <strong>"ร่างขอบเขต"</strong> จะถูกนับเป็นคณะกรรมการ TOR (ใช้กฎเว้น 1 โครงการ) ·
            สีประจำประเภทคำนวณอัตโนมัติจากลำดับ (<code>seq % 4</code> : เขียว → ส้ม → แดง → น้ำเงิน)
          </div>
        </div>
      </div>

      {/* Palette Legend */}
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <span className="text-[var(--muted)] font-semibold">ชุดสีประจำคณะกรรมการ (COM_PALETTE):</span>
        {COM_PALETTE.map((entry, idx) => {
          const [from, to] = isDark ? entry.dark : entry.light;
          return (
            <span
              key={entry.k}
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-white font-bold"
              style={{ background: `linear-gradient(120deg, ${from}, ${to})` }}
            >
              <span>ลำดับ % 4 = {idx}</span>
              <span>· {entry.name}</span>
            </span>
          );
        })}
      </div>

      <div className="bma-card overflow-hidden">
        <div
          className="px-4 py-3 flex items-center gap-2 text-white"
          style={{ background: 'var(--header-bg)' }}
        >
          <UsersRound className="w-4 h-4" />
          <span className="text-sm font-bold">รายการประเภทคณะกรรมการ</span>
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/20">
            {items.length} รายการ
          </span>
          <span className="text-[11px] text-white/85 ml-auto hidden sm:block">
            ใช้ปุ่ม ▲▼ จัดลำดับและเปลี่ยนสีแสดงผลแบบเรียลไทม์
          </span>
        </div>

        <div className="p-4">
          {items.length === 0 ? (
            <div className="text-center py-10 text-sm text-[var(--muted)]">
              ยังไม่มีประเภทคณะกรรมการ — กดปุ่ม "เพิ่มรายการ" เพื่อเริ่มต้น
            </div>
          ) : (
            <div className="grid gap-2.5 md:grid-cols-2 lg:grid-cols-3">
              {items.map((item, idx) => {
                const seqVal = Number(item.seq ?? idx + 1);
                const paletteEntry = COM_PALETTE[Math.abs(Math.trunc(seqVal)) % COM_PALETTE.length];
                const [fromColor, toColor] = getComPalettePair(seqVal, isDark);
                const usedCount = usageByCtype.get(item.name.trim()) ?? 0;

                return (
                  <div
                    key={item.id}
                    className="flex items-start gap-2 rounded-xl px-3 py-2.5 transition-colors"
                    style={{
                      backgroundColor: 'var(--surface2)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div className="flex flex-col gap-0.5 shrink-0 pt-0.5">
                      <button
                        type="button"
                        onClick={() => handleMove(idx, -1)}
                        disabled={idx === 0 || reordering}
                        title="เลื่อนขึ้น"
                        aria-label={`เลื่อน ${item.name} ขึ้น`}
                        className="p-0.5 rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--brand-1)] disabled:opacity-35"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMove(idx, 1)}
                        disabled={idx === items.length - 1 || reordering}
                        title="เลื่อนลง"
                        aria-label={`เลื่อน ${item.name} ลง`}
                        className="p-0.5 rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--brand-1)] disabled:opacity-35"
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold text-white"
                          style={{ background: `linear-gradient(120deg, ${fromColor}, ${toColor})` }}
                        >
                          #{seqVal} · สี{paletteEntry.name}
                        </span>
                        <span
                          className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                          style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
                        >
                          ใช้ {usedCount} คณะฯ
                        </span>
                      </div>
                      <p className="text-[13px] font-semibold text-[var(--text)] leading-snug break-words">
                        {item.name}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        title="แก้ไขชื่อ (Cascade Rename)"
                        aria-label={`แก้ไข ${item.name}`}
                        className="p-1.5 rounded-lg text-amber-600 dark:text-amber-400 hover:bg-amber-500/15 transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(item)}
                        title="ลบรายการ"
                        aria-label={`ลบ ${item.name}`}
                        className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-500/15 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Batch Add Modal */}
      <ResponsiveModal
        open={addOpen}
        onClose={() => !submittingBatch && setAddOpen(false)}
        title="เพิ่มประเภทคณะกรรมการ"
        subtitle="กดปุ่ม Enter เพื่อเพิ่มแถวใหม่ได้อย่างรวดเร็ว"
        icon="fa-plus"
        size="md"
        preventBackdropClose={submittingBatch}
        footer={
          <>
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              disabled={submittingBatch}
              className="bma-btn-outline"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              onClick={handleSaveBatch}
              disabled={submittingBatch}
              className="bma-btn-primary"
            >
              <Save className="w-4 h-4" />
              {submittingBatch ? 'กำลังบันทึก...' : 'บันทึกทั้งหมด'}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className="bma-label !mb-0">รายการประเภทคณะกรรมการที่ต้องการเพิ่ม</label>
            <button
              type="button"
              onClick={() => handleBatchAddRow()}
              className="bma-btn-outline !py-1 !px-2.5 !text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              เพิ่มแถว
            </button>
          </div>

          <div className="space-y-2 max-h-[50vh] overflow-y-auto pr-1">
            {batchRows.map((val, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <span className="w-6 text-center text-xs font-bold text-[var(--muted)] shrink-0">
                  {idx + 1}.
                </span>
                <input
                  ref={(el) => {
                    rowInputRefs.current[idx] = el;
                  }}
                  type="text"
                  value={val}
                  onChange={(e) => handleBatchRowChange(idx, e.target.value)}
                  onKeyDown={(e) => handleBatchKeyDown(e, idx)}
                  placeholder="เช่น ตรวจรับพัสดุ, กำหนดราคากลาง, ร่างขอบเขตของงาน (TOR)"
                  className="bma-input flex-1"
                />
                <button
                  type="button"
                  onClick={() => handleBatchRemoveRow(idx)}
                  aria-label="ลบแถว"
                  className="p-2 rounded-lg text-[var(--muted)] hover:text-red-600 hover:bg-red-500/10"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <p className="text-[11px] text-[var(--muted)]">
            เคล็ดลับ: พิมพ์ชื่อแล้วกด <strong>Enter</strong> เพื่อเพิ่มช่องถัดไปอัตโนมัติ · รายการที่ซ้ำกับที่มีอยู่จะถูกข้ามให้อัตโนมัติ
          </p>
        </div>
      </ResponsiveModal>

      {/* Cascade Rename Modal */}
      <ResponsiveModal
        open={Boolean(editItem)}
        onClose={() => !savingEdit && setEditItem(null)}
        title="แก้ไขประเภทคณะกรรมการ (Cascade Rename)"
        subtitle={editItem ? `ชื่อเดิม: ${editItem.name}` : undefined}
        icon="fa-pen"
        size="md"
        preventBackdropClose={savingEdit}
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditItem(null)}
              disabled={savingEdit}
              className="bma-btn-outline"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              form="editCtypeForm"
              disabled={savingEdit}
              className="bma-btn-primary"
            >
              <Save className="w-4 h-4" />
              {savingEdit ? 'กำลังบันทึก...' : 'บันทึกการเปลี่ยนชื่อ'}
            </button>
          </>
        }
      >
        <form id="editCtypeForm" onSubmit={handleSaveEdit} className="space-y-4">
          <div className="bma-info-box p-3 text-xs text-[var(--muted)] leading-relaxed">
            เมื่อเปลี่ยนชื่อ ระบบจะอัปเดตชื่อประเภทคณะกรรมการในทุกโครงการที่อ้างอิงชื่อเดิมโดยอัตโนมัติ (Cascade Rename)
          </div>
          <div>
            <label htmlFor="editCtypeInput" className="bma-label">
              ชื่อประเภทคณะกรรมการใหม่ *
            </label>
            <input
              id="editCtypeInput"
              type="text"
              className="bma-input"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              autoFocus
              required
            />
          </div>
        </form>
      </ResponsiveModal>
    </div>
  );
}

export default CommitteeTypesSettingsPage;
