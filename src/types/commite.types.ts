export type WorkType = 'การจัดซื้อ' | 'การจัดจ้าง' | 'คำสั่ง' | 'อื่นๆ';

export type ProjectNature = 'ภายในสังกัด' | 'ภายนอกสังกัด';

export type CommitteeGroupKey = 'ก' | 'ข' | 'ค' | 'ง';

export type CommitteeTimes = 1 | 3 | 6 | 12;

export interface CommiteUserPreferences {
  user_id: string;
  theme: 'light' | 'dark';
  default_fy: string;
  updated_at: string;
}

export interface CommitteeTypeItem {
  id: string;
  name: string;
  seq: number;
  is_active: boolean;
  created_at: string;
}

export interface ProjectTagItem {
  id: string;
  name: string;
  seq: number;
  is_active: boolean;
  created_at: string;
}

export interface CommiteMember {
  id: string;
  committee_id: string;
  project_id: string;
  person_id: string;
  score: number;
  fy: number;
  created_at: string;
  person_name?: string;
  position_name?: string | null;
  position_level_name?: string | null;
  unit_label?: string;
}

export interface CommiteCommittee {
  id: string;
  project_id: string;
  group_key: CommitteeGroupKey;
  ctype: string;
  ctype_other: string;
  times: CommitteeTimes;
  order_no: string;
  order_date: string | null;
  file_id: string;
  file_url: string;
  unlock: boolean;
  created_at: string;
  members?: CommiteMember[];
}

export interface CommiteProject {
  id: string;
  seq: number;
  fy_seq: number;
  seq_label?: string;
  name: string;
  detail: string;
  work_type: WorkType;
  work_type_other: string;
  nature: ProjectNature;
  proj_date: string;
  fy: number;
  tags: string[];
  status: string;
  allow_same_tor_inspect?: boolean;
  created_by: string | null;
  created_by_name: string;
  created_at: string;
  updated_at: string;
  committees?: CommiteCommittee[];
}

export interface CommiteSettingRow {
  key: string;
  value: string;
  description: string;
  updated_by: string | null;
  updated_at: string;
}

export interface CommiteAuditLog {
  id: string;
  created_at: string;
  actor_user_id: string | null;
  username: string;
  full_name: string;
  action: string;
  detail: string;
  ip: string;
  ua: string;
}

export interface ReportColumnConfig {
  key: string;
  label: string;
  width: number;
  enabled: boolean;
}

export interface CommitePersonnelPoolRow {
  id: string;
  prefix_name: string | null;
  first_name: string | null;
  last_name: string | null;
  full_name: string;
  position_type_name: string | null;
  employment_type_name: string | null;
  position_name: string | null;
  position_level_name: string | null;
  bureau_id: string | null;
  bureau_name: string | null;
  office_id: string | null;
  office_name: string | null;
  department_id: string | null;
  department_name: string | null;
  division_id: string | null;
  division_name: string | null;
  status_name: string | null;
}

export interface SaveCommitteePayload {
  group_key: CommitteeGroupKey;
  ctype: string;
  ctype_other?: string;
  times: CommitteeTimes;
  order_no?: string;
  order_date?: string | null;
  file_id?: string;
  file_url?: string;
  unlock?: boolean;
  members: string[];
}

export interface SaveProjectPayload {
  id?: string | null;
  name: string;
  detail?: string;
  work_type: WorkType;
  work_type_other?: string;
  nature: ProjectNature;
  proj_date: string;
  tags?: string[];
  status?: string;
  allow_same_tor_inspect?: boolean;
  committees: SaveCommitteePayload[];
}

export interface ProjectRuleValidationResult {
  ok: boolean;
  errors: string[];
  warns: string[];
  curSeq: number;
}

export interface LogCronRunDetail {
  runid: number;
  status: string;
  return_message: string | null;
  start_time: string | null;
  end_time: string | null;
  duration_ms: number | null;
}

export interface LogCronStatus {
  extension_installed: boolean;
  enabled: boolean;
  job_id: number | null;
  schedule: string | null;
  command: string | null;
  recent_runs: LogCronRunDetail[];
  checked_at: string;
}

export interface CommiteDbHealth {
  counts: {
    projects: number;
    committees: number;
    committee_members: number;
    committee_types: number;
    project_tags: number;
    app_settings: number;
    user_preferences: number;
    audit_logs: number;
  };
  integrity: {
    orphan_projects: number;
    empty_committees: number;
    total_fys: number;
    missing_fy_seq: number;
  };
  checked_at: string;
}

export interface CommitePurgeResult {
  ok: boolean;
  mode: 'test_transactions' | 'audit_logs_only';
  deleted: {
    projects?: number;
    committees?: number;
    committee_members?: number;
    audit_logs: number;
  };
}
