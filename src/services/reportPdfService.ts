import {
  extractGoogleDriveId,
  formatDriveBridgeFetchError,
  isValidGasExecUrl,
} from '@/services/driveBridgeService';
import type {
  PersonAppointmentItem,
  ScoredPersonnelRow,
} from '@/services/personnelScoreService';
import type { ReportColumnConfig } from '@/types/commite.types';
import { isOutStatus } from '@/utils/committeeRules';
import { fyLabel, fyRangeText } from '@/utils/fiscalYear';
import {
  WORK_OTHER,
  formatFullName,
  normWorkType,
  normalizeCommitteeDisplayName,
  nv,
  nvJoin,
} from '@/utils/formatters';
import { formatThaiDateFull, formatThaiDateShort } from '@/utils/thaiDate';

export const DEFAULT_OVERVIEW_COLS: ReadonlyArray<ReportColumnConfig> = [
  { key: 'no', label: 'ที่', width: 6, enabled: true },
  { key: 'fullName', label: 'ชื่อ-นามสกุล', width: 26, enabled: true },
  { key: 'position', label: 'ตำแหน่ง / ระดับ', width: 22, enabled: true },
  { key: 'posType', label: 'ประเภทบุคลากร', width: 16, enabled: true },
  { key: 'unit', label: 'สังกัด', width: 22, enabled: false },
  { key: 'jobs', label: 'จำนวนแต่งตั้ง', width: 15, enabled: true },
  { key: 'score', label: 'คะแนนรวม', width: 15, enabled: true },
];

export const DEFAULT_PERSON_COLS: ReadonlyArray<ReportColumnConfig> = [
  { key: 'no', label: 'ที่', width: 6, enabled: true },
  { key: 'fySeq', label: 'ลำดับโครงการ', width: 10, enabled: false },
  { key: 'projDate', label: 'วันที่อนุมัติ', width: 10, enabled: true },
  { key: 'projectName', label: 'โครงการ / กิจกรรม', width: 24, enabled: true },
  { key: 'workType', label: 'ประเภทงาน', width: 10, enabled: true },
  { key: 'ctype', label: 'คณะกรรมการ', width: 18, enabled: true },
  { key: 'tags', label: 'แท็ก', width: 14, enabled: false },
  { key: 'times', label: 'ครั้ง', width: 6, enabled: true },
  { key: 'score', label: 'คะแนน', width: 6, enabled: true },
  { key: 'orderNo', label: 'เลขที่คำสั่ง', width: 10, enabled: true },
  { key: 'orderDate', label: 'วันที่คำสั่ง', width: 10, enabled: true },
];

/** Columns aligned center in A4 report tables (matching Report.js RPT_CENTER). */
export const RPT_CENTER: Readonly<Record<string, boolean>> = {
  no: true,
  fySeq: true,
  projDate: true,
  orderDate: true,
  times: true,
  score: true,
  jobs: true,
};

export type ReportTableThemeKey = 'orange' | 'green';

interface ReportTableThemeTokens {
  font: string;
  headBg: string;
  headTx: string;
  headSizePt: number;
  bodyTx: string;
  bodySizePt: number;
  rowBg: string;
  zebraBg: string;
  sumBg: string;
  sumTx: string;
  groupBg: string;
  groupTx: string;
  line: string;
  accent: string;
}

const REPORT_TABLE_THEMES: Record<ReportTableThemeKey, ReportTableThemeTokens> = {
  orange: {
    font: "'Sarabun', 'TH SarabunPSK', sans-serif",
    headBg: '#C2410C',
    headTx: '#FFFFFF',
    headSizePt: 11,
    bodyTx: '#1F2937',
    bodySizePt: 10.5,
    rowBg: '#FFFFFF',
    zebraBg: '#FFF8F2',
    sumBg: '#FFEDD5',
    sumTx: '#7C2D12',
    groupBg: '#FED7AA',
    groupTx: '#7C2D12',
    line: '#E6C2A8',
    accent: '#C2410C',
  },
  green: {
    font: "'Sarabun', 'TH SarabunPSK', sans-serif",
    headBg: '#007B3E',
    headTx: '#FFFFFF',
    headSizePt: 11,
    bodyTx: '#1F2937',
    bodySizePt: 10.5,
    rowBg: '#FFFFFF',
    zebraBg: '#F2F8F4',
    sumBg: '#E3F1E8',
    sumTx: '#0B3D22',
    groupBg: '#DCEBE2',
    groupTx: '#064E2B',
    line: '#A8BDB0',
    accent: '#007B3E',
  },
};

