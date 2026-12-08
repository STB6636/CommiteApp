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

/** 8 curated gradient pairs harmonizing with BMA Pastel Orange (Light Mode) */
export const GRAD_L: ReadonlyArray<readonly [string, string]> = [
  ['#C2410C', '#F97316'], // 0: Terracotta Orange (Primary)
  ['#EA580C', '#FB923C'], // 1: Warm Sunset Orange
  ['#B45309', '#F59E0B'], // 2: Golden Amber
  ['#0F766E', '#14B8A6'], // 3: BMA Emerald Teal
  ['#1D4ED8', '#3B82F6'], // 4: Royal Civic Blue
  ['#9F1239', '#F43F5E'], // 5: Crimson Rose
  ['#6D28D9', '#8B5CF6'], // 6: Deep Lavender Violet
  ['#15803D', '#22C55E'], // 7: Fresh Forest Green
];

/** 8 curated gradient pairs harmonizing with BMA Pastel Orange (Dark Mode) */
export const GRAD_D: ReadonlyArray<readonly [string, string]> = [
  ['#9A3412', '#EA580C'],
  ['#B45309', '#F97316'],
  ['#92400E', '#D97706'],
  ['#115E59', '#0D9488'],
  ['#1E40AF', '#2563EB'],
  ['#881337', '#E11D48'],
  ['#5B21B6', '#7C3AED'],
  ['#166534', '#16A34A'],
];

export interface CommitteeColorEntry {
  k: 'green' | 'orange' | 'red' | 'blue';
  name: string;
  light: readonly [string, string];
  dark: readonly [string, string];
}

/** 4 committee color palettes indexed by `seq % 4`: Green, Orange, Red, Blue */
export const COM_PALETTE: ReadonlyArray<CommitteeColorEntry> = [
  { k: 'green', name: 'เขียว', light: ['#047857', '#10B981'], dark: ['#14532D', '#16A34A'] },
  { k: 'orange', name: 'ส้ม', light: ['#C2410C', '#F97316'], dark: ['#9A3412', '#EA580C'] },
  { k: 'red', name: 'แดง', light: ['#B91C1C', '#EF4444'], dark: ['#7F1D1D', '#DC2626'] },
  { k: 'blue', name: 'น้ำเงิน', light: ['#1D4ED8', '#3B82F6'], dark: ['#1E3A8A', '#2563EB'] },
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
  การจัดซื้อ: { l: '#1D4ED8', d: '#60A5FA', i: 'shopping-cart' },
  การจัดจ้าง: { l: '#C2410C', d: '#FB923C', i: 'hammer' },
  คำสั่ง: { l: '#6D28D9', d: '#C084FC', i: 'scroll-text' },
  อื่นๆ: { l: '#475569', d: '#94A3B8', i: 'ellipsis' },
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
