export const THAI_MONTHS_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
] as const;

export const THAI_MONTHS_LONG = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
] as const;

export const THAI_WEEKDAYS_SHORT = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'] as const;

const THAI_DIGITS_MAP: Record<string, string> = {
  '๐': '0',
  '๑': '1',
  '๒': '2',
  '๓': '3',
  '๔': '4',
  '๕': '5',
  '๖': '6',
  '๗': '7',
  '๘': '8',
  '๙': '9',
};

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export type DateInput = Date | string | number | null | undefined;

export interface ParsedThaiDate {
  isoCe: string;
  displayBe: string;
  yearBe: number;
  yearCe: number;
  month: number;
  day: number;
  convertedCeToBe: boolean;
  convertedThaiDigits: boolean;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function convertThaiDigits(input: string): { value: string; converted: boolean } {
  let converted = false;
  const value = String(input || '').replace(/[๐-๙]/g, (ch) => {
    converted = true;
    return THAI_DIGITS_MAP[ch] ?? ch;
  });
  return { value, converted };
}

function isValidCalendarDate(yearCe: number, month: number, day: number): boolean {
  if (!Number.isInteger(yearCe) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(yearCe, month - 1, day));
  return (
    d.getUTCFullYear() === yearCe &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

function getBangkokDateTimeParts(date: Date): {
  yearCe: number;
  month: number;
  day: number;
  hour: string;
  minute: string;
  second: string;
} | null {
  if (Number.isNaN(date.getTime())) return null;
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = fmt.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const yearCe = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  if (!isValidCalendarDate(yearCe, month, day)) return null;
  const hour = map.hour === '24' ? '00' : (map.hour || '00').padStart(2, '0');
  const minute = (map.minute || '00').padStart(2, '0');
  const second = (map.second || '00').padStart(2, '0');
  return { yearCe, month, day, hour, minute, second };
}

function extractDateParts(value: string | Date | null | undefined): {
  yearCe: number;
  month: number;
  day: number;
} | null {
  if (!value) return null;
  if (value instanceof Date) {
    const p = getBangkokDateTimeParts(value);
    return p ? { yearCe: p.yearCe, month: p.month, day: p.day } : null;
  }
  const trimmed = String(value).trim();
  if (!trimmed) return null;

  const isoMatch = trimmed.match(ISO_DATE_RE);
  if (isoMatch) {
    const yearCe = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    return isValidCalendarDate(yearCe, month, day) ? { yearCe, month, day } : null;
  }

  const parsedDate = new Date(trimmed);
  if (Number.isNaN(parsedDate.getTime())) return null;
  const p = getBangkokDateTimeParts(parsedDate);
  return p ? { yearCe: p.yearCe, month: p.month, day: p.day } : null;
}

/**
 * Format an ISO date (YYYY-MM-DD), TIMESTAMPTZ, or Date into Buddhist Era (พ.ศ.) string.
 * - 'numeric': 01/10/2569
 * - 'short':   1 ต.ค. 2569
 * - 'long':    1 ตุลาคม 2569
 */
export function formatThaiDate(
  value: string | Date | null | undefined,
  style: 'numeric' | 'short' | 'long' = 'short'
): string {
  const parts = extractDateParts(value);
  if (!parts) return '';
  const { yearCe, month, day } = parts;
  const yearBe = yearCe + 543;
  if (style === 'numeric') {
    const dd = String(day).padStart(2, '0');
    const mm = String(month).padStart(2, '0');
    return `${dd}/${mm}/${yearBe}`;
  }
  if (style === 'long') {
    return `${day} ${THAI_MONTHS_LONG[month - 1]} ${yearBe}`;
  }
  return `${day} ${THAI_MONTHS_SHORT[month - 1]} ${yearBe}`;
}

/**
 * Parse user-typed or imported date string in Thai BE or ISO CE format.
 * Supports:
 * - DD/MM/BBBB, DD-MM-BBBB, DD.MM.BBBB (or DD/MM/YYYY CE -> auto-converted to BE)
 * - YYYY-MM-DD, YYYY/MM/DD, YYYY.MM.DD (CE or BE)
 * - 8-digit shorthand (DDMMBBBB, DDMMYYYY, YYYYMMDD, BBBBMMDD)
 * - Thai digits (๐-๙) automatically converted to Arabic digits
 * - Full calendar validation including leap years (29 Feb), up to 2999 BE / 2399 CE
 */
export function parseThaiDateInput(rawInput: string): ParsedThaiDate | null {
  const { value: arabic, converted: convertedThaiDigits } = convertThaiDigits(
    String(rawInput || '').trim()
  );
  if (!arabic) return null;

  let day = 0;
  let month = 0;
  let year = 0;

  if (/^\d{8}$/.test(arabic)) {
    const first4 = Number(arabic.slice(0, 4));
    const last4 = Number(arabic.slice(4, 8));
    if ((last4 >= 2400 && last4 <= 2999) || (last4 >= 1900 && last4 <= 2399)) {
      day = Number(arabic.slice(0, 2));
      month = Number(arabic.slice(2, 4));
      year = last4;
    } else if ((first4 >= 1900 && first4 <= 2399) || (first4 >= 2400 && first4 <= 2999)) {
      year = first4;
      month = Number(arabic.slice(4, 6));
      day = Number(arabic.slice(6, 8));
    } else {
      return null;
    }
  } else {
    // Format DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
    const dmy = arabic.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
    if (dmy) {
      day = Number(dmy[1]);
      month = Number(dmy[2]);
      year = Number(dmy[3]);
    } else {
      // Format YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD
      const ymd = arabic.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/);
      if (!ymd) return null;
      year = Number(ymd[1]);
      month = Number(ymd[2]);
      day = Number(ymd[3]);
    }
  }

  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  let convertedCeToBe = false;
  let yearCe = year;
  let yearBe = year;
  if (year >= 1900 && year <= 2399) {
    yearCe = year;
    yearBe = year + 543;
    convertedCeToBe = true;
  } else if (year >= 2400 && year <= 2999) {
    yearBe = year;
    yearCe = year - 543;
  } else {
    return null;
  }

  if (!isValidCalendarDate(yearCe, month, day)) {
    return null;
  }

  const dd = String(day).padStart(2, '0');
  const mm = String(month).padStart(2, '0');
  return {
    isoCe: `${String(yearCe).padStart(4, '0')}-${mm}-${dd}`,
    displayBe: `${dd}/${mm}/${yearBe}`,
    yearBe,
    yearCe,
    month,
    day,
    convertedCeToBe,
    convertedThaiDigits,
  };
}

/**
 * Current date in YYYY-MM-DD (CE) locked to Asia/Bangkok timezone.
 */
export function getTodayIsoBangkok(now: Date = new Date()): string {
  const parts = getBangkokDateTimeParts(now);
  if (!parts) return '';
  return `${String(parts.yearCe).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

/**
 * Current Buddhist Era year (e.g. 2569) locked to Asia/Bangkok timezone.
 */
export function getCurrentYearBeBangkok(now: Date = new Date()): number {
  const parts = getBangkokDateTimeParts(now);
  return parts ? parts.yearCe + 543 : now.getFullYear() + 543;
}

/**
 * Safely parses ISO strings, `YYYY-MM-DD HH:mm:ss`, Date objects, or timestamps
 * into a local Date without UTC midnight off-by-one shifts for date-only strings.
 */
export function parseThaiDate(value: DateInput): Date | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const raw = String(value).trim();
  if (!raw) return null;

  // Date-only or local datetime without timezone suffix: parse as local wall clock
  const localMatch = raw.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/
  );
  if (localMatch) {
    const year = Number(localMatch[1]);
    const month = Number(localMatch[2]) - 1;
    const day = Number(localMatch[3]);
    const hour = Number(localMatch[4] ?? 0);
    const minute = Number(localMatch[5] ?? 0);
    const second = Number(localMatch[6] ?? 0);
    const d = new Date(year, month, day, hour, minute, second);
    // Validate calendar overflow (e.g. 2026-02-31)
    if (
      Number.isNaN(d.getTime()) ||
      d.getFullYear() !== year ||
      d.getMonth() !== month ||
      d.getDate() !== day
    ) {
      return null;
    }
    return d;
  }

  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** e.g. "15 ม.ค. 2569" */
export function formatThaiDateShort(value: DateInput, fallback = '-'): string {
  const d = parseThaiDate(value);
  if (!d) return fallback;
  return `${d.getDate()} ${THAI_MONTHS_SHORT[d.getMonth()]} ${d.getFullYear() + 543}`;
}

/** e.g. "15 มกราคม 2569" */
export function formatThaiDateFull(value: DateInput, fallback = '-'): string {
  const d = parseThaiDate(value);
  if (!d) return fallback;
  return `${d.getDate()} ${THAI_MONTHS_LONG[d.getMonth()]} ${d.getFullYear() + 543}`;
}

/** e.g. "15 ม.ค. 2569 09:30" */
export function formatThaiDateTime(value: DateInput, fallback = '-'): string {
  const d = parseThaiDate(value);
  if (!d) return fallback;
  return `${formatThaiDateShort(d, fallback)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** Formats DateInput to `YYYY-MM-DD` for HTML `<input type="date">` in local wall-clock time */
export function toIsoDate(value: DateInput): string {
  const d = parseThaiDate(value);
  if (!d) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
