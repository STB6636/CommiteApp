import type {
  CommiteCommittee,
  CommiteMember,
  CommitePersonnelPoolRow,
  CommiteProject,
  SaveCommitteePayload,
} from '@/types/commite.types';
import { formatFySeqLabel } from '@/utils/fiscalYear';
import { formatFullName, normalizeCommitteeDisplayName } from '@/utils/formatters';

export const OUT_STATUS = ['ย้ายออก', 'ลาออก', 'เกษียณ'] as const;

export type OutStatus = (typeof OUT_STATUS)[number];

const OUT_STATUS_SET = new Set<string>(OUT_STATUS);

/**
 * Returns true if the personnel status represents someone who has left active service
 * (`ย้ายออก`, `ลาออก`, `เกษียณ`).
 */
export function isOutStatus(status?: string | null): boolean {
  const normalized = String(status ?? '').trim();
  if (!normalized) return false;
  return OUT_STATUS_SET.has(normalized);
}

/**
 * Returns true if the committee type is a TOR / Reference Price (ร่างขอบเขตฯ / ราคากลาง) committee.
 */
export function isTorOrPriceCommittee(
  ctype?: string | null,
  ctypeOther?: string | null
): boolean {
  const resolved = resolveCommitteeLabel(ctype, ctypeOther);
  const normalized = (resolved === '-' ? '' : resolved).trim().toLowerCase();
  if (!normalized) return false;
  return (
    normalized.includes('ร่างขอบเขต') ||
    normalized.includes('ราคากลาง') ||
    normalized.includes('tor')
  );
}

/**
 * Returns true if the committee type is an Inspection / Acceptance (ตรวจรับ) committee.
 */
export function isInspectionCommittee(
  ctype?: string | null,
  ctypeOther?: string | null
): boolean {
  const resolved = resolveCommitteeLabel(ctype, ctypeOther);
  const normalized = (resolved === '-' ? '' : resolved).trim();
  if (!normalized) return false;
  return normalized.includes('ตรวจรับ');
}

/**
 * Returns true iff one committee is TOR/ราคากลาง and the other is ตรวจรับ.
 */
export function isAllowedTorInspectPair(
  comA: { ctype?: string | null; ctype_other?: string | null },
  comB: { ctype?: string | null; ctype_other?: string | null }
): boolean {
  return (
    (isTorOrPriceCommittee(comA.ctype, comA.ctype_other) &&
      isInspectionCommittee(comB.ctype, comB.ctype_other)) ||
    (isInspectionCommittee(comA.ctype, comA.ctype_other) &&
      isTorOrPriceCommittee(comB.ctype, comB.ctype_other))
  );
}

export interface LastServeInfo {
  lastSeq: number;
  lastCtype: string;
  lastCtypes: string[];
  lastFySeqLabel: string;
  lastProjectId: string;
  lastProjectName: string;
  lastProjDate: string;
}

export interface LastServeMapResult {
  map: Record<string, LastServeInfo>;
  curSeq: number;
  totalProjects: number;
  seqOf: Record<string, number>;
}

function isOtherCtype(ctype: string): boolean {
  const stripped = ctype.trim().replace(/^[ก-ฮ]\s+/, '').trim();
  return stripped === 'อื่น ๆ' || stripped === 'อื่นๆ';
}

function resolveCommitteeLabel(ctype?: string | null, ctypeOther?: string | null): string {
  const raw = String(ctype ?? '').trim();
  if (!raw) return '-';
  if (isOtherCtype(raw)) {
    const other = String(ctypeOther ?? '').trim();
    return other || 'อื่น ๆ';
  }
  return raw;
}

function buildRule1Key(ctype?: string | null, ctypeOther?: string | null): string {
  const raw = String(ctype ?? '').trim();
  if (!raw) return '';
  if (isOtherCtype(raw)) {
    return `อื่น ๆ:${String(ctypeOther ?? '').trim()}`;
  }
  return raw;
}

/**
 * Builds a map of each `person_id`'s most recent committee appointment across ALL fiscal years
 * and ALL committee types, using dense 1-based ordinal positions (`seqOf[projectId] = 1..N`)
 * sorted by `project.seq ASC`.
 */
