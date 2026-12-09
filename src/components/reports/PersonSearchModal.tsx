import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, CheckCircle2, Circle, Search, Users } from 'lucide-react';
import { BmaFlipLoader } from '@/components/common/BmaFlipLoader';
import { ResponsiveModal } from '@/components/common/ResponsiveModal';
import type { ScoredPersonnelRow } from '@/services/personnelScoreService';
import { toast } from '@/stores/useToastStore';
import type { PortalOrgUnitRow } from '@/types/sso.types';
import { isOutStatus } from '@/utils/committeeRules';
import { formatFullName, formatPositionDisplay, nv } from '@/utils/formatters';

export type PersonSearchStatusMode = 'active' | 'served' | 'all';

export interface PersonSearchModalProps {
  open: boolean;
  onClose: () => void;
  selectedPersonId?: string | null;
  onSelect: (personId: string, person: ScoredPersonnelRow) => void;
  personnel: ReadonlyArray<ScoredPersonnelRow>;
  orgUnits: ReadonlyArray<PortalOrgUnitRow>;
  isLoading?: boolean;
}

export function PersonSearchModal({
  open,
  onClose,
  selectedPersonId,
  onSelect,
  personnel,
  orgUnits,
  isLoading = false,
}: PersonSearchModalProps) {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [officeName, setOfficeName] = useState('');
  const [departmentName, setDepartmentName] = useState('');
  const [divisionName, setDivisionName] = useState('');
  const [statusMode, setStatusMode] = useState<PersonSearchStatusMode>('active');
  const [pickedId, setPickedId] = useState<string>(selectedPersonId ?? '');

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Sync pickedId and focus input whenever modal opens
  useEffect(() => {
    if (!open) return;
    setPickedId(selectedPersonId ?? '');
    const focusTimer = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 120);
    return () => clearTimeout(focusTimer);
  }, [open, selectedPersonId]);

  // 320ms debounced search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim().toLowerCase());
    }, 320);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Build org unit lookup for cascading dropdowns (ordered by sort_order, fallback from personnel)
  const { officeOptions, departmentOptions, divisionOptions } = useMemo(() => {
    const officeSort = new Map<string, number>();
    const deptSort = new Map<string, number>();
    const divSort = new Map<string, number>();

    for (const u of orgUnits) {
      if (!u.name_th) continue;
      const ord = Number(u.sort_order ?? 9999);
      if (u.level_no === 2 && !officeSort.has(u.name_th)) officeSort.set(u.name_th, ord);
      if (u.level_no === 3 && !deptSort.has(u.name_th)) deptSort.set(u.name_th, ord);
      if (u.level_no === 4 && !divSort.has(u.name_th)) divSort.set(u.name_th, ord);
    }

    const sortNames = (names: Set<string>, orderMap: Map<string, number>) =>
      Array.from(names).sort((a, b) => {
        const oa = orderMap.get(a) ?? 9999;
        const ob = orderMap.get(b) ?? 9999;
        if (oa !== ob) return oa - ob;
        return a.localeCompare(b, 'th');
      });

    const offices = new Set<string>();
    const depts = new Set<string>();
    const divs = new Set<string>();

    for (const p of personnel) {
      const o = nv(p.office_name);
      const d = nv(p.department_name);
      const v = nv(p.division_name);
      if (o) offices.add(o);
      if (d && (!officeName || o === officeName)) depts.add(d);
      if (v && (!officeName || o === officeName) && (!departmentName || d === departmentName)) {
        divs.add(v);
      }
    }

    return {
      officeOptions: sortNames(offices, officeSort),
      departmentOptions: sortNames(depts, deptSort),
      divisionOptions: sortNames(divs, divSort),
    };
  }, [orgUnits, personnel, officeName, departmentName]);

  const filteredList = useMemo(() => {
    const words = debouncedQuery ? debouncedQuery.split(/\s+/).filter(Boolean) : [];

    return personnel
      .filter((p) => {
        if (officeName && nv(p.office_name) !== officeName) return false;
        if (departmentName && nv(p.department_name) !== departmentName) return false;
        if (divisionName && nv(p.division_name) !== divisionName) return false;

        if (statusMode === 'active' && (p.isOut || isOutStatus(p.status_name))) return false;
        if (statusMode === 'served') {
          if (p.isOut || isOutStatus(p.status_name)) return false;
          if (Number(p.jobs || 0) <= 0) return false;
        }

        if (words.length > 0) {
          const hay = [
            formatFullName(p),
            p.prefix_name,
            p.first_name,
            p.last_name,
            p.position_name,
            p.position_level_name,
            p.position_type_name,
            p.employment_type_name,
            p.office_name,
            p.department_name,
            p.division_name,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();

          for (const w of words) {
            if (!hay.includes(w)) return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        const fa = nv(a.first_name) || formatFullName(a);
        const fb = nv(b.first_name) || formatFullName(b);
        const cmp = fa.localeCompare(fb, 'th');
        if (cmp !== 0) return cmp;
        return nv(a.last_name).localeCompare(nv(b.last_name), 'th');
      });
  }, [personnel, officeName, departmentName, divisionName, statusMode, debouncedQuery]);

  const pickedPerson = useMemo(
    () =>
      filteredList.find((p) => p.id === pickedId) ??
      personnel.find((p) => p.id === pickedId) ??
      null,
    [filteredList, personnel, pickedId]
  );

  const handleConfirm = () => {
    if (!pickedPerson) {
      toast.warning('กรุณาเลือกบุคลากร 1 ราย');
      return;
    }
    onSelect(pickedPerson.id, pickedPerson);
    onClose();
  };

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title="ค้นหาและเลือกบุคลากร"
      subtitle="เลือกบุคลากร 1 รายเพื่อดูรายงานรายบุคคล"
      icon="fa-magnifying-glass"
      size="lg"
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={onClose} className="bma-btn-outline">
            ยกเลิก
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!pickedPerson}
            className="bma-btn-primary"
          >
            <Check className="w-4 h-4" />
            <span>ตกลง</span>
          </button>
        </div>
      }
    >
      <div className="space-y-3.5">
        {/* Search & Cascading Org Filters */}
        <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-3">
          <div className="sm:col-span-2 md:col-span-4">
            <label htmlFor="personSearchQuery" className="bma-label">
              ค้นหาชื่อ / ตำแหน่ง / สังกัด
            </label>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none" />
              <input
                ref={searchInputRef}
                id="personSearchQuery"
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="พิมพ์บางส่วนได้ เช่น สมชาย พัสดุ"
                className="bma-input !pl-9"
              />
            </div>
          </div>

          <div>
            <label htmlFor="personSearchOffice" className="bma-label">
              สำนักงาน / กอง
            </label>
            <select
              id="personSearchOffice"
              value={officeName}
              onChange={(e) => {
                setOfficeName(e.target.value);
                setDepartmentName('');
                setDivisionName('');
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
            <label htmlFor="personSearchDept" className="bma-label">
              ส่วน / ฝ่าย
            </label>
            <select
              id="personSearchDept"
              value={departmentName}
              onChange={(e) => {
                setDepartmentName(e.target.value);
                setDivisionName('');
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
            <label htmlFor="personSearchDiv" className="bma-label">
              กลุ่มงาน
            </label>
            <select
              id="personSearchDiv"
              value={divisionName}
              onChange={(e) => setDivisionName(e.target.value)}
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
            <label htmlFor="personSearchStatus" className="bma-label">
              เงื่อนไข
            </label>
            <select
              id="personSearchStatus"
              value={statusMode}
              onChange={(e) => {
                const v = e.target.value;
                setStatusMode(v === 'served' || v === 'all' ? v : 'active');
              }}
              className="bma-input !text-xs"
            >
              <option value="active">เฉพาะผู้ปฏิบัติงาน</option>
              <option value="served">เฉพาะผู้ที่เคยแต่งตั้ง</option>
              <option value="all">ทั้งหมด</option>
            </select>
          </div>
        </div>

        {/* Status Strip */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className="inline-flex items-center px-2.5 py-0.5 rounded-full font-bold text-[11px]"
            style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
          >
            {filteredList.length.toLocaleString('th-TH')} คน จาก{' '}
            {personnel.length.toLocaleString('th-TH')}
          </span>
          <span
            className="inline-flex items-center px-2.5 py-0.5 rounded-full font-bold text-[11px]"
            style={{ backgroundColor: '#FEF3C7', color: '#78350F' }}
          >
            {pickedPerson ? `เลือก : ${formatFullName(pickedPerson)}` : 'ยังไม่ได้เลือก'}
          </span>
          <span className="text-[11px] text-[var(--muted)] ml-auto">
            คลิกที่แถวเพื่อเลือก แล้วกด &ldquo;ตกลง&rdquo;
          </span>
        </div>

        {/* Results List */}
        <div
          className="rounded-xl max-h-[44vh] overflow-y-auto"
          style={{ border: '1px solid var(--border)', backgroundColor: 'var(--surface)' }}
          role="radiogroup"
          aria-label="รายชื่อบุคลากร"
        >
          {isLoading ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2">
              <BmaFlipLoader size={48} />
              <p className="text-xs text-[var(--muted)]">กำลังโหลดรายชื่อบุคลากร...</p>
            </div>
          ) : filteredList.length === 0 ? (
            <div className="py-10 text-center text-sm text-[var(--muted)] flex flex-col items-center gap-1.5">
              <Users className="w-7 h-7 opacity-40" />
              <p className="font-semibold">ไม่พบบุคลากรตามเงื่อนไข</p>
              <p className="text-xs">ลองปรับตัวกรองหรือคำค้นหา</p>
            </div>
          ) : (
            filteredList.map((p) => {
              const selected = pickedId === p.id;
              const fullName = formatFullName(p);
              const posText = formatPositionDisplay(p.position_name, p.position_level_name);
              const unitText =
                nv(p.division_name) || nv(p.department_name) || nv(p.office_name) || '-';

              return (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setPickedId(p.id)}
                  onDoubleClick={() => {
                    onSelect(p.id, p);
                    onClose();
                  }}
                  className="w-full text-left flex items-center gap-3 px-3.5 py-2.5 transition-colors hover:bg-[var(--rowhover)]"
                  style={{
                    borderBottom: '1px solid var(--border)',
                    backgroundColor: selected ? 'var(--chip)' : undefined,
                    boxShadow: selected ? 'inset 3px 0 0 var(--brand-1)' : undefined,
                  }}
                >
                  {selected ? (
                    <CheckCircle2
                      className="w-4 h-4 shrink-0"
                      style={{ color: 'var(--brand-1)' }}
                    />
                  ) : (
                    <Circle className="w-4 h-4 shrink-0 text-[var(--muted)]" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-semibold text-[var(--text)] break-words">
                        {fullName}
                      </span>
                      {(p.isOut || isOutStatus(p.status_name)) && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                          {nv(p.status_name) || 'พ้นสภาพ'}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[var(--muted)] break-words">
                      {posText} · {unitText}
                    </p>
                  </div>
                  <span
                    className="inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold shrink-0"
                    style={{ backgroundColor: 'var(--surface2)', color: 'var(--muted)' }}
                  >
                    {(p.jobs || 0).toLocaleString('th-TH')} ครั้ง
                  </span>
                  <span
                    className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold text-white shrink-0"
                    style={{ backgroundColor: 'var(--brand-2)' }}
                  >
                    {(p.score || 0).toLocaleString('th-TH')}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </ResponsiveModal>
  );
}
