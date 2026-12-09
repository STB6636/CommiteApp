import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  OUT_STATUS,
  buildLastServeMap,
  isAllowedTorInspectPair,
  isInspectionCommittee,
  isOutStatus,
  isTorOrPriceCommittee,
  validateProjectRules,
} from '@/utils/committeeRules';
import { computePersonnelScores } from '@/services/personnelScoreService';
import { commiteService } from '@/services/commiteService';
import { portalDirectoryService } from '@/services/portalDirectoryService';
import {
  MAX_LOGO_IMAGE_BYTES,
  MAX_ORDER_PDF_BYTES,
  driveBridgeService,
  extractGoogleDriveId,
  isValidGasExecUrl,
  testDriveBridgeConnection,
  validateLogoImageFile,
  validateOrderPdfFile,
} from '@/services/driveBridgeService';
import { supabase } from '@/lib/supabaseClient';
import type {
  CommiteMember,
  CommitePersonnelPoolRow,
  CommiteProject,
} from '@/types/commite.types';

function makeProject(
  id: string,
  seq: number,
  fy: number,
  fySeq: number,
  committees: Array<{
    id: string;
    group_key: 'ก' | 'ข' | 'ค' | 'ง';
    ctype: string;
    ctype_other?: string;
    times?: 1 | 3 | 6 | 12;
  }> = []
): CommiteProject {
  return {
    id,
    seq,
    fy_seq: fySeq,
    name: `โครงการ ${id}`,
    detail: '',
    work_type: 'การจัดซื้อ',
    work_type_other: '',
    nature: 'ภายในสังกัด',
    proj_date: `${fy - 543}-02-15`,
    fy,
    tags: [],
    status: 'ดำเนินการ',
    created_by: null,
    created_by_name: 'Admin',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    committees: committees.map((c) => ({
      id: c.id,
      project_id: id,
      group_key: c.group_key,
      ctype: c.ctype,
      ctype_other: c.ctype_other ?? '',
      times: c.times ?? 1,
      order_no: '',
      order_date: null,
      file_id: '',
      file_url: '',
      unlock: false,
      created_at: '2026-01-01T00:00:00Z',
      members: [],
    })),
  };
}

function makeMember(
  id: string,
  projectId: string,
  committeeId: string,
  personId: string,
  score = 1,
  fy = 2569
): CommiteMember {
  return {
    id,
    project_id: projectId,
    committee_id: committeeId,
    person_id: personId,
    score,
    fy,
    created_at: '2026-01-01T00:00:00Z',
  };
}

function makePerson(
  id: string,
  fullName: string,
  statusName: string | null = 'ปฏิบัติงาน'
): CommitePersonnelPoolRow {
  return {
    id,
    prefix_name: 'นาย',
    first_name: fullName.split(' ')[0] || fullName,
    last_name: fullName.split(' ')[1] || '',
    full_name: fullName,
    position_type_name: 'ข้าราชการ',
    employment_type_name: null,
    position_name: 'นักวิชาการ',
    position_level_name: 'ชำนาญการ',
    bureau_id: 'b1',
    bureau_name: 'สำนักเทศกิจ',
    office_id: 'o1',
    office_name: 'สำนักงานตรวจและบังคับการ',
    department_id: 'd1',
    department_name: 'ฝ่ายบริหารงานทั่วไป',
    division_id: 'v1',
    division_name: 'กลุ่มงานพัสดุ',
    status_name: statusName,
  };
}

