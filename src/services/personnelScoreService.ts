import { commiteService } from '@/services/commiteService';
import { portalDirectoryService } from '@/services/portalDirectoryService';
import {
  buildLastServeMap,
  isOutStatus,
  isPersonLockedByGapRule,
  type LastServeInfo,
} from '@/utils/committeeRules';
import { formatFySeqLabel } from '@/utils/fiscalYear';
import { normalizeCommitteeDisplayName } from '@/utils/formatters';
import type {
  CommiteCommittee,
  CommiteMember,
  CommitePersonnelPoolRow,
  CommiteProject,
  CommitteeTimes,
  WorkType,
} from '@/types/commite.types';

export interface PersonByTypeSummary {
  ctype: string;
  displayName: string;
  count: number;
  score: number;
  colorIdx: number;
}

export interface PersonAppointmentItem {
  memberId: string;
  committeeId: string;
  projectId: string;
  seq: number;
  fy: number;
  fySeq: number;
  seqLabel: string;
  projDate: string;
  projectName: string;
  workType: WorkType;
  workTypeOther: string;
  ctype: string;
  ctypeOther: string;
  ctypeDisplay: string;
  times: CommitteeTimes | number;
  score: number;
  orderNo: string;
  orderDate: string | null;
  fileId: string;
  fileUrl: string;
  colorIdx: number;
}

export interface ScoredPersonnelRow extends CommitePersonnelPoolRow {
  score: number;
  jobs: number;
  projectCount: number;
  byType: Record<string, PersonByTypeSummary>;
  lastServe: LastServeInfo | null;
  isLocked: boolean;
  isOut: boolean;
  history: PersonAppointmentItem[];
}

export interface ComputePersonnelScoresInput {
  personnel: ReadonlyArray<CommitePersonnelPoolRow>;
  allProjects: ReadonlyArray<CommiteProject>;
  allMembers: ReadonlyArray<CommiteMember>;
  selectedFY?: string | number | null;
  excludeProjectId?: string | null;
  committeeTypeColorMap?: Record<string, number>;
}

export interface ComputePersonnelScoresResult {
  rows: ScoredPersonnelRow[];
  byId: Record<string, ScoredPersonnelRow>;
  curSeq: number;
  totalProjects: number;
  availableFYs: number[];
}

function normalizeFYFilter(fy?: string | number | null): number | null {
  if (fy === undefined || fy === null || fy === '' || fy === 'all') return null;
  const n = Number(fy);
  return Number.isFinite(n) && n > 2400 ? Math.trunc(n) : null;
}

function resolveCommitteeTypeColorIdx(
  ctype: string,
  colorMap?: Record<string, number>,
  fallbackIdx = 0
): number {
  const key = String(ctype || '').trim();
  if (key && colorMap && colorMap[key] !== undefined) {
    return colorMap[key];
  }
  return fallbackIdx % 4;
}

/**
 * Pure computation engine combining Personnel Pool + ALL Projects + ALL Members.
 * - `lastServe` and `isLocked` are ALWAYS computed across ALL fiscal years (Rule 3).
 * - `score`, `jobs`, `projectCount`, `byType`, and `history` are scoped to `selectedFY` (`'all'` or BE year).
 */
