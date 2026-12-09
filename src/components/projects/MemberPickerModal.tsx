import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  Layers,
  OctagonAlert,
  RotateCcw,
  Search,
  Users,
  X,
} from 'lucide-react';
import { ResponsiveModal } from '@/components/common/ResponsiveModal';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import type { ScoredPersonnelRow } from '@/services/personnelScoreService';
import type { CommitteeGroupKey } from '@/types/commite.types';
import { isOutStatus } from '@/utils/committeeRules';
import {
  GRAD_D,
  GRAD_L,
  formatFullName,
  formatPositionDisplay,
  normalizeCommitteeDisplayName,
  nv,
} from '@/utils/formatters';

export interface MemberPickerModalProps {
  open: boolean;
  title?: string;
  initialSelectedIds: ReadonlyArray<string>;
  personnel: ReadonlyArray<ScoredPersonnelRow>;
  usedElsewhereMap?: Record<string, CommitteeGroupKey | string>;
  unlockAll?: boolean;
  onClose: () => void;
  onConfirm: (selectedIds: string[]) => void;
}

type PickerSortMode = 'score' | 'name';

const NO_OFFICE_LABEL = '— ไม่ระบุสำนักงาน/กอง —';
const NO_DEPT_LABEL = '— ไม่ระบุส่วน/ฝ่าย —';