describe('Phase 3: Committee Rule Engine, Scoring, Portal Pool & Drive Bridge', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('OUT_STATUS & isOutStatus', () => {
    it('exports exact out statuses and classifies statuses accurately', () => {
      expect(OUT_STATUS).toEqual(['ย้ายออก', 'ลาออก', 'เกษียณ']);
      expect(isOutStatus('ย้ายออก')).toBe(true);
      expect(isOutStatus(' ลาออก ')).toBe(true);
      expect(isOutStatus('เกษียณ')).toBe(true);
      expect(isOutStatus('ปฏิบัติงาน')).toBe(false);
      expect(isOutStatus('ช่วยราชการ')).toBe(false);
      expect(isOutStatus('')).toBe(false);
      expect(isOutStatus(null)).toBe(false);
      expect(isOutStatus(undefined)).toBe(false);
    });
  });

  describe('buildLastServeMap', () => {
    it('assigns dense 1-based ordinal across ALL FYs sorted by seq ASC and tracks highest lastSeq across ALL committee types', () => {
      // Unsorted input with gaps in raw seq (seq 10 in FY2568, seq 25 in FY2569, seq 40 in FY2569)
      const p3 = makeProject('p3', 40, 2569, 2, [
        { id: 'c3a', group_key: 'ก', ctype: 'ตรวจรับพัสดุ' },
      ]);
      const p1 = makeProject('p1', 10, 2568, 1, [
        { id: 'c1a', group_key: 'ก', ctype: 'ร่างขอบเขตฯและราคากลาง' },
      ]);
      const p2 = makeProject('p2', 25, 2569, 1, [
        { id: 'c2a', group_key: 'ก', ctype: 'อื่น ๆ', ctype_other: 'ตรวจสอบพิเศษ' },
        { id: 'c2b', group_key: 'ข', ctype: 'พิจารณาผลการประกวดราคาอิเล็กทรอนิกส์' },
      ]);

      const members: CommiteMember[] = [
        makeMember('m1', 'p1', 'c1a', 'u1', 1, 2568),
        makeMember('m2', 'p2', 'c2a', 'u1', 3, 2569),
        makeMember('m3', 'p2', 'c2b', 'u1', 1, 2569),
        makeMember('m4', 'p3', 'c3a', 'u2', 6, 2569),
      ];

      const res = buildLastServeMap([p3, p1, p2], members);
      expect(res.totalProjects).toBe(3);
      expect(res.curSeq).toBe(4);
      expect(res.seqOf).toEqual({ p1: 1, p2: 2, p3: 3 });

      expect(res.map.u1).toMatchObject({
        lastSeq: 2,
        lastCtype: 'ตรวจสอบพิเศษ',
        lastFySeqLabel: '1/69',
        lastProjectName: 'โครงการ p2',
      });
      expect(res.map.u1.lastCtypes).toEqual([
        'ตรวจสอบพิเศษ',
        'พิจารณาผลการประกวดราคาอิเล็กทรอนิกส์',
      ]);

      expect(res.map.u2).toMatchObject({
        lastSeq: 3,
        lastCtype: 'ตรวจรับพัสดุ',
        lastFySeqLabel: '2/69',
        lastProjectName: 'โครงการ p3',
      });
    });

    it('excludes excludeProjectId from lastServe and sets curSeq to its ordinal', () => {
      const p1 = makeProject('p1', 1, 2569, 1, [{ id: 'c1', group_key: 'ก', ctype: 'ตรวจรับพัสดุ' }]);
      const p2 = makeProject('p2', 2, 2569, 2, [{ id: 'c2', group_key: 'ก', ctype: 'ตรวจรับพัสดุ' }]);
      const members = [
        makeMember('m1', 'p1', 'c1', 'u1'),
        makeMember('m2', 'p2', 'c2', 'u1'),
      ];

      const res = buildLastServeMap([p1, p2], members, 'p2');
      expect(res.curSeq).toBe(2);
      expect(res.map.u1.lastSeq).toBe(1);
      expect(res.map.u1.lastProjectId).toBe('p1');
    });
  });

  describe('validateProjectRules (Rules 1, 2, 3)', () => {
    const personnelById = {
      u1: makePerson('u1', 'นายสมชาย ใจดี'),
      u2: makePerson('u2', 'นางสาวสมหญิง รักดี'),
      u3: makePerson('u3', 'นายประเสริฐ มั่นคง'),
    };

    const p1 = makeProject('p1', 1, 2569, 1, [
      { id: 'c1', group_key: 'ก', ctype: 'ร่างขอบเขตฯและราคากลาง' },
    ]);
    const p2 = makeProject('p2', 2, 2569, 2, [
      { id: 'c2', group_key: 'ก', ctype: 'ตรวจรับพัสดุ' },
    ]);
    const baseProjects = [p1, p2];
    const baseMembers = [
      makeMember('m1', 'p1', 'c1', 'u1', 1, 2569), // served in ordinal 1 -> gap = 3 - 1 = 2 (OK for new project seq 3)
      makeMember('m2', 'p2', 'c2', 'u2', 3, 2569), // served in ordinal 2 -> gap = 3 - 2 = 1 (LOCKED for new project seq 3)
    ];

    it('Rule 1: flags empty ctype and duplicate ctype (including อื่น ๆ:<ctype_other>) as HARD errors even with unlockAll or com.unlock', () => {
      const res = validateProjectRules({
        committees: [
          { group_key: 'ก', ctype: '', members: ['u3'], unlock: true },
          { group_key: 'ข', ctype: 'ตรวจรับพัสดุ', members: ['u1'], unlock: true },
          { group_key: 'ค', ctype: 'ตรวจรับพัสดุ', members: [], unlock: true },
          { group_key: 'ง', ctype: 'อื่น ๆ', ctype_other: 'สอบข้อเท็จจริง', members: [], unlock: true },
          { group_key: 'ง', ctype: 'อื่นๆ', ctype_other: 'สอบข้อเท็จจริง', members: [], unlock: true },
        ],
        projects: baseProjects,
        members: baseMembers,
        personnelById,
        unlockAll: true,
      });

      expect(res.valid).toBe(false);
      expect(res.errors).toHaveLength(3);
      expect(res.errors[0]).toContain('ยังไม่ได้เลือกประเภท');
      expect(res.errors[1]).toContain('ตรวจรับพัสดุ');
      expect(res.errors[2]).toContain('อื่น ๆ:สอบข้อเท็จจริง');
    });

    it('Rule 1: allows distinct อื่น ๆ:<ctype_other> and bypasses Rule 1 ONLY when force: true', () => {
      const distinctOk = validateProjectRules({
        committees: [
          { group_key: 'ก', ctype: 'อื่น ๆ', ctype_other: 'คณะที่หนึ่ง', members: ['u1'] },
          { group_key: 'ข', ctype: 'อื่น ๆ', ctype_other: 'คณะที่สอง', members: ['u3'] },
        ],
        projects: baseProjects,
        members: baseMembers,
        personnelById,
      });
      expect(distinctOk.valid).toBe(true);
      expect(distinctOk.errors).toHaveLength(0);

      const forced = validateProjectRules({
        committees: [
          { group_key: 'ก', ctype: 'ตรวจรับพัสดุ', members: ['u1'] },
          { group_key: 'ข', ctype: 'ตรวจรับพัสดุ', members: ['u3'] },
        ],
        projects: baseProjects,
        members: baseMembers,
        personnelById,
        force: true,
      });
      expect(forced.valid).toBe(true);
      expect(forced.errors).toHaveLength(0);
      expect(forced.warns.some((w) => w.includes('[บังคับบันทึก]'))).toBe(true);
    });

    it('Rule 2: flags duplicate person across committees, populates duplicatePersonMap, and downgrades on unlockAll or com.unlock', () => {
      const lockedRes = validateProjectRules({
        committees: [
          { group_key: 'ก', ctype: 'ร่างขอบเขตฯและราคากลาง', members: ['u1'] },
          { group_key: 'ข', ctype: 'ตรวจรับพัสดุ', members: ['u1', 'u3'] },
        ],
        projects: baseProjects,
        members: baseMembers,
        personnelById,
      });

      expect(lockedRes.valid).toBe(false);
      expect(lockedRes.errors).toHaveLength(1);
      expect(lockedRes.errors[0]).toContain('นายสมชาย ใจดี');
      expect(lockedRes.duplicatePersonMap).toEqual({ u1: ['ก', 'ข'] });

      // Per-committee unlock on the offending committee downgrades to [ปลดล็อก] warning
      const comUnlocked = validateProjectRules({
        committees: [
          { group_key: 'ก', ctype: 'ร่างขอบเขตฯและราคากลาง', members: ['u1'], unlock: false },
          { group_key: 'ข', ctype: 'ตรวจรับพัสดุ', members: ['u1', 'u3'], unlock: true },
        ],
        projects: baseProjects,
        members: baseMembers,
        personnelById,
      });
      expect(comUnlocked.valid).toBe(true);
      expect(comUnlocked.errors).toHaveLength(0);
      expect(comUnlocked.warns).toHaveLength(1);
      expect(comUnlocked.warns[0]).toContain('[ปลดล็อก]');

      // Global unlockAll also downgrades to [ปลดล็อก] warning
      const allUnlocked = validateProjectRules({
        committees: [
          { group_key: 'ก', ctype: 'ร่างขอบเขตฯและราคากลาง', members: ['u1'] },
          { group_key: 'ข', ctype: 'ตรวจรับพัสดุ', members: ['u1'] },
        ],
        projects: baseProjects,
        members: baseMembers,
        personnelById,
        unlockAll: true,
      });
      expect(allUnlocked.valid).toBe(true);
      expect(allUnlocked.warns[0]).toContain('[ปลดล็อก]');
    });

    it('Rule 2 (Option ก — ปลดล็อกหลายคณะฯ): allows same person across ANY committees in the same project when allowSameTorInspect is true, while keeping Rule 1 & Rule 3 enforced', () => {
      // Helper classification checks (still exported for backward compatibility)
      expect(isTorOrPriceCommittee('ร่างขอบเขตฯและราคากลาง')).toBe(true);
      expect(isTorOrPriceCommittee('กำหนดราคากลาง')).toBe(true);
      expect(isTorOrPriceCommittee('คณะกรรมการจัดทำ TOR')).toBe(true);
      expect(isTorOrPriceCommittee('tor จัดซื้อ')).toBe(true);
      expect(isTorOrPriceCommittee('อื่น ๆ', 'จัดทำ TOR เฉพาะกิจ')).toBe(true);
      expect(isTorOrPriceCommittee('ตรวจรับพัสดุ')).toBe(false);
      expect(isTorOrPriceCommittee('')).toBe(false);

      expect(isInspectionCommittee('ตรวจรับพัสดุ')).toBe(true);
      expect(isInspectionCommittee('ตรวจรับงานจ้าง')).toBe(true);
      expect(isInspectionCommittee('อื่น ๆ', 'คณะตรวจรับงานจ้างพิเศษ')).toBe(true);
      expect(isInspectionCommittee('ร่างขอบเขตฯ')).toBe(false);
      expect(isInspectionCommittee('')).toBe(false);

      expect(
        isAllowedTorInspectPair(
          { ctype: 'ร่างขอบเขตฯและราคากลาง' },
          { ctype: 'ตรวจรับพัสดุ' }
        )
      ).toBe(true);
      expect(
        isAllowedTorInspectPair(
          { ctype: 'ตรวจรับพัสดุ' },
          { ctype: 'อื่น ๆ', ctype_other: 'จัดทำ TOR' }
        )
      ).toBe(true);
      expect(
        isAllowedTorInspectPair(
          { ctype: 'ร่างขอบเขตฯและราคากลาง' },
          { ctype: 'พิจารณาผลการประกวดราคาอิเล็กทรอนิกส์' }
        )
      ).toBe(false);

      // Allowed: TOR + ตรวจรับ with allowSameTorInspect: true
      const allowedRes = validateProjectRules({
        committees: [
          { group_key: 'ก', ctype: 'ร่างขอบเขตฯและราคากลาง', members: ['u1'] },
          { group_key: 'ข', ctype: 'ตรวจรับพัสดุ', members: ['u1', 'u3'] },
        ],
        projects: baseProjects,
        members: baseMembers,
        personnelById,
        allowSameTorInspect: true,
      });
      expect(allowedRes.valid).toBe(true);
      expect(allowedRes.errors).toHaveLength(0);
      expect(allowedRes.duplicatePersonMap).toEqual({});
      expect(allowedRes.warns).toHaveLength(1);
      expect(allowedRes.warns[0]).toContain('[ปลดล็อกหลายคณะฯ]');
      expect(allowedRes.warns[0]).toContain('นายสมชาย ใจดี');

      // Allowed: TOR + พิจารณาผลฯ with allowSameTorInspect: true (Option ก relaxes Rule 2 for ALL committees)
      const allowedBidRes = validateProjectRules({
        committees: [
          { group_key: 'ก', ctype: 'ร่างขอบเขตฯและราคากลาง', members: ['u1'] },
          { group_key: 'ข', ctype: 'พิจารณาผลการประกวดราคาอิเล็กทรอนิกส์', members: ['u1'] },
        ],
        projects: baseProjects,
        members: baseMembers,
        personnelById,
        allowSameTorInspect: true,
      });
      expect(allowedBidRes.valid).toBe(true);
      expect(allowedBidRes.errors).toHaveLength(0);
      expect(allowedBidRes.duplicatePersonMap).toEqual({});
      expect(allowedBidRes.warns[0]).toContain('[ปลดล็อกหลายคณะฯ]');

      // Allowed: 3-committee overlap (TOR + ตรวจรับ + พิจารณาผลฯ) with allowSameTorInspect: true
      const allowedThreeRes = validateProjectRules({
        committees: [
          { group_key: 'ก', ctype: 'ร่างขอบเขตฯและราคากลาง', members: ['u1'] },
          { group_key: 'ข', ctype: 'ตรวจรับพัสดุ', members: ['u1'] },
          { group_key: 'ค', ctype: 'พิจารณาผลการประกวดราคาอิเล็กทรอนิกส์', members: ['u1'] },
        ],
        projects: baseProjects,
        members: baseMembers,
        personnelById,
        allowSameTorInspect: true,
      });
      expect(allowedThreeRes.valid).toBe(true);
      expect(allowedThreeRes.errors).toHaveLength(0);
      expect(allowedThreeRes.duplicatePersonMap).toEqual({});
      expect(allowedThreeRes.warns[0]).toContain('[ปลดล็อกหลายคณะฯ]');
      expect(allowedThreeRes.warns[0]).toContain('3 คณะ');

      // Rule 1 (duplicate committee type) is STILL strictly enforced even with allowSameTorInspect: true
      const rule1StillBlocked = validateProjectRules({
        committees: [
          { group_key: 'ก', ctype: 'ตรวจรับพัสดุ', members: ['u1'] },
          { group_key: 'ข', ctype: 'ตรวจรับพัสดุ', members: ['u1'] },
        ],
        projects: baseProjects,
        members: baseMembers,
        personnelById,
        allowSameTorInspect: true,
      });
      expect(rule1StillBlocked.valid).toBe(false);
      expect(rule1StillBlocked.errors.some((e) => e.includes('ถูกเลือกซ้ำในโครงการเดียวกัน'))).toBe(true);

      // Rule 3 (gap 1 project) is STILL strictly enforced even with allowSameTorInspect: true
      const rule3StillBlocked = validateProjectRules({
        committees: [
          { group_key: 'ก', ctype: 'ร่างขอบเขตฯและราคากลาง', members: ['u2'] },
          { group_key: 'ข', ctype: 'ตรวจรับพัสดุ', members: ['u2'] },
        ],
        projects: baseProjects,
        members: baseMembers,
        personnelById,
        allowSameTorInspect: true,
      });
      expect(rule3StillBlocked.valid).toBe(false);
      expect(rule3StillBlocked.errors.some((e) => e.includes('ต้องเว้น 1 โครงการ'))).toBe(true);
    });

    it('Rule 3: enforces gap-1 across ALL committee types, tracks lockedPersonIds, and handles unlockAll/com.unlock + existingProjectId', () => {
      // u1 served in p1 (seq 1) -> OK for new project seq 3
      // u2 served in p2 (seq 2) -> LOCKED for new project seq 3 (even if assigned to a DIFFERENT ctype!)
      const res = validateProjectRules({
        committees: [
          { group_key: 'ก', ctype: 'ร่างขอบเขตฯและราคากลาง', members: ['u1', 'u2'] },
        ],
        projects: baseProjects,
        members: baseMembers,
        personnelById,
      });

      expect(res.valid).toBe(false);
      expect(res.lockedPersonIds.has('u2')).toBe(true);
      expect(res.lockedPersonIds.has('u1')).toBe(false);
      expect(res.errors).toHaveLength(1);
      expect(res.errors[0]).toContain('นางสาวสมหญิง รักดี');
      expect(res.errors[0]).toContain('2/69');

      // Per-committee unlock downgrades Rule 3 to [ปลดล็อก] warning
      const unlockedRes = validateProjectRules({
        committees: [
          { group_key: 'ก', ctype: 'ร่างขอบเขตฯและราคากลาง', members: ['u1', 'u2'], unlock: true },
        ],
        projects: baseProjects,
        members: baseMembers,
        personnelById,
      });
      expect(unlockedRes.valid).toBe(true);
      expect(unlockedRes.warns).toHaveLength(1);
      expect(unlockedRes.warns[0]).toContain('[ปลดล็อก]');

      // Editing existing p1 (curSeq = 1): u2 served in p2 (lastSeq = 2 > curSeq 1) -> NOT locked when editing p1
      const editP1 = validateProjectRules({
        existingProjectId: 'p1',
        committees: [
          { group_key: 'ก', ctype: 'ร่างขอบเขตฯและราคากลาง', members: ['u2'] },
        ],
        projects: baseProjects,
        members: baseMembers,
        personnelById,
      });
      expect(editP1.curSeq).toBe(1);
      expect(editP1.lockedPersonIds.has('u2')).toBe(false);
      expect(editP1.valid).toBe(true);
    });
  });

  describe('computePersonnelScores', () => {
    it('computes FY-scoped score/jobs/byType while keeping Rule 3 lastServe lock across ALL FYs', () => {
      const p68 = makeProject('p68', 1, 2568, 1, [
        { id: 'c68', group_key: 'ก', ctype: 'ร่างขอบเขตฯและราคากลาง', times: 3 },
      ]);
      const p69 = makeProject('p69', 2, 2569, 1, [
        { id: 'c69', group_key: 'ก', ctype: 'ตรวจรับพัสดุ', times: 6 },
      ]);
      const personnel = [
        makePerson('u1', 'นายสมชาย ใจดี', 'ปฏิบัติงาน'),
        makePerson('u2', 'นางเกษียณ แล้ว', 'เกษียณ'),
      ];
      const members = [
        makeMember('m1', 'p68', 'c68', 'u1', 3, 2568),
        makeMember('m2', 'p69', 'c69', 'u1', 6, 2569),
      ];

      const fy68 = computePersonnelScores({
        personnel,
        allProjects: [p68, p69],
        allMembers: members,
        selectedFY: '2568',
      });
      expect(fy68.byId.u1.score).toBe(3);
      expect(fy68.byId.u1.jobs).toBe(1);
      // Even when viewing FY 2568, u1 served in latest project p69 (seq 2, curSeq 3) -> still locked!
      expect(fy68.byId.u1.isLocked).toBe(true);
      expect(fy68.byId.u2.isOut).toBe(true);

      const allFy = computePersonnelScores({
        personnel,
        allProjects: [p68, p69],
        allMembers: members,
        selectedFY: 'all',
      });
      expect(allFy.byId.u1.score).toBe(9);
      expect(allFy.byId.u1.jobs).toBe(2);
      expect(allFy.byId.u1.projectCount).toBe(2);
      expect(Object.keys(allFy.byId.u1.byType)).toHaveLength(2);
      expect(allFy.availableFYs).toEqual([2569, 2568]);
    });
  });

  describe('portalDirectoryService.getPersonnelPool()', () => {
    it('returns rows from rpc_get_personnel_pool when RPC succeeds', async () => {
      const mockRow = makePerson('p-rpc-1', 'นายทดสอบ อาร์พีซี');
      vi.spyOn(supabase, 'rpc').mockResolvedValueOnce({
        data: [mockRow],
        error: null,
      } as never);

      const pool = await portalDirectoryService.getPersonnelPool();
      expect(pool).toHaveLength(1);
      expect(pool[0].id).toBe('p-rpc-1');
      expect(pool[0].full_name).toBe('นายทดสอบ อาร์พีซี');
    });

    it('falls back to listPersonnel() when rpc_get_personnel_pool fails', async () => {
      vi.spyOn(supabase, 'rpc').mockResolvedValueOnce({
        data: null,
        error: new Error('RPC unavailable'),
      } as never);

      vi.spyOn(portalDirectoryService, 'listPersonnel').mockResolvedValueOnce([
        {
          id: 'p-fallback-1',
          full_name: 'นางสาวสำรอง ข้อมูล',
          prefix_name: 'นางสาว',
          first_name: 'สำรอง',
          last_name: 'ข้อมูล',
          position_type_name: 'ข้าราชการ',
          employment_type_name: null,
          position_name: 'เจ้าพนักงาน',
          position_level_name: 'ปฏิบัติงาน',
          bureau_id: null,
          bureau_name: 'สำนักเทศกิจ',
          office_id: null,
          office_name: 'สำนักงานตรวจและบังคับการ',
          department_id: null,
          department_name: 'ฝ่ายบริหาร',
          division_id: null,
          division_name: null,
          status_name: 'ปฏิบัติงาน',
        },
      ]);

      const pool = await portalDirectoryService.getPersonnelPool();
      expect(pool).toHaveLength(1);
      expect(pool[0].id).toBe('p-fallback-1');
      expect(pool[0].full_name).toBe('นางสาวสำรอง ข้อมูล');
    });
  });

  describe('driveBridgeService validation & connection', () => {
    it('enforces 9 MB PDF limit, MIME check, and non-empty check', () => {
      expect(
        validateOrderPdfFile({
          name: 'order.pdf',
          type: 'application/pdf',
          size: MAX_ORDER_PDF_BYTES,
        })
      ).toEqual({ valid: true });

      const overLimit = validateOrderPdfFile({
        name: 'huge.pdf',
        type: 'application/pdf',
        size: MAX_ORDER_PDF_BYTES + 1,
      });
      expect(overLimit.valid).toBe(false);
      expect(overLimit.error).toContain('9 MB');

      const emptyPdf = validateOrderPdfFile({
        name: 'empty.pdf',
        type: 'application/pdf',
        size: 0,
      });
      expect(emptyPdf.valid).toBe(false);

      const wrongMime = validateOrderPdfFile({
        name: 'image.png',
        type: 'image/png',
        size: 1024,
      });
      expect(wrongMime.valid).toBe(false);
    });

    it('enforces 5 MB logo image limit (JPG/PNG only)', () => {
      expect(
        validateLogoImageFile({
          name: 'logo.png',
          type: 'image/png',
          size: MAX_LOGO_IMAGE_BYTES,
        })
      ).toEqual({ valid: true });

      const overLimit = validateLogoImageFile({
        name: 'big.jpg',
        type: 'image/jpeg',
        size: MAX_LOGO_IMAGE_BYTES + 1,
      });
      expect(overLimit.valid).toBe(false);
      expect(overLimit.error).toContain('5 MB');

      const pdfRejected = validateLogoImageFile({
        name: 'doc.pdf',
        type: 'application/pdf',
        size: 2048,
      });
      expect(pdfRejected.valid).toBe(false);
    });

    it('validates GAS /exec URLs, extracts Drive IDs, and tests connection', async () => {
      expect(
        isValidGasExecUrl('https://script.google.com/macros/s/AKfycbx1234567890/exec')
      ).toBe(true);
      expect(isValidGasExecUrl('https://example.com/exec')).toBe(false);

      expect(
        extractGoogleDriveId('https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUv')
      ).toBe('1AbCdEfGhIjKlMnOpQrStUv');
      expect(
        extractGoogleDriveId('https://drive.google.com/file/d/9ZxYwVuTsRqPoNmLkJiHg/view')
      ).toBe('9ZxYwVuTsRqPoNmLkJiHg');

      const invalidUrlRes = await testDriveBridgeConnection('https://not-gas.example.com');
      expect(invalidUrlRes.ok).toBe(false);

      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, version: '2.8.0' }), { status: 200 })
      );
      const pingRes = await driveBridgeService.testDriveBridgeConnection(
        'https://script.google.com/macros/s/AKfycbx1234567890/exec'
      );
      expect(pingRes.ok).toBe(true);
      expect(pingRes.message).toContain('v2.8.0');
    });

    it('rejects uploadOrderPdf before network call when file exceeds 9 MB', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      const oversizedFile = new File([new Uint8Array(10)], 'over.pdf', {
        type: 'application/pdf',
      });
      Object.defineProperty(oversizedFile, 'size', { value: MAX_ORDER_PDF_BYTES + 5 });

      await expect(
        driveBridgeService.uploadOrderPdf({
          gasBridgeUrl: 'https://script.google.com/macros/s/AKfycbx1234567890/exec',
          folderOrder: '1AbCdEfGhIjKlMnOpQrStUv',
          file: oversizedFile,
        })
      ).rejects.toThrow(/9 MB/);

      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe('commiteService RPC wrappers', () => {
    it('calls Supabase RPCs with exact SQL parameter names and hydrates saveProject response', async () => {
      const rpcSpy = vi.spyOn(supabase, 'rpc');

      const rawProject = makeProject('p-saved', 1, 2569, 1, [
        { id: 'c-b', group_key: 'ข', ctype: 'ตรวจรับพัสดุ' },
        { id: 'c-a', group_key: 'ก', ctype: 'ร่างขอบเขตฯและราคากลาง' },
      ]);
      rpcSpy.mockResolvedValueOnce({ data: rawProject, error: null } as never);

      const saved = await commiteService.saveProject({
        name: 'โครงการทดสอบ',
        work_type: 'การจัดซื้อ',
        nature: 'ภายในสังกัด',
        proj_date: '2026-02-15',
        committees: [],
      });
      expect(rpcSpy).toHaveBeenCalledWith('rpc_save_project', expect.objectContaining({ p_payload: expect.any(Object) }));
      expect(saved.seq_label).toBe('1/69');
      expect(saved.committees?.map((c) => c.group_key)).toEqual(['ก', 'ข']);

      rpcSpy.mockResolvedValueOnce({ data: { ok: true, id: 'p-saved', fy: 2569 }, error: null } as never);
      const del = await commiteService.deleteProject('p-saved');
      expect(rpcSpy).toHaveBeenCalledWith('rpc_delete_project', { p_project_id: 'p-saved' });
      expect(del.ok).toBe(true);

      rpcSpy.mockResolvedValueOnce({
        data: { ok: true, id: 'ct1', old_name: 'เดิม', new_name: 'ใหม่', affected_committees: 2 },
        error: null,
      } as never);
      const renamedType = await commiteService.renameCommitteeType('ct1', ' ใหม่ ');
      expect(rpcSpy).toHaveBeenCalledWith('rpc_rename_committee_type', {
        p_id: 'ct1',
        p_new_name: 'ใหม่',
      });
      expect(renamedType.affected_committees).toBe(2);

      rpcSpy.mockResolvedValueOnce({
        data: { ok: true, id: 'tg1', old_name: 'แท็กเดิม', new_name: 'แท็กใหม่', affected_projects: 1 },
        error: null,
      } as never);
      const renamedTag = await commiteService.renameProjectTag('tg1', ' แท็กใหม่ ');
      expect(rpcSpy).toHaveBeenCalledWith('rpc_rename_project_tag', {
        p_id: 'tg1',
        p_new_name: 'แท็กใหม่',
      });
      expect(renamedTag.affected_projects).toBe(1);

      rpcSpy.mockResolvedValueOnce({ data: 12, error: null } as never);
      expect(await commiteService.purgeOldLogs()).toBe(12);
      expect(rpcSpy).toHaveBeenCalledWith('rpc_purge_old_logs');

      rpcSpy.mockResolvedValueOnce({ data: { extension_installed: true, enabled: true }, error: null } as never);
      const cronRes = await commiteService.setLogCronEnabled(true);
      expect(rpcSpy).toHaveBeenCalledWith('fn_set_log_cron_enabled', { p_enabled: true });
      expect(cronRes.enabled).toBe(true);

      rpcSpy.mockResolvedValueOnce({ data: { ok: true, updated_projects: 4, fy_count: 2 }, error: null } as never);
      const bf = await commiteService.backfillFySeq();
      expect(rpcSpy).toHaveBeenCalledWith('rpc_backfill_fy_seq');
      expect(bf.updated_projects).toBe(4);
    });
  });
});
