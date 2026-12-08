import React, { useMemo, useState } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Inbox,
  Layers,
  Search,
  X,
} from 'lucide-react';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { GRAD_D, GRAD_L, TW, nv, type TableWidthKey } from '@/utils/formatters';

export type GroupTreeDepth = 2 | 3;

export interface GroupTreeColumn<T> {
  key: string;
  label: string;
  width?: string;
  tw?: TableWidthKey;
  align?: 'left' | 'center' | 'right';
  className?: string;
  render?: (item: T, index: number) => React.ReactNode;
}

export interface GroupTreeProps<T> {
  items: ReadonlyArray<T>;
  columns: ReadonlyArray<GroupTreeColumn<T>>;
  itemKey: (item: T, index: number) => string;
  getOffice: (item: T) => string | null | undefined;
  getDepartment: (item: T) => string | null | undefined;
  getDivision?: (item: T) => string | null | undefined;
  getScore?: (item: T) => number;
  getSearchText?: (item: T) => string;
  sortItems?: (a: T, b: T) => number;
  depth?: GroupTreeDepth;
  defaultDepth?: GroupTreeDepth;
  onDepthChange?: (depth: GroupTreeDepth) => void;
  showDepthSelector?: boolean;
  onItemClick?: (item: T) => void;
  minWidth?: string;
  emptyMessage?: string;
  searchPlaceholder?: string;
  officeOrder?: Record<string, number>;
  departmentOrder?: Record<string, number>;
  divisionOrder?: Record<string, number>;
  toolbarRight?: React.ReactNode;
}

interface DivisionBucket<T> {
  name: string;
  list: T[];
  score: number;
}

interface DepartmentBucket<T> {
  name: string;
  direct: T[];
  divisions: DivisionBucket<T>[];
  count: number;
  score: number;
}

interface OfficeBucket<T> {
  name: string;
  departments: DepartmentBucket<T>[];
  count: number;
  score: number;
}

function makeOrderComparator(orderMap?: Record<string, number>) {
  return (a: string, b: string) => {
    const sa = orderMap?.[a] ?? 9999;
    const sb = orderMap?.[b] ?? 9999;
    if (sa !== sb) return sa - sb;
    return a.localeCompare(b, 'th');
  };
}

