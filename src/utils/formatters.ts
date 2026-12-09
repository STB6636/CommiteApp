const NONE_VALUES = new Set([
  'ไม่มี',
  'ไม่มีระดับ',
  'ไม่ระบุ',
  'ไม่มีข้อมูล',
  '-',
  '—',
  'N/A',
  'n/a',
]);

/**
 * Normalizes placeholder/empty values to empty string `""`.
 * Hides `['ไม่มี','ไม่มีระดับ','ไม่ระบุ','ไม่มีข้อมูล','-','—','N/A','n/a']`
 * and any string starting with `'ไม่มี'`.
 */
export function nv(val: unknown): string {
  const s = String(val ?? '').trim();
  if (!s) return '';
  if (NONE_VALUES.has(s)) return '';
  if (s.startsWith('ไม่มี')) return '';
  return s;
}

export function nvJoin(values: ReadonlyArray<unknown>, sep = ' '): string {
  return values.map(nv).filter(Boolean).join(sep);
}

export function nvDash(val: unknown): string {
  return nv(val) || '-';
}

/**
 * Strips leading Thai sort prefix (e.g. `"ก ตรวจรับพัสดุ"` → `"ตรวจรับพัสดุ"`)
 * and prefixes `"คณะกรรมการ"` cleanly without double-prefixing.
 */
export function normalizeCommitteeDisplayName(
  ctype: string | null | undefined,
  ctypeOther?: string | null
): string {
  const rawType = String(ctype ?? '').trim();
  const strippedType = rawType.replace(/^[ก-ฮ]\s+/, '').trim();
  const isOther = strippedType === 'อื่นๆ' || strippedType === 'อื่น ๆ';
  const base = isOther ? String(ctypeOther ?? '').trim() || 'อื่นๆ' : strippedType;

  if (!base) return 'คณะกรรมการ';

  const stripped = base.replace(/^[ก-ฮ]\s+/, '').trim();
  if (!stripped) return 'คณะกรรมการ';
  if (stripped.startsWith('คณะกรรมการ')) return stripped;
  return `คณะกรรมการ${stripped}`;
}

/** 8 curated pastel multi-tone gradient pairs (Light Mode) */
export const GRAD_L: ReadonlyArray<readonly [string, string]> = [
  ['#B86B4B', '#D99473'], // 0: Pastel Terracotta & Apricot (Primary)
  ['#C88A55', '#E5B483'], // 1: Warm Peach-Gold
  ['#4F8A8B', '#76B0B0'], // 2: Sage-Teal
  ['#5A7DA8', '#84A4CC'], // 3: Dusty-Blue
  ['#B56B7E', '#D895A6'], // 4: Dusty-Rose
  ['#7E6EA8', '#A597CC'], // 5: Soft-Lavender
  ['#5E8C6A', '#87B593'], // 6: Soft-Sage Green
  ['#8C7365', '#B09789'], // 7: Warm Taupe
];

/** 8 curated pastel multi-tone gradient pairs (Dark Mode) */
export const GRAD_D: ReadonlyArray<readonly [string, string]> = [
  ['#8F5137', '#B86E4E'], // 0: Muted Terracotta
  ['#9A693C', '#C48E5B'], // 1: Muted Peach-Gold
  ['#376667', '#538D8E'], // 2: Muted Sage-Teal
  ['#3F5C80', '#6081AA'], // 3: Muted Dusty-Blue
  ['#8A4D5D', '#B26F80'], // 4: Muted Dusty-Rose
  ['#5D4F82', '#8172AA'], // 5: Muted Soft-Lavender
  ['#42694C', '#628F6E'], // 6: Muted Soft-Sage
  ['#695448', '#8B7467'], // 7: Muted Warm Taupe
];

export interface CommitteeColorEntry {
  k: 'green' | 'orange' | 'red' | 'blue';
  name: string;
  light: readonly [string, string];
  dark: readonly [string, string];
}