export function MemberPickerModal({
  open,
  title = 'เลือกรายชื่อคณะกรรมการ',
  initialSelectedIds,
  personnel,
  usedElsewhereMap = {},
  unlockAll = false,
  onClose,
  onConfirm,
}: MemberPickerModalProps) {
  const theme = useOptionalTheme();
  const isDark = Boolean(theme?.isDark);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [officeFilter, setOfficeFilter] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [divisionFilter, setDivisionFilter] = useState('');
  const [sortMode, setSortMode] = useState<PickerSortMode>('score');
  const [groupByOrg, setGroupByOrg] = useState(true);
  const [hideConflicted, setHideConflicted] = useState(false);

  const wasOpenRef = useRef(false);

  // Hydrate selection & reset transient filters ONLY on closed -> open transition
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setSelectedIds(Array.from(new Set(initialSelectedIds.map(String).filter(Boolean))));
      setSearchQuery('');
      setOfficeFilter('');
      setDepartmentFilter('');
      setDivisionFilter('');
      setSortMode('score');
      setGroupByOrg(true);
      setHideConflicted(false);
    }
    wasOpenRef.current = open;
  }, [open, initialSelectedIds]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  // Exclude OUT_STATUS ('ย้ายออก', 'ลาออก', 'เกษียณ')
  const activePersonnel = useMemo(
    () => personnel.filter((p) => !p.isOut && !isOutStatus(p.status_name)),
    [personnel]
  );

  // Cascading org options
  const officeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of activePersonnel) {
      const name = nv(p.office_name);
      if (name) set.add(name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [activePersonnel]);

  const departmentOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of activePersonnel) {
      if (officeFilter && nv(p.office_name) !== officeFilter) continue;
      const name = nv(p.department_name);
      if (name) set.add(name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [activePersonnel, officeFilter]);

  const divisionOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of activePersonnel) {
      if (officeFilter && nv(p.office_name) !== officeFilter) continue;
      if (departmentFilter && nv(p.department_name) !== departmentFilter) continue;
      const name = nv(p.division_name);
      if (name) set.add(name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [activePersonnel, officeFilter, departmentFilter]);

  const getConflictInfo = (p: ScoredPersonnelRow) => {
    const locked = Boolean(p.isLocked && !unlockAll);
    const dupGroup = usedElsewhereMap[p.id] ?? '';
    return {
      locked,
      dupGroup,
      hasConflict: locked || Boolean(dupGroup),
    };
  };

  // Filtered & sorted list (before hideConflicted toggle)
  const filteredBase = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = activePersonnel.filter((p) => {
      if (officeFilter && nv(p.office_name) !== officeFilter) return false;
      if (departmentFilter && nv(p.department_name) !== departmentFilter) return false;
      if (divisionFilter && nv(p.division_name) !== divisionFilter) return false;
      if (q) {
        const hay = [
          formatFullName(p),
          p.position_name,
          p.position_level_name,
          p.position_type_name,
          p.office_name,
          p.department_name,
          p.division_name,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return list.sort((a, b) => {
      const nameA = formatFullName(a);
      const nameB = formatFullName(b);
      if (sortMode === 'name') {
        return nameA.localeCompare(nameB, 'th');
      }
      if (a.score !== b.score) return a.score - b.score;
      return nameA.localeCompare(nameB, 'th');
    });
  }, [activePersonnel, officeFilter, departmentFilter, divisionFilter, searchQuery, sortMode]);

  const warnCount = useMemo(() => {
    let count = 0;
    for (const p of filteredBase) {
      const locked = Boolean(p.isLocked && !unlockAll);
      const dupGroup = usedElsewhereMap[p.id] ?? '';
      if (locked || dupGroup) count += 1;
    }
    return count;
  }, [filteredBase, unlockAll, usedElsewhereMap]);

  const displayedList = useMemo(() => {
    if (!hideConflicted) return filteredBase;
    return filteredBase.filter((p) => {
      if (selectedSet.has(p.id)) return true;
      const locked = Boolean(p.isLocked && !unlockAll);
      const dupGroup = usedElsewhereMap[p.id] ?? '';
      return !locked && !dupGroup;
    });
  }, [filteredBase, hideConflicted, selectedSet, unlockAll, usedElsewhereMap]);

  // Grouped tree: Office -> Department -> ScoredPersonnelRow[]
  const groupedTree = useMemo(() => {
    if (!groupByOrg) return [];

    const officeMap = new Map<
      string,
      { officeName: string; total: number; departments: Map<string, ScoredPersonnelRow[]> }
    >();

    for (const p of displayedList) {
      const officeName = nv(p.office_name) || NO_OFFICE_LABEL;
      const deptName = nv(p.department_name) || NO_DEPT_LABEL;

      let officeEntry = officeMap.get(officeName);
      if (!officeEntry) {
        officeEntry = { officeName, total: 0, departments: new Map() };
        officeMap.set(officeName, officeEntry);
      }
      officeEntry.total += 1;

      const deptRows = officeEntry.departments.get(deptName);
      if (deptRows) deptRows.push(p);
      else officeEntry.departments.set(deptName, [p]);
    }

    return Array.from(officeMap.values())
      .sort((a, b) => a.officeName.localeCompare(b.officeName, 'th'))
      .map((office) => ({
        officeName: office.officeName,
        total: office.total,
        departments: Array.from(office.departments.entries())
          .sort(([da], [db]) => da.localeCompare(db, 'th'))
          .map(([deptName, rows]) => ({ deptName, rows })),
      }));
  }, [displayedList, groupByOrg]);

  const togglePerson = (personId: string) => {
    setSelectedIds((prev) =>
      prev.includes(personId) ? prev.filter((id) => id !== personId) : [...prev, personId]
    );
  };

  const toggleDepartmentGroup = (rows: ReadonlyArray<ScoredPersonnelRow>) => {
    const ids = rows.map((r) => r.id);
    if (ids.length === 0) return;
    setSelectedIds((prev) => {
      const prevSet = new Set(prev);
      const allSelected = ids.every((id) => prevSet.has(id));
      if (allSelected) {
        const removeSet = new Set(ids);
        return prev.filter((id) => !removeSet.has(id));
      }
      const next = [...prev];
      for (const id of ids) {
        if (!prevSet.has(id)) next.push(id);
      }
      return next;
    });
  };

  const grads = isDark ? GRAD_D : GRAD_L;

  const renderPersonRow = (p: ScoredPersonnelRow) => {
    const isSelected = selectedSet.has(p.id);
    const { locked, dupGroup } = getConflictInfo(p);
    const fullName = formatFullName(p) || p.id;
    const posText = formatPositionDisplay(p.position_name, p.position_level_name);
    const unitText = nv(p.division_name) || nv(p.department_name) || nv(p.office_name) || '-';

    return (
      <label
        key={p.id}
        className="flex items-center gap-3 px-3.5 py-2.5 cursor-pointer transition-colors hover:bg-[var(--rowhover)]"
        style={{
          borderBottom: '1px solid var(--border)',
          backgroundColor: isSelected
            ? 'var(--chip)'
            : locked
              ? 'rgba(229, 57, 53, 0.06)'
              : undefined,
        }}
      >
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => togglePerson(p.id)}
          className="w-4 h-4 shrink-0 rounded cursor-pointer"
          style={{ accentColor: locked ? '#DC2626' : '#558E93' }}
        />

        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-[var(--text)] break-words leading-snug">
            {fullName}
          </p>
          <p className="text-[11px] text-[var(--muted)] break-words mt-0.5">
            {posText} · {unitText}
          </p>
          {p.lastServe && (
            <p className="text-[10.5px] text-[var(--muted)] break-words mt-0.5">
              ล่าสุด : {normalizeCommitteeDisplayName(p.lastServe.lastCtype)} · โครงการ{' '}
              {p.lastServe.lastFySeqLabel}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
          {locked && (
            <span
              title={
                p.lastServe
                  ? `เคยเป็น${normalizeCommitteeDisplayName(p.lastServe.lastCtype)} ในโครงการ ${p.lastServe.lastFySeqLabel} — ต้องเว้น 1 โครงการ`
                  : 'ติดเงื่อนไขเว้น 1 โครงการ'
              }
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-300"
            >
              <OctagonAlert className="w-3 h-3" />
              <span>! ติดเงื่อนไข</span>
            </span>
          )}
          {dupGroup && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-orange-100 text-orange-700 dark:bg-orange-950/70 dark:text-orange-300">
              <AlertTriangle className="w-3 h-3" />
              <span>! ซ้ำคณะ {dupGroup}</span>
            </span>
          )}
          <span
            title="คะแนนสะสม"
            className="inline-flex items-center justify-center min-w-[2rem] px-2 py-0.5 rounded-full text-xs font-extrabold text-white"
            style={{ background: 'linear-gradient(135deg, var(--brand-1), var(--brand-2))' }}
          >
            {p.score}
          </span>
        </div>
      </label>
    );
  };

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title={title}
      subtitle="เลือกบุคลากรเพื่อแต่งตั้งเป็นคณะกรรมการ (เรียงคะแนนน้อย → มาก เพื่อความโปร่งใส)"
      icon="fa-user-check"
      size="xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <div className="text-xs text-[var(--muted)] flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" style={{ color: 'var(--brand-1)' }} />
            <span>
              เลือกแล้ว <strong style={{ color: 'var(--brand-1)' }}>{selectedIds.length}</strong> คน
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="bma-btn-outline">
              ยกเลิก
            </button>
            <button
              type="button"
              onClick={() => onConfirm(selectedIds)}
              className="bma-btn-primary"
            >
              <Check className="w-4 h-4" />
              <span>ยืนยันรายชื่อ ({selectedIds.length} คน)</span>
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-3.5">
        {/* Red Rule 3 Notice Banner */}
        <div className="rounded-xl p-3 text-xs flex items-start gap-2.5 border border-red-300 dark:border-red-800/70 bg-red-50/90 dark:bg-red-950/35 text-red-800 dark:text-red-200">
          <OctagonAlert className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <span className="leading-relaxed">
            <strong className="text-red-700 dark:text-red-300">เงื่อนไขเว้น 1 โครงการ :</strong>{' '}
            ผู้ที่ติดเครื่องหมาย <strong>! ติดเงื่อนไข</strong> สีแดง
            เป็นคณะกรรมการในโครงการล่าสุดอยู่แล้ว (ทุกประเภท) ต้องเว้นอย่างน้อย 1 โครงการก่อนแต่งตั้งซ้ำ
          </span>
        </div>

        {/* Search + Cascading Org Filters + Sort */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-4">
            <label className="bma-label" htmlFor="member-picker-search">
              ค้นหาชื่อ / ตำแหน่ง / สังกัด
            </label>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none" />
              <input
                id="member-picker-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="เช่น สมชาย หรือ นักวิชาการพัสดุ..."
                className="bma-input !pl-9 !pr-8"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="ล้างคำค้นหา"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--text)]"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="bma-label" htmlFor="member-picker-office">
              สำนักงาน / กอง
            </label>
            <select
              id="member-picker-office"
              value={officeFilter}
              onChange={(e) => {
                setOfficeFilter(e.target.value);
                setDepartmentFilter('');
                setDivisionFilter('');
              }}
              className="bma-input !text-xs"
            >
              <option value="">ทั้งหมด</option>
              {officeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="bma-label" htmlFor="member-picker-dept">
              ส่วน / ฝ่าย
            </label>
            <select
              id="member-picker-dept"
              value={departmentFilter}
              onChange={(e) => {
                setDepartmentFilter(e.target.value);
                setDivisionFilter('');
              }}
              className="bma-input !text-xs"
            >
              <option value="">ทั้งหมด</option>
              {departmentOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="bma-label" htmlFor="member-picker-div">
              กลุ่มงาน
            </label>
            <select
              id="member-picker-div"
              value={divisionFilter}
              onChange={(e) => setDivisionFilter(e.target.value)}
              className="bma-input !text-xs"
            >
              <option value="">ทั้งหมด</option>
              {divisionOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="bma-label" htmlFor="member-picker-sort">
              เรียงตาม
            </label>
            <select
              id="member-picker-sort"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as PickerSortMode)}
              className="bma-input !text-xs"
            >
              <option value="score">คะแนนน้อย → มาก</option>
              <option value="name">ชื่อ ก → ฮ</option>
            </select>
          </div>
        </div>

        {/* Live Counters & Toggles */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span
            className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold"
            style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
          >
            แสดง {displayedList.length.toLocaleString('th-TH')} รายการ
          </span>

          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200">
            เลือกแล้ว {selectedIds.length.toLocaleString('th-TH')} คน
          </span>

          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-300">
            <OctagonAlert className="w-3.5 h-3.5" />
            <span>ติดเงื่อนไข {warnCount.toLocaleString('th-TH')} คน</span>
          </span>

          <label className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)] cursor-pointer select-none ml-1">
            <input
              type="checkbox"
              checked={groupByOrg}
              onChange={(e) => setGroupByOrg(e.target.checked)}
              className="w-3.5 h-3.5 rounded cursor-pointer"
              style={{ accentColor: '#558E93' }}
            />
            <span>จัดกลุ่มตามสังกัด</span>
          </label>

          <label className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={hideConflicted}
              onChange={(e) => setHideConflicted(e.target.checked)}
              className="w-3.5 h-3.5 rounded cursor-pointer"
              style={{ accentColor: '#DC2626' }}
            />
            <span>ซ่อนผู้ที่ติดเงื่อนไข</span>
          </label>

          <button
            type="button"
            onClick={() => setSelectedIds([])}
            disabled={selectedIds.length === 0}
            className="bma-btn-outline !py-1 !px-2.5 !text-xs ml-auto disabled:opacity-40"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>ล้างที่เลือก</span>
          </button>
        </div>

        {/* Scrollable Personnel List */}
        <div
          className="rounded-xl max-h-[46vh] overflow-y-auto"
          style={{ border: '1px solid var(--border)', backgroundColor: 'var(--surface)' }}
        >
          {displayedList.length === 0 ? (
            <div className="py-12 text-center text-sm text-[var(--muted)]">
              ไม่พบรายชื่อบุคลากรตามเงื่อนไขที่ค้นหา
            </div>
          ) : groupByOrg ? (
            <div>
              {groupedTree.map((office, gi) => {
                const [g0, g1] = grads[gi % grads.length];
                return (
                  <div key={office.officeName}>
                    {/* Sticky Office Header (fixed single-line height so sticky dept sub-header never overlaps) */}
                    <div
                      className="px-3.5 h-9 flex items-center gap-2 text-white sticky top-0 z-20"
                      style={{ background: `linear-gradient(120deg, ${g0}, ${g1})` }}
                    >
                      <Building2 className="w-3.5 h-3.5 shrink-0" />
                      <span
                        title={office.officeName}
                        className="text-xs font-bold truncate min-w-0 flex-1"
                      >
                        {office.officeName}
                      </span>
                      <span className="ml-auto inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-white/25 text-white shrink-0">
                        {office.total} คน
                      </span>
                    </div>

                    {office.departments.map((dept) => {
                      const allDeptSelected =
                        dept.rows.length > 0 && dept.rows.every((r) => selectedSet.has(r.id));
                      return (
                        <div key={`${office.officeName}::${dept.deptName}`}>
                          {/* Sticky Department Sub-header */}
                          <div
                            className="px-3.5 py-1.5 flex items-center gap-2 sticky top-9 z-10"
                            style={{
                              backgroundColor: 'var(--surface2)',
                              borderBottom: '1px solid var(--border)',
                            }}
                          >
                            <Layers
                              className="w-3.5 h-3.5 shrink-0"
                              style={{ color: 'var(--brand-1)' }}
                            />
                            <span className="text-[11.5px] font-bold text-[var(--text)] break-words">
                              {dept.deptName}
                            </span>
                            <span
                              className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ml-auto shrink-0"
                              style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
                            >
                              {dept.rows.length} คน
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleDepartmentGroup(dept.rows)}
                              className="bma-btn-outline !py-0.5 !px-2 !text-[10.5px] shrink-0"
                            >
                              {allDeptSelected ? 'ยกเลิกทั้งกลุ่ม' : 'เลือกทั้งกลุ่ม'}
                            </button>
                          </div>

                          {dept.rows.map((p) => renderPersonRow(p))}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          ) : (
            <div>{displayedList.map((p) => renderPersonRow(p))}</div>
          )}
        </div>
      </div>
    </ResponsiveModal>
  );
}