export function GroupTree<T>({
  items,
  columns,
  itemKey,
  getOffice,
  getDepartment,
  getDivision,
  getScore,
  getSearchText,
  sortItems,
  depth: controlledDepth,
  defaultDepth = 2,
  onDepthChange,
  showDepthSelector = true,
  onItemClick,
  minWidth = '680px',
  emptyMessage = 'ไม่พบข้อมูล',
  searchPlaceholder = 'ค้นหาชื่อ ตำแหน่ง หรือสังกัด...',
  officeOrder,
  departmentOrder,
  divisionOrder,
  toolbarRight,
}: GroupTreeProps<T>) {
  const theme = useOptionalTheme();
  const palette = theme?.isDark ? GRAD_D : GRAD_L;

  const [internalDepth, setInternalDepth] = useState<GroupTreeDepth>(defaultDepth);
  const activeDepth = controlledDepth ?? internalDepth;

  const [query, setQuery] = useState('');
  const [collapsedMap, setCollapsedMap] = useState<Record<string, boolean>>({});

  const handleDepthChange = (next: GroupTreeDepth) => {
    if (controlledDepth === undefined) {
      setInternalDepth(next);
    }
    onDepthChange?.(next);
  };

  const tree = useMemo<OfficeBucket<T>[]>(() => {
    const q = query.trim().toLowerCase();

    const filtered = q
      ? items.filter((item) => {
          const office = String(getOffice(item) || '').toLowerCase();
          const dept = String(getDepartment(item) || '').toLowerCase();
          const div = String(getDivision?.(item) || '').toLowerCase();
          const extra = String(getSearchText?.(item) || '').toLowerCase();
          return (
            office.includes(q) ||
            dept.includes(q) ||
            div.includes(q) ||
            extra.includes(q)
          );
        })
      : items;

    const officeMap = new Map<
      string,
      {
        name: string;
        count: number;
        score: number;
        depts: Map<
          string,
          {
            name: string;
            direct: T[];
            divs: Map<string, { name: string; list: T[]; score: number }>;
            count: number;
            score: number;
          }
        >;
      }
    >();

    for (const item of filtered) {
      const officeName = nv(getOffice(item)) || '— ไม่ระบุสำนักงาน/กอง —';
      const deptName = nv(getDepartment(item)) || '— ไม่ระบุส่วน/ฝ่าย —';
      const divName = nv(getDivision?.(item));
      const sc = Number(getScore?.(item) ?? 0);

      let officeNode = officeMap.get(officeName);
      if (!officeNode) {
        officeNode = { name: officeName, count: 0, score: 0, depts: new Map() };
        officeMap.set(officeName, officeNode);
      }

      let deptNode = officeNode.depts.get(deptName);
      if (!deptNode) {
        deptNode = { name: deptName, direct: [], divs: new Map(), count: 0, score: 0 };
        officeNode.depts.set(deptName, deptNode);
      }

      if (activeDepth >= 3 && divName) {
        let divNode = deptNode.divs.get(divName);
        if (!divNode) {
          divNode = { name: divName, list: [], score: 0 };
          deptNode.divs.set(divName, divNode);
        }
        divNode.list.push(item);
        divNode.score += sc;
      } else {
        deptNode.direct.push(item);
      }

      deptNode.count += 1;
      deptNode.score += sc;
      officeNode.count += 1;
      officeNode.score += sc;
    }

    const sortOffice = makeOrderComparator(officeOrder);
    const sortDept = makeOrderComparator(departmentOrder);
    const sortDiv = makeOrderComparator(divisionOrder);

    return Array.from(officeMap.values())
      .sort((a, b) => sortOffice(a.name, b.name))
      .map((officeNode) => ({
        name: officeNode.name,
        count: officeNode.count,
        score: officeNode.score,
        departments: Array.from(officeNode.depts.values())
          .sort((a, b) => sortDept(a.name, b.name))
          .map((deptNode) => {
            const direct = sortItems ? [...deptNode.direct].sort(sortItems) : deptNode.direct;
            const divisions = Array.from(deptNode.divs.values())
              .sort((a, b) => sortDiv(a.name, b.name))
              .map((divNode) => ({
                ...divNode,
                list: sortItems ? [...divNode.list].sort(sortItems) : divNode.list,
              }));
            return {
              name: deptNode.name,
              direct,
              divisions,
              count: deptNode.count,
              score: deptNode.score,
            };
          }),
      }));
  }, [
    items,
    query,
    activeDepth,
    getOffice,
    getDepartment,
    getDivision,
    getScore,
    getSearchText,
    sortItems,
    officeOrder,
    departmentOrder,
    divisionOrder,
  ]);

  const toggleGroup = (name: string) => {
    setCollapsedMap((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  const expandAll = () => {
    setCollapsedMap({});
  };

  const collapseAll = () => {
    const next: Record<string, boolean> = {};
    for (const office of tree) {
      next[office.name] = true;
    }
    setCollapsedMap(next);
  };

  return (
    <div className="space-y-4">
      <div className="bma-card p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[210px] max-w-sm">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            className="bma-input !pl-9 !pr-8 !py-1.5 !text-xs"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="ล้างคำค้นหา"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--text)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {showDepthSelector && (
          <select
            aria-label="ระดับการจัดกลุ่ม"
            value={String(activeDepth)}
            onChange={(e) => handleDepthChange(Number(e.target.value) === 3 ? 3 : 2)}
            className="bma-input !w-auto !py-1.5 !text-xs"
          >
            <option value="2">สำนักงาน › ส่วน/ฝ่าย</option>
            <option value="3">สำนักงาน › ส่วน/ฝ่าย › กลุ่มงาน</option>
          </select>
        )}

        <div className="flex items-center gap-1.5 ml-auto">
          <button
            type="button"
            onClick={expandAll}
            className="bma-btn-outline !py-1.5 !px-2.5 !text-xs"
          >
            <ChevronsUpDown className="w-3.5 h-3.5" />
            <span>ขยายทั้งหมด</span>
          </button>
          <button
            type="button"
            onClick={collapseAll}
            className="bma-btn-outline !py-1.5 !px-2.5 !text-xs"
          >
            <ChevronsDownUp className="w-3.5 h-3.5" />
            <span>ย่อทั้งหมด</span>
          </button>
          {toolbarRight}
        </div>
      </div>

      {tree.length === 0 ? (
        <div className="bma-card p-10 text-center text-[var(--muted)]">
          <Inbox className="w-8 h-8 mx-auto mb-2 opacity-45" />
          <p className="text-sm">{emptyMessage}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {tree.map((office, gi) => {
            const [g0, g1] = palette[gi % palette.length];
            const isCollapsed = Boolean(collapsedMap[office.name]);
            return (
              <div key={office.name} className="bma-card overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleGroup(office.name)}
                  aria-expanded={!isCollapsed}
                  style={{ background: `linear-gradient(120deg, ${g0}, ${g1})` }}
                  className="w-full px-4 py-3 flex flex-wrap items-center gap-2 text-white text-left cursor-pointer"
                >
                  <Building2 className="w-4 h-4 shrink-0" />
                  <span className="font-bold text-sm break-words">{office.name}</span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/25 text-white">
                    {office.count.toLocaleString('th-TH')} คน
                  </span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/25 text-white">
                    {office.departments.length} ส่วน/ฝ่าย
                  </span>
                  {getScore && (
                    <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/25 text-white">
                      รวม {office.score.toLocaleString('th-TH')} คะแนน
                    </span>
                  )}
                  <ChevronDown
                    className={`w-4 h-4 ml-auto shrink-0 transition-transform duration-200 ${
                      isCollapsed ? '' : 'rotate-180'
                    }`}
                  />
                </button>

                {!isCollapsed && (
                  <div className="p-4 space-y-3">
                    {office.departments.map((dept, si) => (
                      <div
                        key={dept.name}
                        className="rounded-2xl overflow-hidden"
                        style={{ border: '1px solid var(--border)' }}
                      >
                        <div
                          className="px-3.5 py-2.5 flex flex-wrap items-center gap-2"
                          style={{
                            backgroundColor: 'var(--surface2)',
                            borderBottom: '1px solid var(--border)',
                          }}
                        >
                          <span
                            className="w-6 h-6 rounded-lg flex items-center justify-center text-[11px] font-bold text-white shrink-0"
                            style={{ backgroundColor: g0 }}
                          >
                            {si + 1}
                          </span>
                          <Layers
                            className="w-4 h-4 shrink-0"
                            style={{ color: 'var(--brand-1)' }}
                          />
                          <span className="text-[13px] font-bold break-words text-[var(--text)]">
                            {dept.name}
                          </span>
                          <span
                            className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold"
                            style={{
                              backgroundColor: 'var(--chip)',
                              color: 'var(--chip-tx)',
                            }}
                          >
                            {dept.count} คน
                          </span>
                          {getScore && (
                            <span
                              className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold text-white ml-auto"
                              style={{ backgroundColor: 'var(--brand-2)' }}
                            >
                              {dept.score.toLocaleString('th-TH')} คะแนน
                            </span>
                          )}
                        </div>

                        <div className="overflow-x-auto">
                          <table className="tbl" style={{ minWidth }}>
                            <thead>
                              <tr>
                                {columns.map((col) => {
                                  const w = col.width ?? (col.tw ? TW[col.tw] : undefined);
                                  const alignClass =
                                    col.align === 'center'
                                      ? '!text-center'
                                      : col.align === 'right'
                                        ? '!text-right'
                                        : '';
                                  return (
                                    <th
                                      key={col.key}
                                      style={w ? { width: w } : undefined}
                                      className={`${alignClass} ${col.className ?? ''}`}
                                    >
                                      {col.label}
                                    </th>
                                  );
                                })}
                              </tr>
                            </thead>
                            <tbody>
                              {dept.direct.map((item, idx) => (
                                <tr
                                  key={itemKey(item, idx)}
                                  onClick={onItemClick ? () => onItemClick(item) : undefined}
                                  className={onItemClick ? 'cursor-pointer' : undefined}
                                >
                                  {columns.map((col) => {
                                    const alignClass =
                                      col.align === 'center'
                                        ? 'text-center'
                                        : col.align === 'right'
                                          ? 'text-right'
                                          : '';
                                    return (
                                      <td
                                        key={col.key}
                                        className={`${alignClass} ${col.className ?? ''}`}
                                      >
                                        {col.render
                                          ? col.render(item, idx)
                                          : String((item as Record<string, unknown>)[col.key] ?? '')}
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}

                              {dept.divisions.map((div) => (
                                <React.Fragment key={div.name}>
                                  <tr className="grp">
                                    <td colSpan={Math.max(1, columns.length)}>
                                      ▸ {div.name} · {div.list.length} คน
                                      {getScore ? ` · ${div.score.toLocaleString('th-TH')} คะแนน` : ''}
                                    </td>
                                  </tr>
                                  {div.list.map((item, idx) => (
                                    <tr
                                      key={itemKey(item, idx)}
                                      onClick={onItemClick ? () => onItemClick(item) : undefined}
                                      className={onItemClick ? 'cursor-pointer' : undefined}
                                    >
                                      {columns.map((col) => {
                                        const alignClass =
                                          col.align === 'center'
                                            ? 'text-center'
                                            : col.align === 'right'
                                              ? 'text-right'
                                              : '';
                                        return (
                                          <td
                                            key={col.key}
                                            className={`${alignClass} ${col.className ?? ''}`}
                                          >
                                            {col.render
                                              ? col.render(item, idx)
                                              : String(
                                                  (item as Record<string, unknown>)[col.key] ?? ''
                                                )}
                                          </td>
                                        );
                                      })}
                                    </tr>
                                  ))}
                                </React.Fragment>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