export function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cloneCols(cols: ReadonlyArray<ReportColumnConfig>): ReportColumnConfig[] {
  return cols.map((c) => ({ ...c }));
}

/**
 * Parses report column configuration from either:
 *  - JSON array of `ReportColumnConfig` (`[{ key, label, width, enabled }]`)
 *  - JSON array of column keys (`["no", "fullName", ...]`)
 *  - Legacy pipe-delimited string (`"no|fullName|position|..."`)
 */
export function parseReportCols(
  jsonStr: string | null | undefined,
  fallback: ReadonlyArray<ReportColumnConfig>
): ReportColumnConfig[] {
  const raw = String(jsonStr ?? '').trim();
  if (!raw) return cloneCols(fallback);

  const byKey = new Map<string, ReportColumnConfig>();
  for (const col of fallback) {
    byKey.set(col.key, col);
  }

  const fromKeyList = (keys: string[]): ReportColumnConfig[] => {
    const picked = new Set<string>();
    const out: ReportColumnConfig[] = [];
    for (const rawKey of keys) {
      const k = String(rawKey || '').trim();
      const base = byKey.get(k);
      if (base && !picked.has(k)) {
        picked.add(k);
        out.push({ ...base, enabled: true });
      }
    }
    for (const col of fallback) {
      if (!picked.has(col.key)) {
        out.push({ ...col, enabled: false });
      }
    }
    return out.some((c) => c.enabled) ? out : cloneCols(fallback);
  };

  if (raw.startsWith('[')) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        if (parsed.every((item) => typeof item === 'string')) {
          return fromKeyList(parsed as string[]);
        }

        const out: ReportColumnConfig[] = [];
        const seen = new Set<string>();
        for (const item of parsed) {
          if (!item || typeof item !== 'object') continue;
          const rec = item as Record<string, unknown>;
          const key = String(rec.key ?? rec.k ?? '').trim();
          if (!key || seen.has(key)) continue;
          const base = byKey.get(key);
          if (!base) continue;
          const label = String(rec.label ?? rec.t ?? base.label).trim() || base.label;
          const widthNum = Number(rec.width ?? rec.w ?? base.width);
          const width = Number.isFinite(widthNum) && widthNum > 0 ? widthNum : base.width;
          const enabled =
            typeof rec.enabled === 'boolean'
              ? rec.enabled
              : typeof rec.def === 'boolean'
                ? rec.def
                : base.enabled;
          seen.add(key);
          out.push({ key, label, width, enabled });
        }

        for (const col of fallback) {
          if (!seen.has(col.key)) {
            out.push({ ...col, enabled: false });
          }
        }

        if (out.some((c) => c.enabled)) {
          return out;
        }
      }
    } catch {
      // Fall through to pipe-delimited parsing
    }
  }

  if (raw.includes('|') || byKey.has(raw)) {
    const keys = raw
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);
    if (keys.length > 0) {
      return fromKeyList(keys);
    }
  }

  return cloneCols(fallback);
}

function resolveEnabledCols(
  columns: ReadonlyArray<ReportColumnConfig> | undefined,
  fallback: ReadonlyArray<ReportColumnConfig>
): ReportColumnConfig[] {
  const source = columns && columns.length > 0 ? columns : fallback;
  const enabled = source.filter((c) => c.enabled);
  if (enabled.length > 0) return enabled;
  const fallbackEnabled = fallback.filter((c) => c.enabled);
  return fallbackEnabled.length > 0 ? cloneCols(fallbackEnabled) : cloneCols(fallback);
}

function computeColWidthPercents(cols: ReadonlyArray<ReportColumnConfig>): number[] {
  const weights = cols.map((c) => Math.max(4, Number(c.width) || 10));
  const sum = weights.reduce((acc, w) => acc + w, 0) || 1;
  return weights.map((w) => Math.round((w / sum) * 1000) / 10);
}

