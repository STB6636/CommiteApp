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
 * Formats position + level matching Portal SSO `position_display`:
 * concatenates without space when both are present (e.g. `เจ้าพนักงานเทศกิจปฏิบัติการ`),
 * returns the single non-empty part if only one is present, or `'-'` if both are empty.
 */
export function formatPositionDisplay(
  positionName?: string | null,
  positionLevelName?: string | null
): string {
  const pos = nv(positionName);
  const level = nv(positionLevelName);
  if (pos && level) return `${pos}${level}`;
  return pos || level || '-';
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

/** 8 curated Pastel Coastal Mint & Cream multi-tone gradient pairs (Light Mode) */
export const GRAD_L: ReadonlyArray<readonly [string, string]> = [
  ['#2F5D62', '#4A8388'], // 0: Deep Coastal Teal (Primary)
  ['#427E72', '#5B9A84'], // 1: Coastal Seafoam
  ['#507E51', '#6B9A63'], // 2: Pistachio Leaf
  ['#62794B', '#80965E'], // 3: Warm Sage
  ['#3B647D', '#527C94'], // 4: Soft Coastal Slate
  ['#7F723D', '#9B8D54'], // 5: Warm Sand
  ['#4B7A82', '#73A9AD'], // 6: Pastel Coastal Mist
  ['#5A8B7A', '#90C8AC'], // 7: Mint Breeze
];

/** 8 curated Pastel Coastal Mint & Cream multi-tone gradient pairs (Dark Mode) */
export const GRAD_D: ReadonlyArray<readonly [string, string]> = [
  ['#224549', '#38686D'], // 0: Deep Coastal Teal
  ['#2F5E55', '#467D6C'], // 1: Muted Seafoam
  ['#3A5E3B', '#527B4C'], // 2: Muted Pistachio
  ['#495B37', '#637648'], // 3: Muted Warm Sage
  ['#2B4B5F', '#3F6277'], // 4: Muted Coastal Slate
  ['#61562D', '#7D7040'], // 5: Muted Warm Sand
  ['#355B62', '#548287'], // 6: Muted Coastal Mist
  ['#3E6659', '#679982'], // 7: Muted Mint Breeze
];

export interface CommitteeColorEntry {
  k: 'green' | 'orange' | 'red' | 'blue';
  name: string;
  light: readonly [string, string];
  dark: readonly [string, string];
}

/** 4 committee color palettes indexed by `seq % 4`: Green, Orange, Red, Blue */
export const COM_PALETTE: ReadonlyArray<CommitteeColorEntry> = [
  { k: 'green', name: 'เขียว', light: ['#2F5D62', '#558E93'], dark: ['#224549', '#3E7278'] },
  { k: 'orange', name: 'ส้ม', light: ['#7F723D', '#9B8D54'], dark: ['#61562D', '#7D7040'] },
  { k: 'red', name: 'แดง', light: ['#9E5B5B', '#BF7D7D'], dark: ['#754141', '#965A5A'] },
  { k: 'blue', name: 'น้ำเงิน', light: ['#3B647D', '#527C94'], dark: ['#2B4B5F', '#3F6277'] },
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
  การจัดซื้อ: { l: '#3B647D', d: '#73A9AD', i: 'shopping-cart' },
  การจัดจ้าง: { l: '#558E93', d: '#90C8AC', i: 'hammer' },
  คำสั่ง: { l: '#7F723D', d: '#C4DFAA', i: 'scroll-text' },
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
