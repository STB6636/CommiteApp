import { describe, expect, it } from 'vitest';
import type {
  PersonAppointmentItem,
  ScoredPersonnelRow,
} from '@/services/personnelScoreService';
import {
  DEFAULT_OVERVIEW_COLS,
  DEFAULT_PERSON_COLS,
  buildOverviewReportHtml,
  buildPersonReportHtml,
  escapeHtml,
  parseReportCols,
} from '@/services/reportPdfService';
import { formatPositionDisplay } from '@/utils/formatters';

function makePerson(overrides: Partial<ScoredPersonnelRow> = {}): ScoredPersonnelRow {
  return {
    id: 'p-1',
    prefix_name: 'นาย',
    first_name: 'สมชาย',
    last_name: 'ใจดี',
    full_name: 'นายสมชาย ใจดี',
    position_name: 'เจ้าพนักงานเทศกิจ',
    position_level_name: 'ชำนาญงาน',
    position_type_name: 'ข้าราชการ',
    employment_type_name: 'ข้าราชการกรุงเทพมหานครสามัญ',
    bureau_id: 'b-1',
    bureau_name: 'สำนักเทศกิจ',
    office_id: 'o-1',
    office_name: 'สำนักงานตรวจและบังคับการ',
    department_id: 'd-1',
    department_name: 'ฝ่ายตรวจการ',
    division_id: 'div-1',
    division_name: 'กลุ่มงานตรวจการ 1',
    status_name: 'ปฏิบัติงาน',
    score: 2.5,
    jobs: 2,
    projectCount: 2,
    byType: {},
    lastServe: null,
    isLocked: false,
    isOut: false,
    history: [],
    ...overrides,
  };
}

function makeAppointment(overrides: Partial<PersonAppointmentItem> = {}): PersonAppointmentItem {
  return {
    memberId: 'm-1',
    committeeId: 'com-1',
    projectId: 'proj-1',
    seq: 1,
    fy: 2569,
    fySeq: 1,
    seqLabel: '2569/1',
    projDate: '2025-11-15',
    projectName: 'โครงการจัดซื้อวิทยุสื่อสาร',
    workType: 'การจัดซื้อ',
    workTypeOther: '',
    ctype: 'กรรมการตรวจรับพัสดุ',
    ctypeOther: '',
    ctypeDisplay: 'ตรวจรับพัสดุ',
    times: 1,
    score: 1,
    orderNo: 'คำสั่ง 10/2569',
    orderDate: '2025-11-16',
    fileId: '',
    fileUrl: '',
    colorIdx: 0,
    ...overrides,
  };
}

