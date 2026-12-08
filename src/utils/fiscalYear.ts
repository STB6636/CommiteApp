import { parseThaiDate, type DateInput } from './thaiDate';

/**
 * Thai Government Fiscal Year (ปีงบประมาณ พ.ศ.):
 * - Oct–Dec (month 9..11) → BE + 1
 * - Jan–Sep (month 0..8)  → BE
 * Returns 0 when dateInput is invalid or empty.
 */
export function fyOf(dateInput: DateInput): number {
  const d = parseThaiDate(dateInput);
  if (!d) return 0;
  const be = d.getFullYear() + 543;
  return d.getMonth() >= 9 ? be + 1 : be;
}

/** Current Thai Government Fiscal Year (BE, e.g. 2569). */
export function getCurrentThaiFY(now: Date = new Date()): number {
  return fyOf(now);
}

/**
 * Formats project sequence within a fiscal year as `"1/69"`.
 * Accepts 4-digit BE year (2569 → "69") or 2-digit suffix (69 → "69").
 */
export function formatFySeqLabel(
  fySeq: number | string | null | undefined,
  fy: number | string | null | undefined
): string {
  const seqNum = Number(fySeq);
  if (!Number.isFinite(seqNum) || seqNum <= 0) return '-';

  const fyStr = String(fy ?? '').trim();
  const fyDigits = fyStr.replace(/\D/g, '');
  if (!fyDigits) return String(seqNum);

  const shortYear = fyDigits.length >= 2 ? fyDigits.slice(-2) : fyDigits.padStart(2, '0');
  return `${seqNum}/${shortYear}`;
}

export function fyLabel(fy: string | number | null | undefined): string {
  if (!fy || fy === 'all') return 'ทุกปีงบประมาณ';
  return `ปีงบประมาณ ${fy}`;
}

export function fyShort(fy: string | number | null | undefined): string {
  if (!fy || fy === 'all') return 'ทุกปีงบฯ';
  return `ปีงบฯ ${fy}`;
}

export function fyRangeText(fy: string | number | null | undefined): string {
  if (!fy || fy === 'all') return 'ข้อมูลทั้งหมดตั้งแต่เริ่มระบบ';
  const fyNum = Number(fy);
  if (!Number.isFinite(fyNum) || fyNum <= 0) return 'ข้อมูลทั้งหมดตั้งแต่เริ่มระบบ';
  return `1 ตุลาคม ${fyNum - 1} – 30 กันยายน ${fyNum}`;
}
