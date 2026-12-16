import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  type ParsedThaiDate,
  THAI_MONTHS_LONG,
  THAI_WEEKDAYS_SHORT,
  formatThaiDate,
  getCurrentYearBeBangkok,
  getTodayIsoBangkok,
  parseThaiDateInput,
} from '@/utils/thaiDate';

export interface ThaiDatePickerProps {
  value: string;
  onChange: (isoDate: string) => void;
  onInvalidChange?: (invalid: boolean, errorMessage: string) => void;
  placeholder?: string;
  disabled?: boolean;
  minYearBe?: number;
  maxYearBe?: number;
  showThaiPreview?: boolean;
  className?: string;
  id?: string;
  ariaLabel?: string;
  compact?: boolean;
}

export const THAI_DATE_REVEAL_ERROR_EVENT = 'thai-date-reveal-error';

export function findInvalidThaiDateInput(
  root: ParentNode | null | undefined
): HTMLInputElement | null {
  if (!root) return null;
  return root.querySelector<HTMLInputElement>('input[data-thai-date-invalid="true"]');
}

export function focusInvalidThaiDateInput(
  root: ParentNode | null | undefined
): HTMLInputElement | null {
  const invalidInput = findInvalidThaiDateInput(root);
  if (!invalidInput) return null;
  invalidInput.dispatchEvent(new CustomEvent(THAI_DATE_REVEAL_ERROR_EVENT));
  invalidInput.focus();
  invalidInput.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  return invalidInput;
}

type CalendarViewMode = 'year' | 'month' | 'day';

const POPOVER_WIDTH = 296;
const POPOVER_HEIGHT_EST = 336;
const VIEWPORT_PAD = 8;

function normalizeTypedDateText(raw: string): string {
  const thaiToArabic = raw.trim().replace(/[๐-๙]/g, (c) => String(c.charCodeAt(0) - 0x0e50));
  if (/^\d{8}$/.test(thaiToArabic)) {
    const first4 = Number(thaiToArabic.slice(0, 4));
    const last4 = Number(thaiToArabic.slice(4, 8));
    if ((last4 >= 2400 && last4 <= 2999) || (last4 >= 1900 && last4 <= 2399)) {
      return `${thaiToArabic.slice(0, 2)}/${thaiToArabic.slice(2, 4)}/${thaiToArabic.slice(4, 8)}`;
    }
    if ((first4 >= 1900 && first4 <= 2399) || (first4 >= 2400 && first4 <= 2999)) {
      return `${thaiToArabic.slice(0, 4)}-${thaiToArabic.slice(4, 6)}-${thaiToArabic.slice(6, 8)}`;
    }
  }
  return thaiToArabic;
}

function validateTypedThaiDate(
  rawText: string,
  minYearBe: number,
  maxYearBe: number
): { valid: boolean; error: string; parsed: ParsedThaiDate | null } {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { valid: true, error: '', parsed: null };
  }
  const parsed = parseThaiDateInput(trimmed);
  if (!parsed) {
    return {
      valid: false,
      error: 'กรุณาระบุวันที่ พ.ศ. ให้ถูกต้อง เช่น 01/10/2569',
      parsed: null,
    };
  }
  if (parsed.yearBe < minYearBe || parsed.yearBe > maxYearBe) {
    return {
      valid: false,
      error: `ปี พ.ศ. ต้องอยู่ระหว่าง ${minYearBe}–${maxYearBe}`,
      parsed: null,
    };
  }
  return { valid: true, error: '', parsed };
}

function getDaysInMonthCe(yearCe: number, monthIndex0: number): number {
  return new Date(Date.UTC(yearCe, monthIndex0 + 1, 0)).getUTCDate();
}

function getFirstWeekdayCe(yearCe: number, monthIndex0: number): number {
  return new Date(Date.UTC(yearCe, monthIndex0, 1)).getUTCDay();
}

function getYearPageStartBe(targetYearBe: number, minYearBe: number, maxYearBe: number): number {
  const clampedTarget = Math.min(maxYearBe, Math.max(minYearBe, targetYearBe));
  const aligned = Math.floor((clampedTarget - 1) / 5) * 5 + 1;
  const maxPageStart = Math.max(minYearBe, maxYearBe - 4);
  return Math.min(maxPageStart, Math.max(minYearBe, aligned));
}