export function computePersonnelScores(
  input: ComputePersonnelScoresInput
): ComputePersonnelScoresResult {
  const {
    personnel,
    allProjects,
    allMembers,
    selectedFY = 'all',
    excludeProjectId = null,
    committeeTypeColorMap,
  } = input;

  const fyNum = normalizeFYFilter(selectedFY);

  // Rule 3 lastServe map across ALL FYs
  const lastServeRes = buildLastServeMap(allProjects, allMembers, excludeProjectId);

  // Build lookup indexes for projects & committees
  const projectById = new Map<string, CommiteProject>();
  const committeeById = new Map<string, { com: CommiteCommittee; index: number }>();
  const fySet = new Set<number>();

  for (const proj of allProjects) {
    projectById.set(proj.id, proj);
    if (Number.isFinite(Number(proj.fy)) && Number(proj.fy) > 2400) {
      fySet.add(Math.trunc(Number(proj.fy)));
    }
    (proj.committees ?? []).forEach((com, idx) => {
      committeeById.set(com.id, { com, index: idx });
    });
  }

  // Group FY-filtered member records per person_id
  const historyByPerson = new Map<string, PersonAppointmentItem[]>();

  for (const m of allMembers) {
    const proj = projectById.get(m.project_id);
    const effectiveFy = Number(m.fy || proj?.fy || 0);
    if (fyNum !== null && effectiveFy !== fyNum) continue;

    const comEntry = committeeById.get(m.committee_id);
    const com = comEntry?.com;
    const rawCtype = com?.ctype || '-';
    const rawCtypeOther = com?.ctype_other || '';
    const ctypeDisplay = normalizeCommitteeDisplayName(rawCtype, rawCtypeOther);
    const colorIdx = resolveCommitteeTypeColorIdx(
      rawCtype,
      committeeTypeColorMap,
      comEntry?.index ?? 0
    );

    const item: PersonAppointmentItem = {
      memberId: m.id,
      committeeId: m.committee_id,
      projectId: m.project_id,
      seq: Number(proj?.seq || 0),
      fy: effectiveFy,
      fySeq: Number(proj?.fy_seq || 0),
      seqLabel: proj?.seq_label || formatFySeqLabel(proj?.fy_seq, effectiveFy),
      projDate: proj?.proj_date || '',
      projectName: proj?.name || '-',
      workType: proj?.work_type || 'การจัดซื้อ',
      workTypeOther: proj?.work_type_other || '',
      ctype: rawCtype,
      ctypeOther: rawCtypeOther,
      ctypeDisplay,
      times: com?.times ?? Number(m.score || 1),
      score: Number(m.score || 0),
      orderNo: com?.order_no || '',
      orderDate: com?.order_date ?? null,
      fileId: com?.file_id || '',
      fileUrl: com?.file_url || '',
      colorIdx,
    };

    const list = historyByPerson.get(m.person_id);
    if (list) list.push(item);
    else historyByPerson.set(m.person_id, [item]);
  }

  const byId: Record<string, ScoredPersonnelRow> = {};

  const rows: ScoredPersonnelRow[] = personnel.map((person) => {
    const history = (historyByPerson.get(person.id) ?? []).sort((a, b) => {
      if (b.projDate !== a.projDate) return b.projDate.localeCompare(a.projDate);
      return b.seq - a.seq;
    });

    let score = 0;
    const projectIds = new Set<string>();
    const byType: Record<string, PersonByTypeSummary> = {};

    for (const item of history) {
      score += item.score;
      projectIds.add(item.projectId);

      const typeKey = item.ctypeDisplay;
      if (!byType[typeKey]) {
        byType[typeKey] = {
          ctype: item.ctype,
          displayName: item.ctypeDisplay,
          count: 0,
          score: 0,
          colorIdx: item.colorIdx,
        };
      }
      byType[typeKey].count += 1;
      byType[typeKey].score += item.score;
    }

    const lastServe = lastServeRes.map[person.id] ?? null;
    const isLocked = lastServe
      ? isPersonLockedByGapRule(lastServe.lastSeq, lastServeRes.curSeq, excludeProjectId)
      : false;

    const scored: ScoredPersonnelRow = {
      ...person,
      score,
      jobs: history.length,
      projectCount: projectIds.size,
      byType,
      lastServe,
      isLocked,
      isOut: isOutStatus(person.status_name),
      history,
    };

    byId[person.id] = scored;
    return scored;
  });

  const availableFYs = Array.from(fySet).sort((a, b) => b - a);

  return {
    rows,
    byId,
    curSeq: lastServeRes.curSeq,
    totalProjects: lastServeRes.totalProjects,
    availableFYs,
  };
}

export const personnelScoreService = {
  /**
   * Loads Personnel Pool, ALL Projects, ALL Members, and Committee Types to compute
   * FY-scoped scores + all-FY Rule 3 lock states for every person.
   */
  async getScoredPersonnel(
    selectedFY: string = 'all',
    excludeProjectId?: string | null,
    options?: { includeAllPersonnel?: boolean }
  ): Promise<ComputePersonnelScoresResult> {
    const [personnel, allProjects, allMembers, committeeTypes] = await Promise.all([
      portalDirectoryService.getPersonnelPool(
        options?.includeAllPersonnel ? { includeAll: true } : undefined
      ),
      commiteService.listProjects('all'),
      commiteService.listAllMembers('all'),
      commiteService.listCommitteeTypes().catch(() => []),
    ]);

    const committeeTypeColorMap: Record<string, number> = {};
    committeeTypes.forEach((ct, idx) => {
      committeeTypeColorMap[ct.name] = idx % 4;
    });

    return computePersonnelScores({
      personnel,
      allProjects,
      allMembers,
      selectedFY,
      excludeProjectId,
      committeeTypeColorMap,
    });
  },

  /** Loads scored profile & appointment history for a single person in the given FY. */
  async getPersonProfileData(
    personId: string,
    selectedFY: string = 'all'
  ): Promise<ScoredPersonnelRow | null> {
    const res = await this.getScoredPersonnel(selectedFY, null, { includeAllPersonnel: true });
    return res.byId[personId] ?? null;
  },
};