function formatWorkTypeLabel(workType: string, workTypeOther?: string): string {
  const w = normWorkType(workType);
  if (!w) return '-';
  const other = String(workTypeOther ?? '').trim();
  return w === WORK_OTHER && other ? `${WORK_OTHER} (${other})` : w;
}

function buildBaseReportCss(theme: ReportTableThemeTokens): string {
  return `
    @import url('https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700;800&display=swap');
    @page {
      size: A4 portrait;
      margin: 14mm 12mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #FFFFFF;
      color: ${theme.bodyTx};
      font-family: ${theme.font};
      font-size: ${theme.bodySizePt}pt;
      line-height: 1.4;
    }
    .page-wrap {
      width: 100%;
      max-width: 190mm;
      margin: 0 auto;
      padding: 4mm 2mm;
    }
    .doc-header {
      display: flex;
      align-items: center;
      gap: 12px;
      padding-bottom: 10px;
      margin-bottom: 12px;
      border-bottom: 2px solid ${theme.headBg};
    }
    .doc-logo {
      width: 48px;
      height: 48px;
      object-fit: contain;
      flex-shrink: 0;
    }
    .doc-head-main {
      flex: 1;
      min-width: 0;
    }
    .doc-org {
      font-size: 11pt;
      font-weight: 700;
      color: ${theme.accent};
      margin: 0;
    }
    .doc-sys {
      font-size: 9.5pt;
      color: #475569;
      margin: 1px 0 0;
    }
    .doc-title {
      font-size: 14pt;
      font-weight: 800;
      color: #0F172A;
      margin: 4px 0 0;
      line-height: 1.25;
    }
    .doc-meta-right {
      text-align: right;
      font-size: 9pt;
      color: #475569;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .doc-meta-right strong {
      color: ${theme.accent};
      display: block;
      font-size: 10pt;
    }
    .meta-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px 14px;
      background: ${theme.zebraBg};
      border: 1px solid ${theme.line};
      border-radius: 6px;
      padding: 8px 12px;
      margin-bottom: 12px;
      font-size: 10pt;
    }
    .meta-item {
      display: flex;
      gap: 6px;
      min-width: 0;
    }
    .meta-label {
      font-weight: 700;
      color: ${theme.sumTx};
      white-space: nowrap;
    }
    .meta-value {
      color: ${theme.bodyTx};
      word-break: break-word;
    }
    .kpi-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 12px;
    }
    .kpi-pill {
      background: ${theme.sumBg};
      color: ${theme.sumTx};
      border: 1px solid ${theme.line};
      border-radius: 999px;
      padding: 3px 11px;
      font-size: 9.5pt;
      font-weight: 700;
    }
    table.rpt-tbl {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      font-size: ${theme.bodySizePt}pt;
    }
    table.rpt-tbl thead {
      display: table-header-group;
    }
    table.rpt-tbl tr {
      page-break-inside: avoid;
      break-inside: avoid;
    }
    table.rpt-tbl th {
      background: ${theme.headBg};
      color: ${theme.headTx};
      font-size: ${theme.headSizePt}pt;
      font-weight: 700;
      text-align: center;
      padding: 5.5px 6px;
      border: 0.8pt solid ${theme.line};
      vertical-align: middle;
      word-wrap: break-word;
    }
    table.rpt-tbl td {
      padding: 4.5px 6px;
      border: 0.8pt solid ${theme.line};
      vertical-align: top;
      word-wrap: break-word;
      overflow-wrap: break-word;
      line-height: 1.25;
      color: ${theme.bodyTx};
      background: ${theme.rowBg};
    }
    table.rpt-tbl tbody tr.zebra td {
      background: ${theme.zebraBg};
    }
    table.rpt-tbl tbody tr.grp-row td {
      background: ${theme.groupBg};
      color: ${theme.groupTx};
      font-weight: 700;
      text-align: left;
      padding: 5px 8px;
    }
    table.rpt-tbl tbody tr.sum-row td {
      background: ${theme.sumBg};
      color: ${theme.sumTx};
      font-weight: 700;
    }
    .ta-c {
      text-align: center !important;
    }
    .ta-l {
      text-align: left !important;
    }
    .out-tag {
      display: inline-block;
      margin-left: 4px;
      padding: 0 5px;
      border-radius: 4px;
      font-size: 8.5pt;
      font-weight: 700;
      background: #FEE2E2;
      color: #B91C1C;
    }
    .doc-footer {
      margin-top: 14px;
      padding-top: 6px;
      border-top: 1px solid ${theme.line};
      display: flex;
      justify-content: space-between;
      font-size: 8.5pt;
      color: #64748B;
    }
  `;
}