export function ThaiDatePicker({
  value,
  onChange,
  onInvalidChange,
  placeholder = 'วว/ดด/พ.ศ.',
  disabled = false,
  minYearBe = 2450,
  maxYearBe = 2800,
  showThaiPreview = false,
  className = '',
  id,
  ariaLabel,
  compact = false,
}: ThaiDatePickerProps) {
  const triggerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const onInvalidChangeRef = useRef(onInvalidChange);
  onInvalidChangeRef.current = onInvalidChange;
  const lastInvalidRef = useRef<{ invalid: boolean; error: string }>({ invalid: false, error: '' });

  const [inputText, setInputText] = useState<string>(() => (value ? formatThaiDate(value, 'numeric') : ''));
  const inputTextRef = useRef<string>(inputText);
  inputTextRef.current = inputText;
  const [inputError, setInputError] = useState<string>('');
  const [open, setOpen] = useState<boolean>(false);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: POPOVER_WIDTH,
  });

  const todayIso = useMemo(() => getTodayIsoBangkok(), []);
  const currentYearBe = useMemo(() => getCurrentYearBeBangkok(), []);

  const todayParts = useMemo(() => parseThaiDateInput(todayIso), [todayIso]);
  const selectedParts = useMemo(() => (value ? parseThaiDateInput(value) : null), [value]);

  const initialView = useMemo(() => {
    const parsed = selectedParts ?? todayParts;
    if (parsed) {
      const clampedYearBe = Math.min(maxYearBe, Math.max(minYearBe, parsed.yearBe));
      return { yearBe: clampedYearBe, monthIndex: parsed.month - 1 };
    }
    const clampedYearBe = Math.min(maxYearBe, Math.max(minYearBe, currentYearBe));
    return { yearBe: clampedYearBe, monthIndex: 0 };
  }, [selectedParts, todayParts, currentYearBe, minYearBe, maxYearBe]);

  const [viewMode, setViewMode] = useState<CalendarViewMode>('day');
  const [viewYearBe, setViewYearBe] = useState<number>(initialView.yearBe);
  const [viewMonthIndex, setViewMonthIndex] = useState<number>(initialView.monthIndex);
  const [yearPageStartBe, setYearPageStartBe] = useState<number>(() =>
    getYearPageStartBe(initialView.yearBe, minYearBe, maxYearBe)
  );

  const validation = useMemo(
    () => validateTypedThaiDate(inputText, minYearBe, maxYearBe),
    [inputText, minYearBe, maxYearBe]
  );
  const isInvalid = !disabled && (Boolean(inputError) || !validation.valid);
  const activeError = inputError || validation.error;

  useEffect(() => {
    const currentParsed = validateTypedThaiDate(inputTextRef.current, minYearBe, maxYearBe);
    if (value && currentParsed.valid && currentParsed.parsed?.isoCe === value) {
      setInputError('');
      return;
    }
    setInputText(value ? formatThaiDate(value, 'numeric') : '');
    setInputError('');
  }, [value, minYearBe, maxYearBe]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return undefined;
    const handleReveal = () => {
      if (disabled) return;
      const check = validateTypedThaiDate(inputTextRef.current, minYearBe, maxYearBe);
      if (!check.valid && check.error) {
        setInputError(check.error);
      }
    };
    el.addEventListener(THAI_DATE_REVEAL_ERROR_EVENT, handleReveal);
    return () => el.removeEventListener(THAI_DATE_REVEAL_ERROR_EVENT, handleReveal);
  }, [disabled, minYearBe, maxYearBe]);

  useEffect(() => {
    const nextError = isInvalid ? activeError : '';
    if (
      lastInvalidRef.current.invalid !== isInvalid ||
      lastInvalidRef.current.error !== nextError
    ) {
      lastInvalidRef.current = { invalid: isInvalid, error: nextError };
      onInvalidChangeRef.current?.(isInvalid, nextError);
    }
  }, [isInvalid, activeError]);

  useEffect(() => {
    return () => {
      if (lastInvalidRef.current.invalid) {
        lastInvalidRef.current = { invalid: false, error: '' };
        onInvalidChangeRef.current?.(false, '');
      }
    };
  }, []);

  const updatePopoverPosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    if (rect.width > 0 && rect.height > 0 && (rect.bottom < 0 || rect.top > vh)) {
      setOpen(false);
      return;
    }

    const popWidth = Math.min(POPOVER_WIDTH, Math.max(220, vw - VIEWPORT_PAD * 2));
    const popHeight = Math.min(popoverRef.current?.offsetHeight || POPOVER_HEIGHT_EST, vh - VIEWPORT_PAD * 2);

    const spaceBelow = vh - rect.bottom - VIEWPORT_PAD;
    const spaceAbove = rect.top - VIEWPORT_PAD;
    let top = rect.bottom + 6;
    if (spaceBelow < popHeight && spaceAbove > spaceBelow) {
      top = rect.top - popHeight - 6;
    }
    const maxTop = Math.max(VIEWPORT_PAD, vh - popHeight - VIEWPORT_PAD);
    top = Math.min(maxTop, Math.max(VIEWPORT_PAD, top));

    let left = rect.left;
    if (left + popWidth > vw - VIEWPORT_PAD) {
      left = rect.right - popWidth;
    }
    const maxLeft = Math.max(VIEWPORT_PAD, vw - popWidth - VIEWPORT_PAD);
    left = Math.min(maxLeft, Math.max(VIEWPORT_PAD, left));

    setCoords({ top, left, width: popWidth });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePopoverPosition();
  }, [open, updatePopoverPosition, viewMode, yearPageStartBe, viewYearBe, viewMonthIndex]);

  useEffect(() => {
    if (disabled && open) {
      setOpen(false);
    }
  }, [disabled, open]);

  useEffect(() => {
    if (!open) return undefined;

    const handleScrollOrResize = () => updatePopoverPosition();
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      if (
        target instanceof HTMLElement &&
        target.getAttribute('role') === 'dialog' &&
        target.getAttribute('aria-modal') === 'true'
      ) {
        e.stopPropagation();
      }
      setOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };

    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    document.addEventListener('mousedown', handleMouseDown, true);
    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      document.removeEventListener('mousedown', handleMouseDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, updatePopoverPosition]);

  const syncViewToCurrentValue = () => {
    const parsed = value ? parseThaiDateInput(value) : parseThaiDateInput(todayIso);
    const rawYearBe = parsed ? parsed.yearBe : currentYearBe;
    const clampedYearBe = Math.min(maxYearBe, Math.max(minYearBe, rawYearBe));
    const nextMonthIndex = parsed ? parsed.month - 1 : 0;
    setViewYearBe(clampedYearBe);
    setViewMonthIndex(nextMonthIndex);
    setYearPageStartBe(getYearPageStartBe(clampedYearBe, minYearBe, maxYearBe));
    setViewMode('day');
  };

  const handleInputClick = () => {
    if (disabled || open) return;
    syncViewToCurrentValue();
    setOpen(true);
  };

  const togglePopover = () => {
    if (disabled) return;
    if (open) {
      setOpen(false);
      return;
    }
    syncViewToCurrentValue();
    setOpen(true);
  };

  const commitTypedValue = (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) {
      setInputError('');
      setInputText('');
      if (value) onChange('');
      return;
    }
    const check = validateTypedThaiDate(trimmed, minYearBe, maxYearBe);
    if (!check.valid || !check.parsed) {
      setInputError(check.error);
      return;
    }
    setInputError('');
    setInputText(check.parsed.displayBe);
    onChange(check.parsed.isoCe);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInputText(val);
    const trimmed = val.trim();
    if (!trimmed) {
      setInputError('');
      if (value) onChange('');
      return;
    }
    const maybeFormatted = normalizeTypedDateText(trimmed);
    const check = validateTypedThaiDate(trimmed, minYearBe, maxYearBe);
    if (check.valid && check.parsed) {
      setInputError('');
      const arabicTrimmed = trimmed.replace(/[๐-๙]/g, (c) => String(c.charCodeAt(0) - 0x0e50));
      const shouldAutoFormat =
        check.parsed.convertedThaiDigits ||
        /^\d{8}$/.test(arabicTrimmed) ||
        /^\d{2}\/\d{2}\/\d{4}$/.test(arabicTrimmed) ||
        /^\d{4}-\d{2}-\d{2}$/.test(arabicTrimmed);
      if (shouldAutoFormat) {
        setInputText(check.parsed.displayBe);
      }
      if (check.parsed.isoCe !== value) {
        onChange(check.parsed.isoCe);
      }
      return;
    }
    const looksComplete =
      /^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}$/.test(maybeFormatted) ||
      /^\d{4}[/.-]\d{1,2}[/.-]\d{1,2}$/.test(maybeFormatted);
    if (looksComplete) {
      setInputError(check.error);
    } else if (inputError) {
      setInputError('');
    }
  };

  const handleSelectDay = (dayNum: number) => {
    const yearCe = viewYearBe - 543;
    const mm = String(viewMonthIndex + 1).padStart(2, '0');
    const dd = String(dayNum).padStart(2, '0');
    const iso = `${String(yearCe).padStart(4, '0')}-${mm}-${dd}`;
    setInputError('');
    setInputText(`${dd}/${mm}/${viewYearBe}`);
    onChange(iso);
    setOpen(false);
  };

  const maxYearPageStartBe = Math.max(minYearBe, maxYearBe - 4);
  const yearPageEndBe = Math.min(maxYearBe, yearPageStartBe + 4);
  const canPrevYearPage = yearPageStartBe > minYearBe;
  const canNextYearPage = yearPageStartBe + 4 < maxYearBe;

  const handlePrevYearPage = () => {
    if (!canPrevYearPage) return;
    setYearPageStartBe((prev) => Math.max(minYearBe, prev - 5));
  };

  const handleNextYearPage = () => {
    if (!canNextYearPage) return;
    setYearPageStartBe((prev) => Math.min(maxYearPageStartBe, prev + 5));
  };

  const handleSelectYear = (yBe: number) => {
    if (yBe < minYearBe || yBe > maxYearBe) return;
    setViewYearBe(yBe);
    setViewMode('month');
  };

  const handleGoToYearView = () => {
    setYearPageStartBe(getYearPageStartBe(viewYearBe, minYearBe, maxYearBe));
    setViewMode('year');
  };

  const handlePrevYear = () => {
    if (viewYearBe > minYearBe) {
      setViewYearBe((prev) => prev - 1);
    }
  };

  const handleNextYear = () => {
    if (viewYearBe < maxYearBe) {
      setViewYearBe((prev) => prev + 1);
    }
  };

  const handleSelectMonth = (monthIdx: number) => {
    setViewMonthIndex(monthIdx);
    setViewMode('day');
  };

  const canPrevMonth = viewYearBe > minYearBe || viewMonthIndex > 0;
  const canNextMonth = viewYearBe < maxYearBe || viewMonthIndex < 11;

  const handlePrevMonth = () => {
    if (viewMonthIndex === 0) {
      if (viewYearBe > minYearBe) {
        setViewYearBe(viewYearBe - 1);
        setViewMonthIndex(11);
      }
    } else {
      setViewMonthIndex(viewMonthIndex - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonthIndex === 11) {
      if (viewYearBe < maxYearBe) {
        setViewYearBe(viewYearBe + 1);
        setViewMonthIndex(0);
      }
    } else {
      setViewMonthIndex(viewMonthIndex + 1);
    }
  };

  const handlePickToday = () => {
    const today = getTodayIsoBangkok();
    const parsed = parseThaiDateInput(today);
    if (!parsed || parsed.yearBe < minYearBe || parsed.yearBe > maxYearBe) {
      setInputError(`วันนี้ (พ.ศ. ${parsed?.yearBe ?? currentYearBe}) อยู่นอกช่วงปี ${minYearBe}–${maxYearBe}`);
      setOpen(false);
      return;
    }
    setInputError('');
    setInputText(parsed.displayBe);
    onChange(today);
    setOpen(false);
  };

  const handleClear = () => {
    setInputError('');
    setInputText('');
    onChange('');
    setOpen(false);
  };

  const yearPageItems = useMemo(() => {
    const items: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      items.push(yearPageStartBe + i);
    }
    return items;
  }, [yearPageStartBe]);

  const calendarCells = useMemo(() => {
    const yearCe = viewYearBe - 543;
    const firstWeekday = getFirstWeekdayCe(yearCe, viewMonthIndex);
    const totalDays = getDaysInMonthCe(yearCe, viewMonthIndex);
    const cells: Array<number | null> = [];
    for (let i = 0; i < firstWeekday; i += 1) cells.push(null);
    for (let d = 1; d <= totalDays; d += 1) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [viewYearBe, viewMonthIndex]);

  const selectedIso = value || '';

  const navBtnClass =
    'w-8 h-8 rounded-lg border border-[#D6E5D8] dark:border-[#2D4044] hover:bg-[#EBF4EC] dark:hover:bg-[#202D30] hover:text-[#2F5D62] dark:hover:text-[#C4DFAA] flex items-center justify-center transition shrink-0 disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent';

  const popoverNode =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="ปฏิทินพุทธศักราช"
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: `${coords.width}px`,
            }}
            className="z-[9998] max-h-[calc(100dvh-16px)] overflow-y-auto rounded-2xl bg-white dark:bg-[#182224] border border-[#D6E5D8] dark:border-[#2D4044] shadow-2xl p-3 text-slate-800 dark:text-[#EEF5F4] select-none"
          >
            {viewMode === 'year' && (
              <>
                <div className="flex items-center justify-between gap-1.5 mb-2.5">
                  <button
                    type="button"
                    disabled={!canPrevYearPage}
                    onClick={handlePrevYearPage}
                    aria-label="5 ปีก่อนหน้า"
                    className={navBtnClass}
                  >
                    <i className="fa-solid fa-chevron-left text-xs" />
                  </button>

                  <div className="flex-1 text-center text-sm font-bold text-[#2F5D62] dark:text-[#90C8AC] tracking-wide">
                    {yearPageStartBe} – {yearPageEndBe}
                  </div>

                  <button
                    type="button"
                    disabled={!canNextYearPage}
                    onClick={handleNextYearPage}
                    aria-label="5 ปีถัดไป"
                    className={navBtnClass}
                  >
                    <i className="fa-solid fa-chevron-right text-xs" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5 py-1">
                  {yearPageItems.map((yBe) => {
                    const outOfRange = yBe < minYearBe || yBe > maxYearBe;
                    const isSelectedYear = selectedParts?.yearBe === yBe;
                    const isTodayYear = todayParts?.yearBe === yBe;

                    return (
                      <button
                        key={yBe}
                        type="button"
                        disabled={outOfRange}
                        onClick={() => handleSelectYear(yBe)}
                        className={`h-10 rounded-xl text-sm font-semibold transition flex items-center justify-center ${
                          outOfRange
                            ? 'opacity-30 cursor-not-allowed text-slate-400 dark:text-slate-600'
                            : isSelectedYear
                              ? 'bg-[#2F5D62] dark:bg-[#558E93] text-white shadow-xs font-bold'
                              : isTodayYear
                                ? 'bg-[#E6F3E8] dark:bg-[#1F3639] text-[#2F5D62] dark:text-[#C4DFAA] ring-1 ring-[#558E93] dark:ring-[#73A9AD] font-bold'
                                : 'bg-[#F5F5E4]/70 dark:bg-[#202D30]/80 hover:bg-[#EBF4EC] dark:hover:bg-[#202D30] text-slate-700 dark:text-[#EEF5F4] border border-[#D6E5D8]/80 dark:border-[#2D4044]/80'
                        }`}
                      >
                        {yBe}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {viewMode === 'month' && (
              <>
                <div className="flex items-center justify-between gap-1.5 mb-2.5">
                  <button
                    type="button"
                    disabled={viewYearBe <= minYearBe}
                    onClick={handlePrevYear}
                    aria-label="ปีก่อนหน้า"
                    className={navBtnClass}
                  >
                    <i className="fa-solid fa-chevron-left text-xs" />
                  </button>

                  <button
                    type="button"
                    onClick={handleGoToYearView}
                    aria-label="เลือกปี"
                    className="flex-1 h-8 px-2 rounded-lg text-sm font-bold text-[#2F5D62] dark:text-[#90C8AC] hover:bg-[#EBF4EC] dark:hover:bg-[#202D30] transition flex items-center justify-center gap-1"
                  >
                    <span>{viewYearBe}</span>
                    <i className="fa-solid fa-caret-down text-[10px] opacity-70" />
                  </button>

                  <button
                    type="button"
                    disabled={viewYearBe >= maxYearBe}
                    onClick={handleNextYear}
                    aria-label="ปีถัดไป"
                    className={navBtnClass}
                  >
                    <i className="fa-solid fa-chevron-right text-xs" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5 py-0.5">
                  {THAI_MONTHS_LONG.map((monthName, mIdx) => {
                    const isSelectedMonth =
                      selectedParts?.yearBe === viewYearBe && selectedParts?.month - 1 === mIdx;
                    const isTodayMonth =
                      todayParts?.yearBe === viewYearBe && todayParts?.month - 1 === mIdx;

                    return (
                      <button
                        key={monthName}
                        type="button"
                        onClick={() => handleSelectMonth(mIdx)}
                        className={`h-9 px-1.5 rounded-xl text-xs font-semibold transition flex items-center justify-center truncate ${
                          isSelectedMonth
                            ? 'bg-[#2F5D62] dark:bg-[#558E93] text-white shadow-xs font-bold'
                            : isTodayMonth
                              ? 'bg-[#E6F3E8] dark:bg-[#1F3639] text-[#2F5D62] dark:text-[#C4DFAA] ring-1 ring-[#558E93] dark:ring-[#73A9AD] font-bold'
                              : 'hover:bg-[#EBF4EC] dark:hover:bg-[#202D30] text-slate-700 dark:text-[#EEF5F4] border border-[#D6E5D8]/70 dark:border-[#2D4044]/70'
                        }`}
                      >
                        {monthName}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {viewMode === 'day' && (
              <>
                <div className="flex items-center justify-between gap-1.5 mb-2.5">
                  <button
                    type="button"
                    disabled={!canPrevMonth}
                    onClick={handlePrevMonth}
                    aria-label="เดือนก่อนหน้า"
                    className={navBtnClass}
                  >
                    <i className="fa-solid fa-chevron-left text-xs" />
                  </button>

                  <div className="flex items-center justify-center gap-1 flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => setViewMode('month')}
                      aria-label="เลือกเดือน"
                      className="h-8 px-2 rounded-lg text-xs font-bold text-slate-800 dark:text-[#EEF5F4] hover:bg-[#EBF4EC] dark:hover:bg-[#202D30] hover:text-[#2F5D62] dark:hover:text-[#C4DFAA] transition truncate"
                    >
                      {THAI_MONTHS_LONG[viewMonthIndex]}
                    </button>

                    <button
                      type="button"
                      onClick={handleGoToYearView}
                      aria-label="เลือกปี"
                      className="h-8 px-2 rounded-lg text-xs font-bold text-[#2F5D62] dark:text-[#90C8AC] hover:bg-[#EBF4EC] dark:hover:bg-[#202D30] transition shrink-0"
                    >
                      {viewYearBe}
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={!canNextMonth}
                    onClick={handleNextMonth}
                    aria-label="เดือนถัดไป"
                    className={navBtnClass}
                  >
                    <i className="fa-solid fa-chevron-right text-xs" />
                  </button>
                </div>

                <div className="grid grid-cols-7 gap-0.5 mb-1">
                  {THAI_WEEKDAYS_SHORT.map((wd, idx) => (
                    <div
                      key={wd}
                      className={`text-center text-[11px] font-bold py-1 ${
                        idx === 0
                          ? 'text-rose-500'
                          : idx === 6
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-500 dark:text-[#94B2B0]'
                      }`}
                    >
                      {wd}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-0.5">
                  {calendarCells.map((dayNum, idx) => {
                    if (dayNum === null) {
                      return <div key={`empty-${idx}`} className="h-8" />;
                    }
                    const yearCe = viewYearBe - 543;
                    const cellIso = `${String(yearCe).padStart(4, '0')}-${String(viewMonthIndex + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
                    const isSelected = cellIso === selectedIso;
                    const isToday = cellIso === todayIso;

                    return (
                      <button
                        key={cellIso}
                        type="button"
                        onClick={() => handleSelectDay(dayNum)}
                        className={`h-8 w-full rounded-lg text-xs font-semibold transition flex items-center justify-center ${
                          isSelected
                            ? 'bg-[#2F5D62] dark:bg-[#558E93] text-white shadow-xs font-bold'
                            : isToday
                              ? 'bg-[#E6F3E8] dark:bg-[#1F3639] text-[#2F5D62] dark:text-[#C4DFAA] ring-1 ring-[#558E93] dark:ring-[#73A9AD] font-bold'
                              : 'hover:bg-[#EBF4EC] dark:hover:bg-[#202D30] text-slate-700 dark:text-[#EEF5F4]'
                        }`}
                      >
                        {dayNum}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            <div className="mt-2.5 pt-2 border-t border-[#D6E5D8] dark:border-[#2D4044] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handlePickToday}
                className="px-2.5 py-1 rounded-lg text-xs font-bold text-[#2F5D62] dark:text-[#90C8AC] hover:bg-[#EBF4EC] dark:hover:bg-[#202D30] transition"
              >
                <i className="fa-solid fa-calendar-day mr-1" />
                วันนี้ ({formatThaiDate(todayIso, 'short')})
              </button>
              <button
                type="button"
                onClick={handleClear}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-500 dark:text-[#94B2B0] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
              >
                ล้างค่า
              </button>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className={className}>
      <div ref={triggerRef} className="relative flex items-center">
        <input
          ref={inputRef}
          id={id}
          type="text"
          inputMode="numeric"
          aria-label={ariaLabel || placeholder}
          aria-invalid={isInvalid || undefined}
          data-thai-date-invalid={isInvalid ? 'true' : undefined}
          disabled={disabled}
          value={inputText}
          onClick={handleInputClick}
          onChange={handleInputChange}
          onBlur={() => commitTypedValue(inputText)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitTypedValue(inputText);
            }
          }}
          placeholder={placeholder}
          className={`w-full rounded-xl border ${
            inputError
              ? 'border-rose-400 focus:ring-rose-500'
              : 'border-[#D6E5D8] dark:border-[#2D4044] focus:ring-[#558E93] dark:focus:ring-[#73A9AD]'
          } bg-white dark:bg-[#182224] text-slate-800 dark:text-[#EEF5F4] ${
            compact ? 'pl-2.5 pr-14 py-1.5 text-xs' : 'pl-3 pr-16 py-2 text-sm'
          } focus:outline-none focus:ring-2 disabled:opacity-50 disabled:cursor-not-allowed`}
        />

        <div className="absolute right-1.5 flex items-center gap-0.5">
          {inputText && !disabled && (
            <button
              type="button"
              tabIndex={-1}
              onClick={handleClear}
              aria-label="ล้างวันที่"
              className="w-6 h-6 rounded-md text-slate-400 hover:text-rose-500 hover:bg-[#EBF4EC] dark:hover:bg-[#202D30] flex items-center justify-center transition"
            >
              <i className="fa-solid fa-xmark text-[11px]" />
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={togglePopover}
            aria-label="เปิดปฏิทิน พ.ศ."
            className="w-7 h-7 rounded-lg text-[#2F5D62] dark:text-[#90C8AC] hover:bg-[#EBF4EC] dark:hover:bg-[#202D30] flex items-center justify-center transition disabled:opacity-40"
          >
            <i className="fa-regular fa-calendar text-sm" />
          </button>
        </div>
      </div>

      {inputError && (
        <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1 flex items-center gap-1">
          <i className="fa-solid fa-circle-exclamation" />
          <span>{inputError}</span>
        </p>
      )}

      {showThaiPreview && !isInvalid && value && (
        <p className="text-[11px] text-[#2F5D62] dark:text-[#90C8AC] mt-1">
          <i className="fa-regular fa-calendar-check mr-1" />
          {formatThaiDate(value, 'long')}
        </p>
      )}

      {popoverNode}
    </div>
  );
}