/** 4 committee color palettes indexed by `seq % 4`: Green, Orange, Red, Blue */
export const COM_PALETTE: ReadonlyArray<CommitteeColorEntry> = [
  { k: 'green', name: 'เขียว', light: ['#4F8A8B', '#76B0B0'], dark: ['#376667', '#538D8E'] },
  { k: 'orange', name: 'ส้ม', light: ['#B86B4B', '#D99473'], dark: ['#8F5137', '#B86E4E'] },
  { k: 'red', name: 'แดง', light: ['#B56B7E', '#D895A6'], dark: ['#8A4D5D', '#B26F80'] },
  { k: 'blue', name: 'น้ำเงิน', light: ['#5A7DA8', '#84A4CC'], dark: ['#3F5C80', '#6081AA'] },
];

export function getComPalettePair(seq: number, isDark = false): readonly [string, string] {
  const safeIdx = Math.abs(Math.trunc(Number(seq) || 0)) % COM_PALETTE.length;
  const entry = COM_PALETTE[safeIdx];
  return isDark ? entry.dark : entry.light;
}

export type WorkTypeKey = 'การจัดซื้อ' | 'การจัดจ้าง' | 'คำสั่ง' | 'อื่นๆ';

export const WORK_TYPES: ReadonlyArray<WorkTypeKey> = [
  'การจัดซื้อ',
  'การจัดจ้าง',
  'คำสั่ง',
  'อื่นๆ',
];

export const WORK_OTHER: WorkTypeKey = 'อื่นๆ';

export interface WorkColorMeta {
  l: string;
  d: string;
  i: string;
}

export const WORK_COLOR: Record<WorkTypeKey, WorkColorMeta> = {
  การจัดซื้อ: { l: '#5A7DA8', d: '#84A4CC', i: 'shopping-cart' },
  การจัดจ้าง: { l: '#B86B4B', d: '#E6A885', i: 'hammer' },
  คำสั่ง: { l: '#7E6EA8', d: '#B5A6DB', i: 'scroll-text' },
  อื่นๆ: { l: '#64748B', d: '#94A3B8', i: 'ellipsis' },
};

export function normWorkType(val: string | null | undefined): WorkTypeKey | string {
  const s = String(val ?? '').trim();
  return s === 'อื่น ๆ' ? WORK_OTHER : s;
}

export function getWorkColorMeta(val: string | null | undefined): WorkColorMeta {
  const k = normWorkType(val) as WorkTypeKey;
  return WORK_COLOR[k] ?? WORK_COLOR[WORK_OTHER];
}

/** 21 Standard Column Widths shared across all data tables */
export const TW = {
  no: '54px',
  rank: '66px',
  seq: '84px',
  name: '230px',
  position: '190px',
  posType: '140px',
  unit: '210px',
  sng: '190px',
  fai: '170px',
  klum: '160px',
  jobs: '106px',
  score: '96px',
  status: '116px',
  date: '116px',
  ctype: '200px',
  work: '108px',
  action: '116px',
  role: '112px',
  scope: '158px',
  user: '150px',
  file: '58px',
} as const;

export type TableWidthKey = keyof typeof TW;

export interface NameLike {
  full_name?: string | null;
  fullName?: string | null;
  prefix_name?: string | null;
  prefix?: string | null;
  first_name?: string | null;
  firstName?: string | null;
  last_name?: string | null;
  lastName?: string | null;
}

/** Formats a person's full Thai name cleanly (prefix + first + last, or full_name fallback). */
export function formatFullName(person: NameLike | null | undefined): string {
  if (!person) return '';
  const direct = nv(person.full_name ?? person.fullName);
  if (direct) return direct;

  const prefix = nv(person.prefix_name ?? person.prefix);
  const first = nv(person.first_name ?? person.firstName);
  const last = nv(person.last_name ?? person.lastName);

  const head = `${prefix}${first}`.trim();
  return [head, last].filter(Boolean).join(' ').trim();
}
