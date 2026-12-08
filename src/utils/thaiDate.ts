const TH_MONTHS_SHORT = [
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

const TH_MONTHS_FULL = [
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

export type DateInput = Date | string | number | null | undefined;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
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
  return `${d.getDate()} ${TH_MONTHS_SHORT[d.getMonth()]} ${d.getFullYear() + 543}`;
}

/** e.g. "15 มกราคม 2569" */
export function formatThaiDateFull(value: DateInput, fallback = '-'): string {
  const d = parseThaiDate(value);
  if (!d) return fallback;
  return `${d.getDate()} ${TH_MONTHS_FULL[d.getMonth()]} ${d.getFullYear() + 543}`;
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