export function buildLastServeMap(
  projects: ReadonlyArray<CommiteProject>,
  members: ReadonlyArray<CommiteMember>,
  excludeProjectId?: string | null
): LastServeMapResult {
  const sortedProjects = [...projects].sort((a, b) => Number(a.seq || 0) - Number(b.seq || 0));

  const seqOf: Record<string, number> = {};
  const projectById = new Map<string, CommiteProject>();
  const committeeById = new Map<string, CommiteCommittee>();

  sortedProjects.forEach((proj, index) => {
    const ordinal = index + 1;
    seqOf[proj.id] = ordinal;
    projectById.set(proj.id, proj);
    for (const com of proj.committees ?? []) {
      committeeById.set(com.id, com);
    }
  });

  const excludedId = excludeProjectId ? String(excludeProjectId) : '';
  const map: Record<string, LastServeInfo> = {};

  for (const m of members) {
    if (!m.person_id || !m.project_id) continue;
    if (excludedId && String(m.project_id) === excludedId) continue;

    const ordinal = seqOf[m.project_id];
    if (!ordinal) continue;

    const com = committeeById.get(m.committee_id);
    const ctypeLabel = resolveCommitteeLabel(com?.ctype, com?.ctype_other);
    const proj = projectById.get(m.project_id);
    const fySeqLabel = proj
      ? proj.seq_label || formatFySeqLabel(proj.fy_seq, proj.fy)
      : String(ordinal);

    const existing = map[m.person_id];
    if (!existing || existing.lastSeq < ordinal) {
      map[m.person_id] = {
        lastSeq: ordinal,
        lastCtype: ctypeLabel,
        lastCtypes: [ctypeLabel],
        lastFySeqLabel: fySeqLabel === '-' ? String(ordinal) : fySeqLabel,
        lastProjectId: m.project_id,
        lastProjectName: proj?.name || '-',
        lastProjDate: proj?.proj_date || '',
      };
    } else if (existing.lastSeq === ordinal) {
      if (!existing.lastCtypes.includes(ctypeLabel)) {
        existing.lastCtypes.push(ctypeLabel);
      }
    }
  }

  const totalProjects = sortedProjects.length;
  const curSeq = excludedId && seqOf[excludedId] ? seqOf[excludedId] : totalProjects + 1;

  return {
    map,
    curSeq,
    totalProjects,
    seqOf,
  };
}

/**
 * Checks whether a person with `lastSeq` is locked under Rule 3 (must skip at least 1 project)
 * for a target project at `curSeq`.
 */
export function isPersonLockedByGapRule(
  lastSeq: number,
  curSeq: number,
  existingProjectId?: string | null
): boolean {
  if (!Number.isFinite(lastSeq) || lastSeq <= 0) return false;
  if (!existingProjectId) {
    return curSeq - lastSeq < 2;
  }
  return curSeq > lastSeq && curSeq - lastSeq < 2;
}

export type PersonnelNameLookup =
  | Record<
      string,
      | string
      | Pick<CommitePersonnelPoolRow, 'full_name' | 'prefix_name' | 'first_name' | 'last_name'>
      | undefined
    >
  | Map<
      string,
      string | Pick<CommitePersonnelPoolRow, 'full_name' | 'prefix_name' | 'first_name' | 'last_name'>
    >;

function resolvePersonDisplayName(
  personId: string,
  personnelById?: PersonnelNameLookup
): string {
  if (!personnelById) return personId;
  const entry =
    personnelById instanceof Map ? personnelById.get(personId) : personnelById[personId];
  if (!entry) return personId;
  if (typeof entry === 'string') return entry.trim() || personId;
  return formatFullName(entry) || personId;
}

export interface ValidateProjectRulesInput {
  committees: ReadonlyArray<
    Pick<SaveCommitteePayload, 'group_key' | 'ctype' | 'ctype_other' | 'unlock' | 'members'>
  >;
  existingProjectId?: string | null;
  projects: ReadonlyArray<CommiteProject>;
  members: ReadonlyArray<CommiteMember>;
  personnelById?: PersonnelNameLookup;
  unlockAll?: boolean;
  allowSameTorInspect?: boolean;
  force?: boolean;
}

export interface ValidateProjectRulesResult {
  valid: boolean;
  ok: boolean;
  errors: string[];
  warns: string[];
  curSeq: number;
  lockedPersonIds: Set<string>;
  duplicatePersonMap: Record<string, string[]>;
}

/**
 * Validates a project's committee configuration against the 3 Core Committee Rules:
 * - Rule 1: Unique non-empty committee type within the same project (Hard Error — NEVER bypassed by unlockAll/com.unlock; bypassed only by `force: true`).
 * - Rule 2: 1 person = max 1 committee per project (downgraded to `[ปลดล็อก]` warning if `unlockAll || com.unlock`).
 * - Rule 3: Gap 1 project across ALL committee types (downgraded to `[ปลดล็อก]` warning if `unlockAll || com.unlock`).
 */