export interface OverviewReportGroup {
  key: string;
  office: string;
  department: string;
  division?: string;
  rows: ReadonlyArray<ScoredPersonnelRow>;
}

export interface OverviewReportHtmlInput {
  groups: ReadonlyArray<OverviewReportGroup>;
  fy: string | number;
  conditionText?: string;
  columns?: ReadonlyArray<ReportColumnConfig>;
  systemName?: string;
  orgName?: string;
  orgSub?: string;
  logoUrl?: string;
  theme?: ReportTableThemeKey;
  printedAt?: Date | string;
  includeGroupHeaders?: boolean;
}

export function buildOverviewReportHtml(input: OverviewReportHtmlInput): string {
  const theme = REPORT_TABLE_THEMES[input.theme ?? 'orange'];
  const cols = resolveEnabledCols(input.columns, DEFAULT_OVERVIEW_COLS);
  const widths = computeColWidthPercents(cols);
  const printedLabel = formatThaiDateFull(input.printedAt ?? new Date());
  const fyText = fyLabel(input.fy);
  const fyRange = fyRangeText(input.fy);

  let totalHeads = 0;
  let totalJobs = 0;
  let totalScore = 0;
  for (const grp of input.groups) {
    for (const p of grp.rows) {
      totalHeads += 1;
      totalJobs += Number(p.jobs || 0);
      totalScore += Number(p.score || 0);
    }
  }
  const avgScore = totalHeads > 0 ? Math.round((totalScore / totalHeads) * 10) / 10 : 0;

  const colgroupHtml = widths.map((w) => `<col style="width:${w}%">`).join('');
  const theadHtml = cols.map((c) => `<th>${escapeHtml(c.label)}</th>`).join('');

  const bodyRows: string[] = [];
  let seq = 0;
  const showGroupBanners = input.includeGroupHeaders !== false && input.groups.length > 0;

  for (const grp of input.groups) {
    if (grp.rows.length === 0) continue;

    if (showGroupBanners) {
      const grpLabel = [grp.office, grp.department, grp.division].filter(Boolean).join(' › ');
      const grpScore = grp.rows.reduce((s, r) => s + Number(r.score || 0), 0);
      bodyRows.push(
        `<tr class="grp-row"><td colspan="${cols.length}">${escapeHtml(grpLabel)} (${grp.rows.length} คน · รวม ${grpScore.toLocaleString('th-TH')} คะแนน)</td></tr>`
      );
    }

    grp.rows.forEach((p, idxInGrp) => {
      seq += 1;
      const isZebra = idxInGrp % 2 === 1;
      const tds = cols
        .map((c) => {
          const alignCls = RPT_CENTER[c.key] ? 'ta-c' : 'ta-l';
          let cellHtml = '-';
          switch (c.key) {
            case 'no':
              cellHtml = escapeHtml(seq);
              break;
            case 'fullName': {
              const outBadge =
                p.isOut || isOutStatus(p.status_name)
                  ? `<span class="out-tag">${escapeHtml(nv(p.status_name) || 'พ้นสภาพ')}</span>`
                  : '';
              cellHtml = `${escapeHtml(formatFullName(p) || '-')}${outBadge}`;
              break;
            }
            case 'position':
              cellHtml = escapeHtml(nvJoin([p.position_name, p.position_level_name], ' ') || '-');
              break;
            case 'posType':
              cellHtml = escapeHtml(nv(p.position_type_name) || nv(p.employment_type_name) || '-');
              break;
            case 'unit':
              cellHtml = escapeHtml(
                nvJoin([p.office_name, p.department_name, p.division_name], ' › ') || '-'
              );
              break;
            case 'jobs':
              cellHtml = escapeHtml(Number(p.jobs || 0).toLocaleString('th-TH'));
              break;
            case 'score':
              cellHtml = escapeHtml(Number(p.score || 0).toLocaleString('th-TH'));
              break;
            default:
              cellHtml = '-';
          }
          return `<td class="${alignCls}">${cellHtml}</td>`;
        })
        .join('');
      bodyRows.push(`<tr${isZebra ? ' class="zebra"' : ''}>${tds}</tr>`);
    });
  }

  if (totalHeads === 0) {
    bodyRows.push(
      `<tr><td colspan="${cols.length}" class="ta-c" style="padding:18px;color:#64748B">ไม่พบข้อมูลตามเงื่อนไขที่กำหนด</td></tr>`
    );
  } else {
    const sumTds = cols
      .map((c) => {
        const alignCls = RPT_CENTER[c.key] ? 'ta-c' : 'ta-l';
        let txt = '';
        if (c.key === 'fullName') txt = `รวมทั้งสิ้น ${totalHeads.toLocaleString('th-TH')} คน`;
        else if (c.key === 'jobs') txt = totalJobs.toLocaleString('th-TH');
        else if (c.key === 'score') txt = totalScore.toLocaleString('th-TH');
        else if (c.key === 'no') txt = 'รวม';
        return `<td class="${alignCls}">${escapeHtml(txt)}</td>`;
      })
      .join('');
    bodyRows.push(`<tr class="sum-row">${sumTds}</tr>`);
  }

  const safeLogo =
    input.logoUrl && /^https?:\/\//i.test(input.logoUrl)
      ? `<img class="doc-logo" src="${escapeHtml(input.logoUrl)}" alt="logo" />`
      : '';

  return `<!doctype html>
<html lang="th">
<head>
  <meta charset="utf-8" />
  <title>รายงานภาพรวมการแต่งตั้งคณะกรรมการ (${escapeHtml(fyText)})</title>
  <style>${buildBaseReportCss(theme)}</style>
</head>
<body>
  <div class="page-wrap">
    <div class="doc-header">
      ${safeLogo}
      <div class="doc-head-main">
        <p class="doc-org">${escapeHtml(input.orgName || 'สำนักเทศกิจ กรุงเทพมหานคร')}</p>
        ${input.orgSub ? `<p class="doc-sys">${escapeHtml(input.orgSub)}</p>` : ''}
        <p class="doc-sys">${escapeHtml(input.systemName || 'ระบบบริหารจัดการรายชื่อคณะกรรมการ')}</p>
        <h1 class="doc-title">รายงานภาพรวมการแต่งตั้งคณะกรรมการ</h1>
      </div>
      <div class="doc-meta-right">
        <strong>${escapeHtml(fyText)}</strong>
        <div>${escapeHtml(fyRange)}</div>
        <div>พิมพ์เมื่อ ${escapeHtml(printedLabel)}</div>
      </div>
    </div>

    <div class="meta-grid">
      <div class="meta-item">
        <span class="meta-label">เงื่อนไขการกรอง :</span>
        <span class="meta-value">${escapeHtml(input.conditionText || 'ทั้งหมด')}</span>
      </div>
      <div class="meta-item">
        <span class="meta-label">ช่วงข้อมูล :</span>
        <span class="meta-value">${escapeHtml(fyText)} (${escapeHtml(fyRange)})</span>
      </div>
    </div>

    <div class="kpi-strip">
      <span class="kpi-pill">จำนวนบุคลากร : ${totalHeads.toLocaleString('th-TH')} คน</span>
      <span class="kpi-pill">จำนวนแต่งตั้งรวม : ${totalJobs.toLocaleString('th-TH')} ครั้ง</span>
      <span class="kpi-pill">คะแนนรวม : ${totalScore.toLocaleString('th-TH')} คะแนน</span>
      <span class="kpi-pill">เฉลี่ย : ${avgScore.toLocaleString('th-TH')} คะแนน/คน</span>
    </div>

    <table class="rpt-tbl">
      <colgroup>${colgroupHtml}</colgroup>
      <thead><tr>${theadHtml}</tr></thead>
      <tbody>${bodyRows.join('')}</tbody>
    </table>

    <div class="doc-footer">
      <span>${escapeHtml(input.systemName || 'ระบบบริหารจัดการรายชื่อคณะกรรมการ')}</span>
      <span>พิมพ์เมื่อ ${escapeHtml(printedLabel)}</span>
    </div>
  </div>
</body>
</html>`;
}

