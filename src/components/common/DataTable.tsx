import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Inbox,
  Search,
  X,
} from 'lucide-react';
import { TW, type TableWidthKey } from '@/utils/formatters';
import type { PageSizeOption } from './PagedTable';

export interface DataTableColumn<T> {
  key: string;
  label: string;
  width?: string;
  tw?: TableWidthKey;
  sortable?: boolean;
  align?: 'left' | 'center' | 'right';
  className?: string;
  hide?: boolean;
  sortValue?: (row: T) => string | number;
  searchValue?: (row: T) => string;
  render?: (row: T, index: number) => React.ReactNode;
}

export interface DataTableProps<T> {
  columns: ReadonlyArray<DataTableColumn<T>>;
  rows: ReadonlyArray<T>;
  rowKey: (row: T, index: number) => string;
  defaultSortKey?: string | null;
  defaultSortDir?: 'asc' | 'desc';
  defaultPageSize?: PageSizeOption;
  pageSizes?: ReadonlyArray<PageSizeOption>;
  searchable?: boolean;
  searchPlaceholder?: string;
  searchFilter?: (row: T, query: string) => boolean;
  onRowClick?: (row: T, index: number) => void;
  emptyMessage?: string;
  minWidth?: string;
  toolbarRight?: React.ReactNode;
  className?: string;
}