describe('Phase 6: reportPdfService (parseReportCols, A4 HTML builders & XSS safety)', () => {
  it('escapeHtml neutralizes HTML tags and quotes', () => {
    expect(escapeHtml('<script>alert("xss")</script>')).toBe(
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'
    );
    expect(escapeHtml("A & B's")).toBe('A &amp; B&#39;s');
  });

  it('parseReportCols falls back to defaults on invalid JSON and filters unknown keys', () => {
    expect(parseReportCols(undefined, DEFAULT_OVERVIEW_COLS)).toEqual(DEFAULT_OVERVIEW_COLS);
    expect(parseReportCols('{bad-json', DEFAULT_OVERVIEW_COLS)).toEqual(DEFAULT_OVERVIEW_COLS);

    const parsed = parseReportCols(
      JSON.stringify([
        { key: 'no', label: 'ลำดับ', width: 8, enabled: true },
        { key: 'unknown_injected_key', label: 'Bad', width: 20, enabled: true },
        { key: 'fullName', label: 'ชื่อเต็ม', width: 30, enabled: true },
      ]),
      DEFAULT_OVERVIEW_COLS
    );

    expect(parsed.some((c) => c.key === 'unknown_injected_key')).toBe(false);
    expect(parsed.find((c) => c.key === 'no')?.label).toBe('ลำดับ');
    expect(parsed.find((c) => c.key === 'fullName')?.width).toBe(30);
    // Missing default keys are appended so layout setup never loses columns
    expect(parsed.length).toBe(DEFAULT_OVERVIEW_COLS.length);
  });

  it('buildOverviewReportHtml renders orange/green themes, group headers, totals, and escapes XSS', () => {
    const p1 = makePerson({
      id: 'p-1',
      first_name: '<img src=x onerror=alert(1)>สมชาย',
      full_name: 'นาย<img src=x onerror=alert(1)>สมชาย ใจดี',
      jobs: 3,
      score: 4.5,
    });
    const p2 = makePerson({
      id: 'p-2',
      first_name: 'สมหญิง',
      last_name: 'รักงาน',
      full_name: 'นางสาวสมหญิง รักงาน',
      jobs: 1,
      score: 1,
    });

    const htmlOrange = buildOverviewReportHtml({
      groups: [
        {
          key: 'g-1',
          office: 'สำนักงานตรวจและบังคับการ',
          department: 'ฝ่ายตรวจการ',
          rows: [p1, p2],
        },
      ],
      fy: 2569,
      theme: 'orange',
      orgName: 'สำนักเทศกิจ',
      printedAt: '2026-01-15',
    });

    expect(htmlOrange).toContain('#637545');
    expect(htmlOrange).toContain('สำนักงานตรวจและบังคับการ');
    expect(htmlOrange).toContain('&lt;img src=x onerror=alert(1)&gt;สมชาย');
    expect(htmlOrange).not.toContain('<img src=x onerror=alert(1)>');
    expect(htmlOrange).toContain('5.5'); // total score 4.5 + 1

    const htmlGreen = buildOverviewReportHtml({
      groups: [
        {
          key: 'g-1',
          office: 'สำนักงานตรวจและบังคับการ',
          department: 'ฝ่ายตรวจการ',
          rows: [p2],
        },
      ],
      fy: 'all',
      theme: 'green',
      printedAt: '2026-01-15',
    });

    expect(htmlGreen).toContain('#007B3E');
  });

  it('buildPersonReportHtml sorts history ASCENDING (old -> new) by projDate then seq', () => {
    const newer = makeAppointment({
      memberId: 'm-new',
      projectId: 'proj-new',
      projectName: 'โครงการใหม่กว่า',
      projDate: '2026-03-10',
      seq: 5,
      fySeq: 5,
      times: 2,
      score: 2,
    });
    const older = makeAppointment({
      memberId: 'm-old',
      projectId: 'proj-old',
      projectName: 'โครงการเก่ากว่า',
      projDate: '2025-10-05',
      seq: 1,
      fySeq: 1,
      times: 1,
      score: 1.5,
    });

    const html = buildPersonReportHtml({
      person: makePerson({ history: [newer, older], jobs: 2, score: 3.5 }),
      fy: 2569,
      columns: DEFAULT_PERSON_COLS,
      printedAt: '2026-04-01',
    });

    const idxOld = html.indexOf('โครงการเก่ากว่า');
    const idxNew = html.indexOf('โครงการใหม่กว่า');
    expect(idxOld).toBeGreaterThan(-1);
    expect(idxNew).toBeGreaterThan(-1);
    expect(idxOld).toBeLessThan(idxNew);
    expect(html).toContain('3.5');
    expect(html).toContain('ตำแหน่ง :');
    expect(html).toContain('เจ้าพนักงานเทศกิจชำนาญงาน');
  });

  it('formatPositionDisplay concatenates position + level without space and handles empty/placeholder values', () => {
    expect(formatPositionDisplay('เจ้าพนักงานเทศกิจ', 'ปฏิบัติการ')).toBe(
      'เจ้าพนักงานเทศกิจปฏิบัติการ'
    );
    expect(formatPositionDisplay('นักวิชาการคอมพิวเตอร์', 'ชำนาญการ')).toBe(
      'นักวิชาการคอมพิวเตอร์ชำนาญการ'
    );
    expect(formatPositionDisplay('เจ้าพนักงานเทศกิจ', '-')).toBe('เจ้าพนักงานเทศกิจ');
    expect(formatPositionDisplay('เจ้าพนักงานเทศกิจ', 'ไม่มีระดับ')).toBe('เจ้าพนักงานเทศกิจ');
    expect(formatPositionDisplay('', 'ชำนาญการ')).toBe('ชำนาญการ');
    expect(formatPositionDisplay('-', null)).toBe('-');
    expect(formatPositionDisplay(undefined, undefined)).toBe('-');

    const posCol = DEFAULT_OVERVIEW_COLS.find((c) => c.key === 'position');
    expect(posCol?.label).toBe('ตำแหน่ง');
  });
});