export interface PersonReportHtmlInput {
  person: ScoredPersonnelRow;
  items?: ReadonlyArray<PersonAppointmentItem>;
  tagsByProjectId?: Readonly<Record<string, ReadonlyArray<string>>>;
  fy: string | number;
  columns?: ReadonlyArray<ReportColumnConfig>;
  systemName?: string;
  orgName?: string;
  orgSub?: string;
  logoUrl?: string;
  theme?: ReportTableThemeKey;
  printedAt?: Date | string;
}

/**
 * Builds A4 printable HTML for an individual person's appointment report.
 * History rows are strictly sorted ASCENDING (old -> new): `projDate ASC, seq ASC`
 * matching `Report.js:923-927`.
 */
export function buildPersonReportHtml(input: PersonReportHtmlInput): string {
  const theme = REPORT_TABLE_THEMES[input.theme ?? 'orange'];
  const cols = resolveEnabledCols(input.columns, DEFAULT_PERSON_COLS);
  const widths = computeColWidthPercents(cols);
  const printedLabel = formatThaiDateFull(input.printedAt ?? new Date());
  const fyText = fyLabel(input.fy);
  const fyRange = fyRangeText(input.fy);

  const rawItems = input.items ?? input.person.history ?? [];
  // Strictly ASCENDING (old -> new): proj_date ASC, projectSeq ASC
  const sortedItems = [...rawItems].sort((a, b) => {
    const da = String(a.projDate || '');
    const db = String(b.projDate || '');
    if (da !== db) return da.localeCompare(db);
    return Number(a.seq || 0) - Number(b.seq || 0);
  });

  const totalScore = sortedItems.reduce((s, it) => s + Number(it.score || 0), 0);
  const totalTimes = sortedItems.reduce((s, it) => s + Number(it.times || 0), 0);

  const colgroupHtml = widths.map((w) => `<col style="width:${w}%">`).join('');
  const theadHtml = cols.map((c) => `<th>${escapeHtml(c.label)}</th>`).join('');

  const bodyRows: string[] = [];

  sortedItems.forEach((it, idx) => {
    const isZebra = idx % 2 === 1;
    const tds = cols
      .map((c) => {
        const alignCls = RPT_CENTER[c.key] ? 'ta-c' : 'ta-l';
        let txt = '-';
        switch (c.key) {
          case 'no':
            txt = String(idx + 1);
            break;
          case 'fySeq':
            txt = it.seqLabel || '-';
            break;
          case 'projDate':
            txt = formatThaiDateShort(it.projDate);
            break;
          case 'projectName':
            txt = it.projectName || '-';
            break;
          case 'workType':
            txt = formatWorkTypeLabel(it.workType, it.workTypeOther);
            break;
          case 'ctype':
            txt = it.ctypeDisplay || normalizeCommitteeDisplayName(it.ctype, it.ctypeOther);
            break;
          case 'tags': {
            const tags = input.tagsByProjectId?.[it.projectId] ?? [];
            txt = tags.length > 0 ? tags.join(', ') : '-';
            break;
          }
          case 'times':
            txt = String(it.times ?? 0);
            break;
          case 'score':
            txt = String(it.score ?? 0);
            break;
          case 'orderNo':
            txt = nv(it.orderNo) || '-';
            break;
          case 'orderDate':
            txt = formatThaiDateShort(it.orderDate);
            break;
          default:
            txt = '-';
        }
        return `<td class="${alignCls}">${escapeHtml(txt)}</td>`;
      })
      .join('');
    bodyRows.push(`<tr${isZebra ? ' class="zebra"' : ''}>${tds}</tr>`);
  });

  if (sortedItems.length === 0) {
    bodyRows.push(
      `<tr><td colspan="${cols.length}" class="ta-c" style="padding:18px;color:#64748B">ไม่พบประวัติการได้รับแต่งตั้งใน${escapeHtml(fyText)}</td></tr>`
    );
  } else {
    const sumTds = cols
      .map((c) => {
        const alignCls = RPT_CENTER[c.key] ? 'ta-c' : 'ta-l';
        let txt = '';
        if (c.key === 'projectName') {
          txt = `รวมทั้งสิ้น ${sortedItems.length.toLocaleString('th-TH')} รายการ`;
        } else if (c.key === 'times') {
          txt = totalTimes.toLocaleString('th-TH');
        } else if (c.key === 'score') {
          txt = totalScore.toLocaleString('th-TH');
        } else if (c.key === 'no') {
          txt = 'รวม';
        }
        return `<td class="${alignCls}">${escapeHtml(txt)}</td>`;
      })
      .join('');
    bodyRows.push(`<tr class="sum-row">${sumTds}</tr>`);
  }

  const fullName = formatFullName(input.person) || '-';
  const posText = nvJoin([input.person.position_name, input.person.position_level_name], ' ') || '-';
  const posTypeText =
    nv(input.person.position_type_name) || nv(input.person.employment_type_name) || '-';
  const unitText =
    nvJoin(
      [input.person.office_name, input.person.department_name, input.person.division_name],
      ' / '
    ) || '-';

  const safeLogo =
    input.logoUrl && /^https?:\/\//i.test(input.logoUrl)
      ? `<img class="doc-logo" src="${escapeHtml(input.logoUrl)}" alt="logo" />`
      : '';

  return `<!doctype html>
<html lang="th">
<head>
  <meta charset="utf-8" />
  <title>รายงานรายบุคคล_${escapeHtml(fullName)} (${escapeHtml(fyText)})</title>
  <style>${buildBaseReportCss(theme)}</style>
</head>
<body>
  <div class="page-wrap">
    <div class="doc-header">
      ${safeLogo}
      <div class="doc-head-main">
        <p class="doc-org">${escapeHtml(input.orgName || 'สำนักเทศกิจ กรุงเทพมหานคร')}</p>
        ${input.orgSub ? `<p class="doc-sys">${escapeHtml(input.orgSub)}</p>` : ''}
        <p class="doc-sys">${escapeHtml(input.systemName || 'ระบบบริหารจัดการรายชื่อคณะกรรมการ')}</p>
        <h1 class="doc-title">รายงานประวัติการได้รับแต่งตั้งเป็นคณะกรรมการ (รายบุคคล)</h1>
      </div>
      <div class="doc-meta-right">
        <strong>${escapeHtml(fyText)}</strong>
        <div>${escapeHtml(fyRange)}</div>
        <div>พิมพ์เมื่อ ${escapeHtml(printedLabel)}</div>
      </div>
    </div>

    <div class="meta-grid">
      <div class="meta-item">
        <span class="meta-label">ชื่อ-นามสกุล :</span>
        <span class="meta-value"><strong>${escapeHtml(fullName)}</strong></span>
      </div>
      <div class="meta-item">
        <span class="meta-label">ตำแหน่ง / ระดับ :</span>
        <span class="meta-value">${escapeHtml(posText)}</span>
      </div>
      <div class="meta-item">
        <span class="meta-label">ประเภทบุคลากร :</span>
        <span class="meta-value">${escapeHtml(posTypeText)}</span>
      </div>
      <div class="meta-item">
        <span class="meta-label">สังกัด :</span>
        <span class="meta-value">${escapeHtml(unitText)}</span>
      </div>
    </div>

    <div class="kpi-strip">
      <span class="kpi-pill">จำนวนได้รับแต่งตั้ง : ${sortedItems.length.toLocaleString('th-TH')} ครั้ง</span>
      <span class="kpi-pill">คะแนนสะสมรวม : ${totalScore.toLocaleString('th-TH')} คะแนน</span>
    </div>

    <table class="rpt-tbl">
      <colgroup>${colgroupHtml}</colgroup>
      <thead><tr>${theadHtml}</tr></thead>
      <tbody>${bodyRows.join('')}</tbody>
    </table>

    <div class="doc-footer">
      <span>${escapeHtml(input.systemName || 'ระบบบริหารจัดการรายชื่อคณะกรรมการ')}</span>
      <span>พิมพ์เมื่อ ${escapeHtml(printedLabel)}</span>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Popup-blocker-safe A4 HTML print helper using a hidden `<iframe>` + `afterprint` cleanup.
 */
export function printHtmlViaHiddenIframe(html: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined' || typeof window === 'undefined') {
      reject(new Error('ไม่สามารถสั่งพิมพ์นอกสภาพแวดล้อมเบราว์เซอร์ได้'));
      return;
    }

    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';

    let cleaned = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      try {
        iframe.remove();
      } catch {
        // ignore removal errors
      }
    };

    const triggerPrint = () => {
      const win = iframe.contentWindow;
      if (!win) {
        cleanup();
        reject(new Error('ไม่สามารถเปิดหน้าต่างพิมพ์เอกสารได้'));
        return;
      }

      const handleAfterPrint = () => {
        win.removeEventListener('afterprint', handleAfterPrint);
        cleanup();
      };
      win.addEventListener('afterprint', handleAfterPrint);
      fallbackTimer = setTimeout(cleanup, 60_000);

      const doPrint = () => {
        try {
          win.focus();
          win.print();
          resolve();
        } catch (err) {
          cleanup();
          reject(err instanceof Error ? err : new Error('สั่งพิมพ์เอกสารไม่สำเร็จ'));
        }
      };

      const fonts = (win.document as Document & { fonts?: { ready?: Promise<unknown> } }).fonts;
      if (fonts?.ready) {
        Promise.race([fonts.ready, new Promise((r) => setTimeout(r, 900))])
          .then(doPrint)
          .catch(doPrint);
      } else {
        setTimeout(doPrint, 120);
      }
    };

    let triggered = false;
    const runOnce = () => {
      if (triggered) return;
      triggered = true;
      triggerPrint();
    };

    // Append BEFORE attaching onload so synchronous about:blank load never triggers a blank/double print
    document.body.appendChild(iframe);

    try {
      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (doc) {
        iframe.onload = runOnce;
        doc.open();
        doc.write(html);
        doc.close();
        if (doc.readyState === 'complete') {
          setTimeout(runOnce, 50);
        }
      } else {
        iframe.onload = runOnce;
        iframe.srcdoc = html;
      }
    } catch {
      iframe.onload = runOnce;
      iframe.srcdoc = html;
    }
  });
}

export interface GasTemplateExportParams {
  gasBridgeUrl: string;
  templateIdOrUrl: string;
  kind: 'overview' | 'person';
  payload: Record<string, unknown>;
}

export interface GasTemplateExportResult {
  ok: boolean;
  name: string;
  mime: string;
  data?: string;
  url?: string;
  size?: number;
}

/**
 * Optional Google Apps Script Google Docs Template PDF bridge.
 * Used only when `gasBridgeUrl` and `docTplOverview` / `docTplPerson` are configured.
 */
export async function exportViaGasTemplate(
  params: GasTemplateExportParams
): Promise<GasTemplateExportResult> {
  const bridgeUrl = String(params.gasBridgeUrl || '').trim();
  if (!bridgeUrl || !isValidGasExecUrl(bridgeUrl)) {
    throw new Error('ยังไม่ได้ตั้งค่าลิงก์ Google Apps Script Web App (/exec) ที่ถูกต้อง');
  }

  const templateId = extractGoogleDriveId(params.templateIdOrUrl);
  if (!templateId) {
    throw new Error('ยังไม่ได้ตั้งค่า Google Docs Template ID/URL ที่ถูกต้อง');
  }

  let res: Response;
  try {
    res = await fetch(bridgeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'makePdf',
        kind: params.kind,
        templateId,
        payload: params.payload,
      }),
    });
  } catch (err) {
    throw new Error(formatDriveBridgeFetchError(err));
  }

  const text = await res.text().catch(() => '');
  let json: Record<string, unknown> | null = null;
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    json = null;
  }

  if (!res.ok || !json || (json.ok !== true && json.success !== true)) {
    throw new Error(
      String(
        json?.error ||
          json?.message ||
          `ไม่สามารถสร้างรายงาน PDF ผ่าน Google Docs Template ได้ (${res.status})`
      )
    );
  }

  return {
    ok: true,
    name: String(json.name || `report_${params.kind}.pdf`),
    mime: String(json.mime || 'application/pdf'),
    data: typeof json.data === 'string' ? json.data : undefined,
    url: typeof json.url === 'string' ? json.url : undefined,
    size: Number.isFinite(Number(json.size)) ? Number(json.size) : undefined,
  };
}