export function validateProjectRules(
  input: ValidateProjectRulesInput
): ValidateProjectRulesResult {
  const {
    committees,
    existingProjectId = null,
    projects,
    members,
    personnelById,
    unlockAll = false,
    allowSameTorInspect = false,
    force = false,
  } = input;

  const errors: string[] = [];
  const warns: string[] = [];

  const ls = buildLastServeMap(projects, members, existingProjectId);
  const { curSeq } = ls;

  // Build lockedPersonIds set for all personnel currently locked under Rule 3
  const lockedPersonIds = new Set<string>();
  for (const [personId, info] of Object.entries(ls.map)) {
    if (isPersonLockedByGapRule(info.lastSeq, curSeq, existingProjectId)) {
      lockedPersonIds.add(personId);
    }
  }

  const pushSoftRuleViolation = (comUnlock: boolean | undefined, msg: string) => {
    if (unlockAll || Boolean(comUnlock)) {
      warns.push(`[ปลดล็อก] ${msg}`);
    } else if (force) {
      warns.push(`[บังคับบันทึก] ${msg}`);
    } else {
      errors.push(msg);
    }
  };

  // Rule 1: Unique non-empty committee type in the same project
  // NEVER bypassed by unlockAll or com.unlock — ONLY bypassed by force: true
  const seenCtypes = new Set<string>();
  committees.forEach((com, idx) => {
    const rawCtype = String(com.ctype ?? '').trim();
    if (!rawCtype) {
      const msg = `คณะกรรมการลำดับที่ ${idx + 1} ยังไม่ได้เลือกประเภท`;
      if (force) warns.push(`[บังคับบันทึก] ${msg}`);
      else errors.push(msg);
      return;
    }

    const key = buildRule1Key(rawCtype, com.ctype_other);
    if (seenCtypes.has(key)) {
      const msg = `ประเภทคณะกรรมการ "${key}" ถูกเลือกซ้ำในโครงการเดียวกัน`;
      if (force) warns.push(`[บังคับบันทึก] ${msg}`);
      else errors.push(msg);
      return;
    }
    seenCtypes.add(key);
  });

  // Rule 2: 1 person = 1 committee per project
  // Exception (≤ 100,000 THB): when allowSameTorInspect === true, allow 1 person to serve
  // in exactly 2 committees if one is TOR/ราคากลาง and the other is ตรวจรับพัสดุ.
  const personEntriesMap = new Map<
    string,
    Array<{ groupLabel: string; ctype: string; unlock: boolean }>
  >();
  const duplicatePersonMap: Record<string, string[]> = {};

  for (const com of committees) {
    const uniqueMembers = Array.from(
      new Set((com.members ?? []).map((id) => String(id).trim()).filter(Boolean))
    );
    const groupLabel = com.group_key || '?';
    const resolvedCtype = resolveCommitteeLabel(com.ctype, com.ctype_other);

    for (const pid of uniqueMembers) {
      const list = personEntriesMap.get(pid);
      const entry = { groupLabel, ctype: resolvedCtype, unlock: Boolean(com.unlock) };
      if (list) {
        list.push(entry);
      } else {
        personEntriesMap.set(pid, [entry]);
      }
    }
  }

  for (const [pid, entries] of personEntriesMap.entries()) {
    if (entries.length <= 1) continue;

    const isAllowedPair =
      allowSameTorInspect &&
      entries.length === 2 &&
      isAllowedTorInspectPair({ ctype: entries[0].ctype }, { ctype: entries[1].ctype });

    const name = resolvePersonDisplayName(pid, personnelById);

    if (isAllowedPair) {
      warns.push(
        `[ข้อยกเว้น ≤ 100,000 บ.] ${name} เป็นกรรมการทั้งร่างขอบเขตฯ/ราคากลาง และตรวจรับพัสดุในโครงการเดียวกัน`
      );
      continue;
    }

    duplicatePersonMap[pid] = entries.map((e) => e.groupLabel);
    for (const extra of entries.slice(1)) {
      pushSoftRuleViolation(
        extra.unlock,
        `${name} ถูกแต่งตั้งมากกว่า 1 คณะฯ ในโครงการเดียวกัน`
      );
    }
  }

  // Rule 3: Must skip 1 project across ALL committee types
  for (const com of committees) {
    const uniqueMembers = Array.from(
      new Set((com.members ?? []).map((id) => String(id).trim()).filter(Boolean))
    );

    for (const pid of uniqueMembers) {
      if (!lockedPersonIds.has(pid)) continue;
      const last = ls.map[pid];
      if (!last) continue;
      const name = resolvePersonDisplayName(pid, personnelById);
      const displayCtype = normalizeCommitteeDisplayName(last.lastCtype);
      pushSoftRuleViolation(
        com.unlock,
        `${name} เคยเป็น "${displayCtype}" ในโครงการลำดับที่ ${last.lastFySeqLabel} ซึ่งเป็นโครงการล่าสุด — ต้องเว้น 1 โครงการก่อนแต่งตั้งซ้ำ`
      );
    }
  }

  const valid = errors.length === 0;
  return {
    valid,
    ok: valid,
    errors,
    warns,
    curSeq,
    lockedPersonIds,
    duplicatePersonMap,
  };
}
