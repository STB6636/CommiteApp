import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Inbox } from 'lucide-react';
import { TW, type TableWidthKey } from '@/utils/formatters';

export type PageSizeOption = number | 'all';

export interface PagedTableColumn<T> {
  key: string;
  label: string;
  width?: string;
  tw?: TableWidthKey;
  align?: 'left' | 'center' | 'right';
  className?: string;
  render?: (row: T, index: number) => React.ReactNode;
}

export interface PagedTableProps<T> {
  columns: ReadonlyArray<PagedTableColumn<T>>;
  rows: ReadonlyArray<T>;
  rowKey: (row: T, index: number) => string;
  defaultPageSize?: PageSizeOption;
  pageSizes?: ReadonlyArray<PageSizeOption>;
  onRowClick?: (row: T, index: number) => void;
  emptyMessage?: string;
  minWidth?: string;
  className?: string;
}

const DEFAULT_PAGED_SIZES: ReadonlyArray<PageSizeOption> = [5, 10, 20, 'all'];

export function PagedTable<T>({
  columns,
  rows,
  rowKey,
  defaultPageSize = 5,
  pageSizes = DEFAULT_PAGED_SIZES,
  onRowClick,
  emptyMessage = 'ไม่พบข้อมูล',
  minWidth,
  className = '',
}: PagedTableProps<T>) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(defaultPageSize);

  const effectiveSize = pageSize === 'all' ? Math.max(1, rows.length) : Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(rows.length / effectiveSize));
  const safePage = Math.min(Math.max(1, page), totalPages);

  const pageRows = useMemo(() => {
    const start = (safePage - 1) * effectiveSize;
    return rows.slice(start, start + effectiveSize);
  }, [rows, safePage, effectiveSize]);

  const startNum = rows.length === 0 ? 0 : (safePage - 1) * effectiveSize + 1;
  const endNum = Math.min(safePage * effectiveSize, rows.length);

  return (
    <div className={className}>
      <div className="overflow-x-auto">
        <table className="tbl" style={minWidth ? { minWidth } : undefined}>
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
            {pageRows.length === 0 ? (
              <tr>
                <td
                  colSpan={Math.max(1, columns.length)}
                  className="text-center py-8 text-xs text-[var(--muted)]"
                >
                  <div className="flex flex-col items-center justify-center gap-1.5">
                    <Inbox className="w-6 h-6 opacity-50" />
                    <span>{emptyMessage}</span>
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
                    {columns.map((col) => {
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
        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[11px] text-[var(--muted)]"
        style={{ borderTop: '1px solid var(--border)' }}
      >
        <div className="flex items-center gap-2">
          {pageSizes.length > 0 && (
            <select
              aria-label="จำนวนแถวต่อหน้า"
              value={String(pageSize)}
              onChange={(e) => {
                const val = e.target.value;
                setPageSize(val === 'all' ? 'all' : Number(val));
                setPage(1);
              }}
              className="bma-input !w-auto !py-1 !px-2 !text-[11px]"
            >
              {pageSizes.map((size) => (
                <option key={String(size)} value={String(size)}>
                  {size === 'all' ? 'ทั้งหมด' : `${size} แถว`}
                </option>
              ))}
            </select>
          )}
          <span>
            แสดง {startNum}–{endNum} จาก {rows.length.toLocaleString('th-TH')} รายการ
          </span>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPage(1)}
              disabled={safePage <= 1}
              aria-label="หน้าแรก"
              className="bma-btn-outline !py-1 !px-2 !text-[11px] disabled:opacity-40"
            >
              <ChevronsLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={safePage <= 1}
              aria-label="หน้าก่อนหน้า"
              className="bma-btn-outline !py-1 !px-2 !text-[11px] disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 font-bold" style={{ color: 'var(--brand-1)' }}>
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage >= totalPages}
              aria-label="หน้าถัดไป"
              className="bma-btn-outline !py-1 !px-2 !text-[11px] disabled:opacity-40"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setPage(totalPages)}
              disabled={safePage >= totalPages}
              aria-label="หน้าสุดท้าย"
              className="bma-btn-outline !py-1 !px-2 !text-[11px] disabled:opacity-40"
            >
              <ChevronsRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