const DEFAULT_DATA_SIZES: ReadonlyArray<PageSizeOption> = [5, 10, 15, 20, 25, 'all'];

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  defaultSortKey = null,
  defaultSortDir = 'asc',
  defaultPageSize = 10,
  pageSizes = DEFAULT_DATA_SIZES,
  searchable = true,
  searchPlaceholder = 'ค้นหาข้อมูลในตาราง...',
  searchFilter,
  onRowClick,
  emptyMessage = 'ไม่พบข้อมูล',
  minWidth = '640px',
  toolbarRight,
  className = '',
}: DataTableProps<T>) {
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<string | null>(defaultSortKey);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(defaultSortDir);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(defaultPageSize);

  const visibleColumns = useMemo(() => columns.filter((c) => !c.hide), [columns]);

  const processedRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = rows.slice();

    if (q) {
      list = list.filter((row) => {
        if (searchFilter) return searchFilter(row, q);
        return visibleColumns.some((col) => {
          const val = col.searchValue
            ? col.searchValue(row)
            : String((row as Record<string, unknown>)[col.key] ?? '');
          return val.toLowerCase().includes(q);
        });
      });
    }

    if (sortKey) {
      const col = columns.find((c) => c.key === sortKey);
      const dir = sortDir === 'asc' ? 1 : -1;
      list.sort((a, b) => {
        const va = col?.sortValue ? col.sortValue(a) : (a as Record<string, unknown>)[sortKey];
        const vb = col?.sortValue ? col.sortValue(b) : (b as Record<string, unknown>)[sortKey];
        const isBlankA = va === null || va === undefined || (typeof va === 'string' && va.trim() === '');
        const isBlankB = vb === null || vb === undefined || (typeof vb === 'string' && vb.trim() === '');
        const na = typeof va === 'number' ? va : Number(va);
        const nb = typeof vb === 'number' ? vb : Number(vb);
        if (!isBlankA && !isBlankB && Number.isFinite(na) && Number.isFinite(nb)) {
          return (na - nb) * dir;
        }
        return String(va ?? '').localeCompare(String(vb ?? ''), 'th') * dir;
      });
    }

    return list;
  }, [rows, query, sortKey, sortDir, columns, visibleColumns, searchFilter]);

  const effectiveSize =
    pageSize === 'all' ? Math.max(1, processedRows.length) : Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(processedRows.length / effectiveSize));
  const safePage = Math.min(Math.max(1, page), totalPages);

  const pageRows = useMemo(() => {
    const start = (safePage - 1) * effectiveSize;
    return processedRows.slice(start, start + effectiveSize);
  }, [processedRows, safePage, effectiveSize]);

  const startNum = processedRows.length === 0 ? 0 : (safePage - 1) * effectiveSize + 1;
  const endNum = Math.min(safePage * effectiveSize, processedRows.length);

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
    setPage(1);
  };

  return (
    <div className={`bma-card overflow-hidden ${className}`}>
      {(searchable || toolbarRight) && (
        <div
          className="px-4 py-3 flex flex-wrap items-center gap-2.5 justify-between"
          style={{ borderBottom: '1px solid var(--border)', backgroundColor: 'var(--surface2)' }}
        >
          {searchable ? (
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder={searchPlaceholder}
                className="bma-input !pl-9 !pr-8 !py-1.5 !text-xs"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setPage(1);
                  }}
                  aria-label="ล้างคำค้นหา"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--text)]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ) : (
            <div />
          )}
          {toolbarRight && <div className="flex flex-wrap items-center gap-2">{toolbarRight}</div>}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="tbl" style={{ minWidth }}>
          <thead>
            <tr>
              {visibleColumns.map((col) => {
                const w = col.width ?? (col.tw ? TW[col.tw] : undefined);
                const isSortable = col.sortable !== false;
                const isActive = sortKey === col.key;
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
                    onClick={isSortable ? () => handleSort(col.key) : undefined}
                    className={`${isSortable ? 'cursor-pointer hover:brightness-95' : ''} ${alignClass} ${col.className ?? ''}`}
                  >
                    <span className="inline-flex items-center gap-1">
                      <span>{col.label}</span>
                      {isSortable && (
                        <span className="opacity-60">
                          {isActive ? (
                            sortDir === 'asc' ? (
                              <ArrowUp className="w-3.5 h-3.5" />
                            ) : (
                              <ArrowDown className="w-3.5 h-3.5" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 opacity-50" />
                          )}
                        </span>
                      )}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {pageRows.length === 0 ? (
              <tr>
                <td
                  colSpan={Math.max(1, visibleColumns.length)}
                  className="text-center py-10 text-[var(--muted)]"
                >
                  <div className="flex flex-col items-center justify-center gap-2">
                    <Inbox className="w-8 h-8 opacity-45" />
                    <span className="text-sm">{emptyMessage}</span>
                  </div>
                </td>
              </tr>
            ) : (
              pageRows.map((row, idx) => {
                const absIndex = (safePage - 1) * effectiveSize + idx;
                return (
                  <tr
                    key={rowKey(row, absIndex)}
                    onClick={onRowClick ? () => onRowClick(row, absIndex) : undefined}
                    className={onRowClick ? 'cursor-pointer transition-colors' : undefined}
                  >
                    {visibleColumns.map((col) => {
                      const alignClass =
                        col.align === 'center'
                          ? 'text-center'
                          : col.align === 'right'
                            ? 'text-right'
                            : '';
                      const rawValue = (row as Record<string, unknown>)[col.key];
                      return (
                        <td key={col.key} className={`${alignClass} ${col.className ?? ''}`}>
                          {col.render ? col.render(row, absIndex) : String(rawValue ?? '')}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div
        className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-[var(--muted)]"
        style={{ borderTop: '1px solid var(--border)' }}
      >
        <div className="flex items-center gap-2">
          <select
            aria-label="จำนวนแถวต่อหน้า"
            value={String(pageSize)}
            onChange={(e) => {
              const val = e.target.value;
              setPageSize(val === 'all' ? 'all' : Number(val));
              setPage(1);
            }}
            className="bma-input !w-auto !py-1 !px-2 !text-xs"
          >
            {pageSizes.map((size) => (
              <option key={String(size)} value={String(size)}>
                {size === 'all' ? 'ทั้งหมด' : `${size} แถว`}
              </option>
            ))}
          </select>
          <span>
            แสดง {startNum}–{endNum} จาก {processedRows.length.toLocaleString('th-TH')} รายการ
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setPage(1)}
            disabled={safePage <= 1}
            aria-label="หน้าแรก"
            className="bma-btn-outline !py-1 !px-2 !text-xs disabled:opacity-40"
          >
            <ChevronsLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={safePage <= 1}
            aria-label="ก่อนหน้า"
            className="bma-btn-outline !py-1 !px-2 !text-xs disabled:opacity-40"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="px-2.5 font-bold" style={{ color: 'var(--brand-1)' }}>
            {safePage} / {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={safePage >= totalPages}
            aria-label="ถัดไป"
            className="bma-btn-outline !py-1 !px-2 !text-xs disabled:opacity-40"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setPage(totalPages)}
            disabled={safePage >= totalPages}
            aria-label="หน้าสุดท้าย"
            className="bma-btn-outline !py-1 !px-2 !text-xs disabled:opacity-40"
          >
            <ChevronsRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
